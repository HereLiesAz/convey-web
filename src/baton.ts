import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { nearestOriginRegistry } from './enter.js'
import { playRefuseShake } from './escort.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { ConveyMotionPolicy, safeAnimate, toCss } from './tokens/motion.js'
import { upgradeProperty } from './upgrade.js'
import { ConveyViolationError } from './weight.js'
import './yield.js'

/**
 * `ConveyBaton` — the framework's implementation of `one-element.durable-process`; the web port of
 * convey's `ConveyBatonHost`, `ConveyBatonDock` and `ConveyBatonState`.
 *
 * > Sometimes an action creates a process that genuinely outlives the originating control: a build,
 * > deployment, render, sync, import or job. That does not justify an unrelated global spinner. The
 * > process has become a Subject of its own and receives a stable identity, and the handoff from
 * > action to process is made visible.
 *
 * It replaces background-job drawers, download trays and "Export running in background" toasts.
 *
 * Work starts in place on the originating control. If it finishes before `handoffAfterMillis`
 * without an explicit `handoff`, it settles in place and no second object is ever created. Once it
 * outlives the control, a baton pinches off from the origin (a `<convey-origin key>` with the item's
 * `originKey`) and flies on the `morph` meaning into the dock, becoming a living Subject with its own
 * trailing-edge Yield progress, completion action, or inline refusal and retry.
 *
 * ```html
 * <convey-system>
 *   <convey-baton cancellable>
 *     <convey-origin key="export.btn"><button>Export PDF</button></convey-origin>
 *   </convey-baton>
 * </convey-system>
 * <script>
 *   const baton = document.querySelector('convey-baton')
 *   baton.state.start('exp-1', 'Export PDF', 'export.btn')
 *   baton.state.progress('exp-1', 0.4)
 *   baton.state.complete('exp-1', 'report.pdf')
 *   baton.addEventListener('convey-baton-open', (e) => open(e.detail.item))
 * </script>
 * ```
 *
 * **Lifecycle** (`ConveyBatonPhase`): `in-place` (still inside the originating control; nothing is
 * docked) -> `handing-off` (the capsule is flying) -> `running` (docked, working) -> `done` or
 * `failed`. `complete` on an `in-place` item removes it (no needless docked baton); otherwise it
 * settles as `done` with progress 1. `fail` holds the reason and an inline retry in place.
 * `dismiss` removes it. All of that is `ConveyBatonState`, pure and unit-tested; `<convey-baton>` is
 * its host: it starts the timed handoffs, draws the flight and the dock, and announces.
 *
 * **The dock.** Docked items (`running`, `done`, `failed`) are pills in one row in the element's
 * shadow tree, `part="dock"` after the slotted content (style placement with `::part(dock)`). Each
 * pill is a `button` named by `conveyBatonAnnouncement` ("Export PDF running 60 percent", "Export PDF
 * finished: report.pdf. Press to open", "Sync failed: Server unreachable. Press to retry") and
 * described `in progress`/`finished`/`failed`; a running pill deforms with a trailing-edge
 * `<convey-yield>` (determinate with `progress`, indeterminate without). Pressing: `done` fires
 * `convey-baton-open` then dismisses it; `failed` fires `convey-baton-retry`; `running` fires
 * `convey-baton-cancel` only when the host has `cancellable` (Kotlin's `onCancel` is null by
 * default and then a press does nothing). A pill that fails shakes once (the `refuse` meaning).
 * A polite live region says the latest item's announcement (Kotlin's `liveRegion = Polite`).
 *
 * **The flight** is a capsule from the origin's last recorded bounds (`ConveyOriginRegistry`, the
 * nearest `<convey-system>`'s) to the dock's bounds, timed by `morph`, whose rectangle at any moment
 * is `conveyBatonInterpolatedRect(origin, dock, t)` (every edge moves linearly, so a two-keyframe
 * animation draws exactly that). With no recorded origin the item still waits the flight's time before
 * it docks, as Kotlin does. The dock keeps `2.25rem` of room while an item is handing off, so there
 * is somewhere to land.
 *
 * Reduced motion: under `rest` there is no flight and no shake; a handed-off item docks at once, as
 * Kotlin snaps the progress to 1. A policy change to `rest` mid-flight docks it at once too.
 *
 * **Parity.** Kotlin's `Modifier.conveyBatonDock()` is an empty marker and `ConveyBatonDock` the real
 * slot; here there is one dock, in the host. `handoffAfterMillis` takes `Infinity` where Kotlin takes
 * `Long.MAX_VALUE` (hand off only on an explicit `handoff`); anything past the 2^31-1 ms a timer can
 * keep counts as never. The percent in an announcement is computed in 32-bit floats, as Kotlin's
 * `(it * 100f).toInt()` is, so `0.57` says 57 percent and not the 56 a double gives. Pill corners
 * follow the system's control family (Kotlin's `16.dp` is the fallback). Kotlin registers jobs per
 * pill; this registers them once, for the host.
 *
 * Jobs (`employment.jobs`): Progress, Report, Interrupt, Confirm, Invite, Identify, Receive.
 *
 * Attributes: `handoff-after-ms` (default 1200; `none` or `infinity` for never), `cancellable`.
 * Properties: `state`. Events: `convey-baton-open`, `convey-baton-retry`, `convey-baton-cancel`
 * (each `{ item }`) and `convey-baton-change` (`{ items }`).
 */

