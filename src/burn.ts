import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import { mix, registerJobs, meaningTiming, setExpanded } from './c4-support.js'

/**
 * `ConveyBurn` — prescribed-burning workspace composting; the web port of convey's `ConveyBurn`
 * (`conveyBurnPartition`, `conveyBurnAnnouncement`, `ConveyBurnState`, `ConveyBurnEdge`).
 *
 * Replaces tab and draft hoarding and "clean up old items" dialogs: items untouched for
 * `coldAfterMillis` are cold underbrush; a burn folds all of them at once into one calm, reversible
 * Ghost strip at the edge of the workspace and leaves the living items exactly where they are.
 * Pressing the strip restores them all; if nobody does, the compost commits when the Ghost window
 * (`ghostWindowMillis`, default 10 s) ends.
 *
 * ```ts
 * const burn = new ConveyBurnState<Tab>(7 * 24 * 3600_000)
 * tabs = burn.runBurn(tabs.map(toItem), Date.now()).map(fromItem)   // the living ones stay
 * edge.state = burn
 * edge.addEventListener('convey-burn-restore', (e) => tabs.push(...e.detail.items))
 * edge.addEventListener('convey-burn-commit', (e) => archive(e.detail.items))
 * ```
 * ```html
 * <convey-burn></convey-burn>
 * ```
 *
 * `<convey-burn>` (convey's `ConveyBurnEdge`) has no box while nothing is composted; when a burn
 * composts something it opens (the `reveal` meaning, `dismiss` on the way out; no motion under
 * `rest`) reading "2 cold items composted · Restore". As in Kotlin the window restarts whenever the
 * count changes, a window of 0 never auto-commits, and a restore does not fire `convey-burn-commit`.
 *
 * Properties: `state` (a `ConveyBurnState`; one private to the element until you set one, which
 * needs `cold-after-ms`, so the default is a state with a week), attributes `cold-after-ms` and
 * `ghost-window-ms` build that default. Events: `convey-burn-restore` and `convey-burn-commit`,
 * each `detail: { items }`.
 *
 * Accessibility: a native `<button>` in a polite live region named "2 cold items composted. Press
 * to restore" (`conveyBurnAnnouncement`).
 *
 * Jobs (`employment.jobs`): Report, Group, Confirm (declared), Invite, Receive (derived in Kotlin).
 */

/** Everything a prescribed burn edge does (`employment.jobs`). */
export const ConveyBurnJobs: readonly ConveyJob[] = Object.freeze(['report', 'group', 'confirm', 'invite', 'receive'])

/** One workspace item tracked for living contact. */
export interface ConveyBurnItem<T> {
  readonly id: string
  readonly value: T
  readonly label: string
  readonly lastTouchedAtMillis: number
}

/**
 * Pure partition of `items` at `nowMillis` into `[living, underbrush]`: items untouched for at
 * least `coldAfterMillis` are underbrush; everything else stays living. Order is kept. Throws
 * `RangeError` unless `coldAfterMillis` is positive.
 */
export function conveyBurnPartition<T>(
  items: readonly ConveyBurnItem<T>[],
  nowMillis: number,
  coldAfterMillis: number,
): [living: ConveyBurnItem<T>[], underbrush: ConveyBurnItem<T>[]] {
  if (!(coldAfterMillis > 0)) throw new RangeError(`coldAfterMillis must be positive, was ${coldAfterMillis}`)
  const living: ConveyBurnItem<T>[] = []
  const cold: ConveyBurnItem<T>[] = []
  for (const item of items) (nowMillis - item.lastTouchedAtMillis < coldAfterMillis ? living : cold).push(item)
  return [living, cold]
}

/** Deterministic screen-reader announcement for the composted Ghost strip (empty for none). */
export function conveyBurnAnnouncement(compostedCount: number): string {
  if (compostedCount <= 0) return ''
  const noun = compostedCount === 1 ? 'cold item' : 'cold items'
  return `${compostedCount} ${noun} composted. Press to restore`
}

/** The strip's visible text, exactly convey's. */
export function conveyBurnStripText(count: number): string {
  return `${count} ${count === 1 ? 'cold item' : 'cold items'} composted · Restore`
}

type Listener = () => void

/** State holder for the edge. */
export class ConveyBurnState<T> {
  readonly coldAfterMillis: number
  readonly ghostWindowMillis: number
  #composted: ConveyBurnItem<T>[] = []
  #listeners = new Set<Listener>()

  constructor(coldAfterMillis: number, ghostWindowMillis = 10_000) {
    if (!(coldAfterMillis > 0)) throw new RangeError(`coldAfterMillis must be positive, was ${coldAfterMillis}`)
    if (!(ghostWindowMillis >= 0)) throw new RangeError(`ghostWindowMillis must be non-negative, was ${ghostWindowMillis}`)
    this.coldAfterMillis = coldAfterMillis
    this.ghostWindowMillis = ghostWindowMillis
  }

  /** Cold items currently held in the reversible Ghost strip. */
  get compostedItems(): readonly ConveyBurnItem<T>[] {
    return this.#composted
  }