/** Everything a baton does (`employment.jobs`). */
export const ConveyBatonJobs: readonly ConveyJob[] = Object.freeze([
  'progress',
  'report',
  'interrupt',
  'confirm',
  'invite',
  'identify',
  'receive',
])

/** Where a durable process is in its handoff lifecycle (`ConveyBatonPhase`). */
export type ConveyBatonPhase =
  /** Still running inside the originating control; no baton has been docked yet. */
  | 'in-place'
  /** Pinched off from the originating control and travelling toward the dock. */
  | 'handing-off'
  /** Docked as its own Subject and still working. */
  | 'running'
  /** Finished and waiting in the dock to be opened or dismissed. */
  | 'done'
  /** Failed in the dock; holds the reason and inline retry in place. */
  | 'failed'

/** Snapshot of one durable process tracked by `ConveyBatonState` (`ConveyBatonItem`). */
export interface ConveyBatonItem {
  readonly id: string
  readonly label: string
  readonly originKey: string
  readonly phase: ConveyBatonPhase
  /** `0..1`, or `null` for indeterminate work. */
  readonly progress: number | null
  readonly detail: string | null
}

/** True once the process has left its originating control and lives in the dock. */
export function isConveyBatonDocked(item: Pick<ConveyBatonItem, 'phase'>): boolean {
  return item.phase === 'running' || item.phase === 'done' || item.phase === 'failed'
}

/** A rectangle by its edges, as Compose's `Rect` (viewport or host pixels). */
export interface ConveyBatonRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** Pure FLIP geometry for a baton flying from `origin` to `dock` at progress `t` (`0..1`). */
export function conveyBatonInterpolatedRect(origin: ConveyBatonRect, dock: ConveyBatonRect, t: number): ConveyBatonRect {
  const p = Number.isNaN(t) ? 0 : Math.min(1, Math.max(0, t))
  return {
    left: origin.left + (dock.left - origin.left) * p,
    top: origin.top + (dock.top - origin.top) * p,
    right: origin.right + (dock.right - origin.right) * p,
    bottom: origin.bottom + (dock.bottom - origin.bottom) * p,
  }
}

/**
 * Deterministic screen-reader announcement for a baton's current phase (`access.semantic-layer`).
 * The percent is truncated from a 32-bit float product, as Kotlin's `(it.coerceIn(0f, 1f) * 100f).toInt()`.
 */
export function conveyBatonAnnouncement(item: ConveyBatonItem): string {
  switch (item.phase) {
    case 'in-place':
      return `${item.label} working`
    case 'handing-off':
      return `${item.label} moved to active work`
    case 'running': {
      const pct =
        item.progress === null || Number.isNaN(item.progress)
          ? ''
          : ` ${Math.trunc(Math.fround(Math.fround(Math.min(1, Math.max(0, item.progress))) * 100))} percent`
      return `${item.label} running${pct}`
    }
    case 'done': {
      const detail = item.detail !== null && item.detail.trim() !== '' ? `: ${item.detail}` : ''
      return `${item.label} finished${detail}. Press to open`
    }
    case 'failed': {
      const reason = item.detail !== null && item.detail.trim() !== '' ? `: ${item.detail}` : ''
      return `${item.label} failed${reason}. Press to retry`
    }
  }
}

/** The longest delay `setTimeout` keeps; a longer one is "never hand off by itself". */
const MAX_TIMER_MS = 2 ** 31 - 1

/**
 * State holder for a baton host. Tracks durable processes from in-place start through pinch-off
 * handoff to completion, failure, or dismissal (`ConveyBatonState`).
 *
 * `handoffAfterMillis` is how long an `in-place` item stays in its originating control before the host
 * hands it off to the dock by itself; `Infinity` hands off only when `handoff` is called.
 */
export class ConveyBatonState {
  readonly handoffAfterMillis: number
  readonly #items: ConveyBatonItem[] = []
  readonly #listeners = new Set<() => void>()

  constructor(handoffAfterMillis = 1200) {
    if (typeof handoffAfterMillis !== 'number' || Number.isNaN(handoffAfterMillis) || handoffAfterMillis < 0) {
      throw new ConveyViolationError(`handoffAfterMillis must be non-negative, was ${handoffAfterMillis}`)
    }
    this.handoffAfterMillis = handoffAfterMillis
  }

  /** All active processes in start order (a copy). */
  get items(): readonly ConveyBatonItem[] {
    return [...this.#items]
  }

  /** Processes currently living in the dock (`running`, `done`, `failed`). */
  get dockedItems(): readonly ConveyBatonItem[] {
    return this.#items.filter(isConveyBatonDocked)
  }

  /** Looks up a process by `id`, or `null` if not present. */
  item(id: string): ConveyBatonItem | null {
    return this.#items.find((item) => item.id === id) ?? null
  }

  /**
   * Starts tracking a process in its originating control (`originKey`). If `id` is already tracked,
   * it is replaced. `act`'s id, when given, is kept as the item's `detail`, as Kotlin keeps `act.id.value`.
   */
  start(id: string, label: string, originKey: string, act?: { readonly id: string } | null): void {
    if (typeof id !== 'string' || id.trim() === '') throw new ConveyViolationError('ConveyBaton id must not be blank')
    if (typeof label !== 'string' || label.trim() === '') throw new ConveyViolationError('ConveyBaton label must not be blank')
    if (typeof originKey !== 'string' || originKey.trim() === '') {
      throw new ConveyViolationError('ConveyBaton originKey must not be blank')
    }
    const next: ConveyBatonItem = Object.freeze({
      id,
      label: label.trim(),
      originKey,
      phase: 'in-place' as const,
      progress: null,
      detail: act?.id ?? null,
    })
    const index = this.#items.findIndex((item) => item.id === id)
    if (index >= 0) this.#items[index] = next
    else this.#items.push(next)
    this.#emit()
  }

  /** Hands an `in-place` process off to the dock. No-op if already handed off. */
  handoff(id: string): void {
    this.#update(id, (current) => (current.phase === 'in-place' ? { ...current, phase: 'handing-off' } : current))
  }

  /** Marks the flight complete so the baton settles into `running`. */
  finishHandoff(id: string): void {
    this.#update(id, (current) => (current.phase === 'handing-off' ? { ...current, phase: 'running' } : current))
  }

  /** Updates determinate progress (`0..1`, clamped) or `null` for indeterminate work. */
  progress(id: string, fraction: number | null): void {
    const clamped = fraction === null || Number.isNaN(fraction) ? null : Math.min(1, Math.max(0, fraction))
    this.#update(id, (current) => ({ ...current, progress: clamped }))
  }

  /**
   * Completes a process. If it never left its originating control (`in-place`) it is removed, so no
   * unnecessary docked baton is created; otherwise it settles in the dock as `done`.
   */
  complete(id: string, detail: string | null = null): void {
    const index = this.#items.findIndex((item) => item.id === id)
    if (index < 0) return
    const current = this.#items[index]!
    if (current.phase === 'in-place') this.#items.splice(index, 1)
    else this.#items[index] = Object.freeze({ ...current, phase: 'done' as const, progress: 1, detail })
    this.#emit()
  }

  /** Marks a process as `failed` with `reason`, holding retry in place. */
  fail(id: string, reason: string): void {
    if (typeof reason !== 'string' || reason.trim() === '') throw new ConveyViolationError('Failure reason must not be blank')
    this.#update(id, (current) => ({ ...current, phase: 'failed', detail: reason.trim() }))
  }

  /** Removes a process from the host. */
  dismiss(id: string): void {
    const before = this.#items.length
    for (let i = this.#items.length - 1; i >= 0; i--) if (this.#items[i]!.id === id) this.#items.splice(i, 1)
    if (this.#items.length < before) this.#emit()
  }

  /** Calls `listener` after any item changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #update(id: string, transform: (item: ConveyBatonItem) => ConveyBatonItem): void {
    const index = this.#items.findIndex((item) => item.id === id)
    if (index < 0) return
    const current = this.#items[index]!
    const next = transform(current)
    if (next === current) return
    this.#items[index] = Object.freeze({ ...next })
    this.#emit()
  }

  #emit(): void {
    for (const listener of [...this.#listeners]) listener()
  }
}

/** `detail` of `convey-baton-open`, `-retry` and `-cancel`. */
export interface ConveyBatonItemDetail {
  readonly item: ConveyBatonItem
}

/** `detail` of `convey-baton-change`. */
export interface ConveyBatonChangeDetail {
  readonly items: readonly ConveyBatonItem[]
}

/** Pixels the flight capsule never shrinks below (Kotlin's `coerceAtLeast(12f)`). */
const MIN_CAPSULE_PX = 12

interface Flight {
  capsule: HTMLElement | undefined
  animation: Animation | undefined
  timer: ReturnType<typeof setTimeout> | undefined
}

interface Pill {
  readonly yield: HTMLElement
  readonly button: HTMLButtonElement
  readonly text: HTMLElement
  readonly reason: HTMLElement
  phase: ConveyBatonPhase | undefined
}

export class ConveyBatonElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['handoff-after-ms']
  }

  #shadow: ShadowRoot
  #layer: HTMLElement
  #dock: HTMLElement
  #status: HTMLElement
  #state: ConveyBatonState
  #unsubscribe: (() => void) | undefined
  #unsubscribePolicy: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>()
  readonly #flights = new Map<string, Flight>()
  readonly #pills = new Map<string, Pill>()

  constructor() {
    super()
    this.#state = new ConveyBatonState(this.#handoffFromAttribute())
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .layer { position: absolute; inset: 0; pointer-events: none; overflow: visible; z-index: 1; }
        .capsule { position: absolute; border-radius: 9999px; background: color-mix(in srgb, ${ConveyColorVar.Primary} 85%, transparent); }
        .dock { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
        .dock:not([data-has-items]) { display: none; }
        .dock[data-landing] { min-height: 2.25rem; min-width: 2.25rem; }
        .yield {
          ${followShape('control', '1rem')}
          overflow: hidden;
        }
        .pill {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          box-sizing: border-box;
          margin: 0;
          padding: 0.375rem 0.75rem;
          font: inherit;
          font-size: 0.8125rem;
          text-align: start;
          cursor: pointer;
          color: ${ConveyColorVar.OnSurface};
          background: ${ConveyColorVar.SurfaceContainerHigh};
          border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
          border-radius: inherit;
        }
        .pill[data-phase="done"] { border-color: ${ConveyColorVar.Primary}; }
        .pill[data-phase="failed"] { border-color: ${ConveyColorVar.Error}; }
        .pill:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .reason { font-size: 0.6875rem; color: ${ConveyColorVar.Error}; }
        .reason:empty { display: none; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <slot></slot>
      <div class="dock" part="dock" role="group" aria-label="Active work"></div>
      <div class="layer" part="layer" aria-hidden="true"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#layer = this.#shadow.querySelector('.layer')!
    this.#dock = this.#shadow.querySelector('.dock')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    upgradeProperty(this, 'state')
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyBatonJobs))
      this.#sync()
    })
    this.#subscribe()
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe((level) => {
      // Kotlin restarts the flight effect on a policy change: at rest it snaps to the end.
      if (level === 'rest') for (const id of [...this.#flights.keys()]) this.#landFlight(id)
    })
    this.#sync()
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    for (const timer of this.#timers.values()) clearTimeout(timer)
    this.#timers.clear()
    // A flight that is cut off does not dock: reconnecting starts it again.
    for (const id of [...this.#flights.keys()]) this.#dropFlight(id)
  }

  attributeChangedCallback(name: string): void {
    if (name !== 'handoff-after-ms') return
    // A different delay is a different state; what it holds carries over.
    const next = new ConveyBatonState(this.#handoffFromAttribute())
    this.#adopt(next)
  }

  #handoffFromAttribute(): number {
    const raw = this.getAttribute('handoff-after-ms')?.trim().toLowerCase()
    if (raw === undefined || raw === '') return 1200
    if (raw === 'none' || raw === 'infinity') return Infinity
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? n : 1200
  }

  /** Moves the items of the current state into `next` and adopts it. */
  #adopt(next: ConveyBatonState): void {
    // `ConveyBatonState` has no way to load a phase directly, so replay each item to where it was.
    for (const item of this.#state.items) {
      next.start(item.id, item.label, item.originKey, item.detail === null ? null : { id: item.detail })
      if (item.phase !== 'in-place') next.handoff(item.id)
      if (isConveyBatonDocked(item)) next.finishHandoff(item.id)
      if (item.progress !== null) next.progress(item.id, item.progress)
      if (item.phase === 'done') next.complete(item.id, item.detail)
      if (item.phase === 'failed') next.fail(item.id, item.detail ?? 'Failed')
    }
    this.state = next
  }

  /** The state the host draws. Replace it to share one with your own code. */
  get state(): ConveyBatonState {
    return this.#state
  }

  set state(state: ConveyBatonState) {
    this.#state = state
    if (this.isConnected) {
      this.#subscribe()
      this.#sync()
    }
  }

  #subscribe(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = this.#state.subscribe(() => {
      this.#sync()
      this.dispatchEvent(new CustomEvent<ConveyBatonChangeDetail>('convey-baton-change', { detail: { items: this.#state.items } }))
    })
  }

  /** Brings timers, flights, pills and the announcement in line with the state. */
  #sync(): void {
    const items = this.#state.items

    // Auto-handoff: one timer per item that is still in place.
    const inPlace = new Set(items.filter((item) => item.phase === 'in-place').map((item) => item.id))
    for (const [id, timer] of [...this.#timers]) {
      if (!inPlace.has(id)) {
        clearTimeout(timer)
        this.#timers.delete(id)
      }
    }
    const wait = this.#state.handoffAfterMillis
    if (Number.isFinite(wait) && wait <= MAX_TIMER_MS) {
      for (const id of inPlace) {
        if (this.#timers.has(id)) continue
        this.#timers.set(
          id,
          setTimeout(() => {
            this.#timers.delete(id)
            this.#state.handoff(id)
          }, wait),
        )
      }
    }

    // Pills first, so the dock is where it will be when a flight measures it.
    this.#drawDock(items)

    // Flights: one per item that is handing off; gone once it is not.
    const handingOff = new Set(items.filter((item) => item.phase === 'handing-off').map((item) => item.id))
    for (const id of [...this.#flights.keys()]) if (!handingOff.has(id)) this.#dropFlight(id)
    for (const item of items) {
      // Landing one flight (at rest, at once) re-enters this method; read the item as it is now.
      const now = this.#state.item(item.id)
      if (now?.phase === 'handing-off' && !this.#flights.has(item.id)) this.#startFlight(now)
    }

    const fresh = this.#state.items
    const last = fresh[fresh.length - 1]
    this.#status.textContent = last ? conveyBatonAnnouncement(last) : ''
  }

  #drawDock(items: readonly ConveyBatonItem[]): void {
    const docked = items.filter(isConveyBatonDocked)
    const keep = new Set(docked.map((item) => item.id))
    for (const [id, pill] of [...this.#pills]) {
      if (!keep.has(id)) {
        pill.yield.remove()
        this.#pills.delete(id)
      }
    }
    docked.forEach((item, index) => {
      let pill = this.#pills.get(item.id)
      if (!pill) {
        pill = this.#makePill(item.id)
        this.#pills.set(item.id, pill)
      }
      const shake = item.phase === 'failed' && pill.phase !== 'failed'
      pill.phase = item.phase

      const running = item.phase === 'running'
      if (!running) pill.yield.setAttribute('state', 'idle')
      else if (item.progress === null) pill.yield.setAttribute('state', 'indeterminate')
      else {
        pill.yield.setAttribute('state', 'determinate')
        pill.yield.setAttribute('progress', String(item.progress))
      }
      pill.yield.setAttribute('label', item.label)

      pill.button.dataset.phase = item.phase
      pill.button.setAttribute('aria-label', conveyBatonAnnouncement(item))
      pill.button.setAttribute(
        'aria-description',
        item.phase === 'running' ? 'in progress' : item.phase === 'done' ? 'finished' : item.phase === 'failed' ? 'failed' : 'active',
      )
      pill.text.textContent = item.phase === 'done' && item.detail !== null && item.detail.trim() !== '' ? item.detail : item.label
      pill.reason.textContent = item.phase === 'failed' && item.detail !== null && item.detail.trim() !== '' ? item.detail : ''

      if (this.#dock.children[index] !== pill.yield) this.#dock.insertBefore(pill.yield, this.#dock.children[index] ?? null)
      if (shake) void playRefuseShake(pill.yield, grammarOf(this))
    })

    const landing = items.some((item) => item.phase === 'handing-off')
    this.#dock.toggleAttribute('data-has-items', docked.length > 0 || landing)
    this.#dock.toggleAttribute('data-landing', landing)
  }

  #makePill(id: string): Pill {
    const yieldEl = document.createElement('convey-yield')
    yieldEl.className = 'yield'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pill'
    button.setAttribute('part', 'pill')
    const text = document.createElement('span')
    const reason = document.createElement('span')
    reason.className = 'reason'
    button.append(text, reason)
    yieldEl.append(button)
    button.addEventListener('click', () => this.#press(id))
    return { yield: yieldEl, button, text, reason, phase: undefined }
  }

  #press(id: string): void {
    const item = this.#state.item(id)
    if (!item) return
    const fire = (type: string) =>
      this.dispatchEvent(new CustomEvent<ConveyBatonItemDetail>(type, { detail: { item } }))
    switch (item.phase) {
      case 'running':
        if (this.hasAttribute('cancellable')) fire('convey-baton-cancel')
        break
      case 'done':
        fire('convey-baton-open')
        this.#state.dismiss(item.id)
        break
      case 'failed':
        fire('convey-baton-retry')
        break
      default:
        break
    }
  }

  /** The viewport rectangle of `el`, by its edges. */
  #rectOf(el: Element): ConveyBatonRect {
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
  }

  #startFlight(item: ConveyBatonItem): void {
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    const origin = nearestOriginRegistry(this)?.boundsFor(item.originKey)
    const flight: Flight = { capsule: undefined, animation: undefined, timer: undefined }
    this.#flights.set(item.id, flight)

    if (ConveyMotionPolicy.current === 'rest') {
      this.#landFlight(item.id)
      return
    }

    const host = this.#rectOf(this)
    const dock = this.#rectOf(this.#dock)
    if (origin && this.isConnected) {
      const from: ConveyBatonRect = { left: origin.x, top: origin.y, right: origin.x + origin.width, bottom: origin.y + origin.height }
      const frame = (t: number): Keyframe => {
        const r = conveyBatonInterpolatedRect(from, dock, t)
        return {
          left: `${r.left - host.left}px`,
          top: `${r.top - host.top}px`,
          width: `${Math.max(r.right - r.left, MIN_CAPSULE_PX)}px`,
          height: `${Math.max(r.bottom - r.top, MIN_CAPSULE_PX)}px`,
        }
      }
      const capsule = document.createElement('div')
      capsule.className = 'capsule'
      capsule.setAttribute('part', 'capsule')
      Object.assign(capsule.style, frame(0))
      this.#layer.append(capsule)
      flight.capsule = capsule
      const animation = safeAnimate(capsule, [frame(0), frame(1)], { duration: durationMs, easing })
      if (animation) {
        flight.animation = animation
        void animation.finished.then(
          () => {
            if (this.#flights.get(item.id) === flight) this.#landFlight(item.id)
          },
          () => undefined,
        )
        return
      }
      this.#landFlight(item.id)
      return
    }
    // Nothing to draw, but the flight still takes its time, as it does in Kotlin.
    flight.timer = setTimeout(() => {
      if (this.#flights.get(item.id) === flight) this.#landFlight(item.id)
    }, durationMs)
  }

  /** The flight ended: the capsule goes and the item docks. */
  #landFlight(id: string): void {
    if (!this.#flights.has(id)) return
    this.#dropFlight(id)
    this.#state.finishHandoff(id)
  }

  /** Ends a flight without docking its item. */
  #dropFlight(id: string): void {
    const flight = this.#flights.get(id)
    if (!flight) return
    this.#flights.delete(id)
    if (flight.timer !== undefined) clearTimeout(flight.timer)
    flight.animation?.cancel()
    flight.capsule?.remove()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-baton')) {
  customElements.define('convey-baton', ConveyBatonElement)
}