  /**
   * Runs a prescribed burn over `items` at `nowMillis`: moves cold underbrush into
   * `compostedItems` (an id already composted is not added twice) and returns the living items.
   */
  runBurn(items: readonly ConveyBurnItem<T>[], nowMillis: number): ConveyBurnItem<T>[] {
    const [living, cold] = conveyBurnPartition(items, nowMillis, this.coldAfterMillis)
    if (cold.length > 0) {
      const existing = new Set(this.#composted.map((i) => i.id))
      const added = cold.filter((i) => !existing.has(i.id))
      if (added.length > 0) {
        this.#composted = [...this.#composted, ...added]
        this.#notify()
      }
    }
    return living
  }

  /** Restores every composted item from the Ghost strip and returns them. */
  restoreAll(): ConveyBurnItem<T>[] {
    if (this.#composted.length === 0) return []
    const restored = this.#composted
    this.#composted = []
    this.#notify()
    return [...restored]
  }

  /** Restores one composted item by `id`, or `undefined` if it is not there. */
  restore(id: string): ConveyBurnItem<T> | undefined {
    const idx = this.#composted.findIndex((i) => i.id === id)
    if (idx < 0) return undefined
    const [item] = this.#composted.splice(idx, 1)
    this.#composted = [...this.#composted]
    this.#notify()
    return item
  }

  /** Commits the composted batch once the reversal window ends, and returns it. */
  commitCompost(): ConveyBurnItem<T>[] {
    if (this.#composted.length === 0) return []
    const committed = this.#composted
    this.#composted = []
    this.#notify()
    return [...committed]
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

export interface ConveyBurnEventDetail<T = unknown> {
  readonly items: readonly ConveyBurnItem<T>[]
}

const WEEK_MS = 7 * 24 * 3600_000

export class ConveyBurnElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['cold-after-ms', 'ghost-window-ms']
  }

  #shadow: ShadowRoot
  #wrap: HTMLElement
  #button: HTMLButtonElement
  #state: ConveyBurnState<unknown> | undefined
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #timer: ReturnType<typeof setTimeout> | undefined
  #anim: Animation | undefined
  #open = false
  #count = 0

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .strip { display: block; box-sizing: border-box; min-height: 2.75rem; padding: 0.375rem 0.75rem; cursor: pointer; font: inherit;
          font-size: 0.8125rem; color: inherit; text-align: start; background: ${ConveyColorVar.SurfaceContainerLow};
          border: 1px solid ${mix('currentColor', 35)}; ${followShape('surface', '0.75rem')} }
        .strip:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      </style>
      <div class="wrap" hidden><button type="button" class="strip" part="strip" aria-live="polite"></button></div>
    `
    this.#wrap = this.#shadow.querySelector('.wrap')!
    this.#button = this.#shadow.querySelector('.strip')!
    this.#button.addEventListener('click', () => {
      const restored = this.state.restoreAll()
      if (restored.length > 0) {
        this.dispatchEvent(new CustomEvent<ConveyBurnEventDetail>('convey-burn-restore', { detail: { items: restored } }))
      }
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
    this.#undoJobs = registerJobs(this, ConveyBurnJobs)
    this.#subscribe()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    clearTimeout(this.#timer)
    this.#timer = undefined
    this.#anim?.cancel()
  }

  attributeChangedCallback(): void {
    // `cold-after-ms` and `ghost-window-ms` are read once, when the default state is made.
  }

  get state(): ConveyBurnState<unknown> {
    if (this.#state === undefined) {
      const cold = Number.parseInt(this.getAttribute('cold-after-ms') ?? '', 10)
      const ghost = Number.parseInt(this.getAttribute('ghost-window-ms') ?? '', 10)
      this.#state = new ConveyBurnState<unknown>(cold > 0 ? cold : WEEK_MS, ghost >= 0 ? ghost : 10_000)
    }
    return this.#state
  }

  set state(value: ConveyBurnState<unknown>) {
    if (!(value instanceof ConveyBurnState)) throw new TypeError('<convey-burn>.state must be a ConveyBurnState.')
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#render(false)
    }
  }

  #subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.state.onChange(() => this.#render(true))
  }

  #render(animate: boolean): void {
    const state = this.state
    const count = state.compostedItems.length
    if (count > 0) {
      this.#button.textContent = conveyBurnStripText(count)
      this.#button.setAttribute('aria-label', conveyBurnAnnouncement(count))
    }
    // The window restarts whenever the count changes (convey's LaunchedEffect(count, window)).
    if (count !== this.#count) {
      this.#count = count
      clearTimeout(this.#timer)
      this.#timer = undefined
      if (count > 0 && state.ghostWindowMillis > 0) {
        this.#timer = setTimeout(() => {
          this.#timer = undefined
          const committed = state.commitCompost()
          if (committed.length > 0) {
            this.dispatchEvent(new CustomEvent<ConveyBurnEventDetail>('convey-burn-commit', { detail: { items: committed } }))
          }
        }, state.ghostWindowMillis)
      }
    }
    const open = count > 0
    if (open === this.#open) return
    this.#open = open
    if (!animate) {
      this.#anim?.cancel()
      this.#wrap.hidden = !open
      return
    }
    this.#anim = setExpanded(this.#wrap, open, meaningTiming(this, open ? 'reveal' : 'dismiss'), this.#anim)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-burn')) {
  customElements.define('convey-burn', ConveyBurnElement)
}
