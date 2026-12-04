import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { grammarOf, whenContextReady } from './context.js'
import { animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyReversalState } from './reversal.js'
import { defaultReversalWindows } from './act.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for checkboxes and bulk-confirm dialogs. Invented in this library;
 * `convey` ports it as `ConveyShoal`.
 *
 * A checkbox is a second control standing beside every row, there only to say "this one too",
 * and the bulk act it feeds usually ends in "Delete 12 items?". In a shoal the rows themselves are
 * the selection, and a selection is a thing you can see:
 *
 * - **Selected items lean into one mass.** Each selected item is moved a little toward the
 *   centroid of the selection, and tilted toward it when it sits beside it rather than above or
 *   below (`shoalLean`), so the selection reads as one body without a mark on every row
 *   (`one-element.identity`: the rows are not joined by a separate object). The move is the
 *   `morph` meaning (one set of rows becoming one body; `grammar.no-local-timing`), and it
 *   retargets from where it is drawn (`grammar.truthful-retarget`). A selected item also carries
 *   a hairline outline, so a selection of one, which has nothing to lean toward, is still visible;
 *   no colour marks it (`channels.hue-rank` is retired, and nothing here paints rank).
 * - **Shared Acts grow from the mass's edge.** Elements slotted as `slot="acts"` (normally
 *   `<convey-offer>`s) exist only while something is selected, and are placed against the bottom
 *   edge of the mass, at its leading side, growing out of it with the `reveal` meaning and leaving
 *   with `dismiss` (`continuity.antecedent`: they appear from the thing they act on). They follow
 *   the mass as it changes.
 * - **Bulk destroy leaves one Ghost whose thickness is the count.** A shared `ConveyAct.destroy`
 *   offered from the acts slot is held by the shoal the way `<convey-reversal>` holds one item
 *   (`behavior.ghost`): the offer finds the shoal as its reversal, `detail.reversal.state` is the
 *   shoal's `state` and `detail.reversal.item` the current selection, so the listener is the same
 *   one line it is for a single item. The destroyed items collapse into one residue at the place
 *   of the first of them, as thick as `ghostThickness(count)`: the single-item residue height,
 *   plus one stratum per further item, and it draws one hairline per item, capped (so a hundred items do not push the page
 *   away; past the cap the count is in its words). Restoring it brings every item back, selected
 *   again; letting its window pass fires `convey-commit` with the ids, the caller's signal to
 *   delete them for real. The window comes from the act's scope (`behavior.ghost-window`, a
 *   collection's 30 s by default) through the offer, as it does for a reversal.
 *
 * ### Selection without checkboxes
 *
 * - Pointer: a long press (600 ms, `conveyLongPress`'s default) or a Ctrl/Cmd-click on an item
 *   starts a selection with it. Once something is selected, a plain click toggles an item (and
 *   does not reach the item's own click handler or link), and Shift-click extends from the last
 *   item touched. With nothing selected, a click is the item's own.
 * - Keyboard: the items are a roving-tabindex `listbox` (`role="listbox"`,
 *   `aria-multiselectable="true"`, each item `role="option"` with `aria-selected`), so a screen
 *   reader hears what a checkbox list would say. Arrows move, Space toggles, Shift+Arrow extends,
 *   Ctrl/Cmd+A selects all, Home/End jump, Escape clears. A polite live region says how many are
 *   selected, and the Ghost's removal and restoration.
 *
 * The caller owns the selection (`selected`, a property and a space-separated attribute of
 * item ids): every gesture fires `convey-select` with the ids it wants selected and a `reason`,
 * and changes nothing until the caller writes them back, as `<convey-chip>` and
 * `<convey-switch>` do. The shoal does write presentation onto its items: `role`,
 * `aria-selected`, `tabindex`, an inline `transform` (the lean; it replaces one of the caller's)
 * and, while a Ghost stands in for them, an inline `order` and `data-convey-ghosted`.
 *
 * ```html
 * <convey-shoal label="Messages">
 *   <div data-id="m1">Lunch?</div>
 *   <div data-id="m2">Invoice 41</div>
 *   <convey-offer slot="acts" purpose="Delete selected"><span slot="invite">Delete</span></convey-offer>
 * </convey-shoal>
 * <script>
 *   shoal.addEventListener('convey-select', (e) => (shoal.selected = e.detail.selected))
 *   offer.act = ConveyAct.destroy({ id: 'messages.delete', subject: 'selection', target: 'inbox',
 *     scope: 'collection', inverse: ConveyAct.create({ id: 'messages.restore', subject: 'selection', into: 'inbox' }) })
 *   offer.addEventListener('convey-invoke', (e) => e.detail.reversal.state.destroy(e.detail.reversal.item))
 *   shoal.addEventListener('convey-commit', (e) => api.delete(e.detail.ids))
 * </script>
 * ```
 *
 * Attributes: `selected`, `label` (the listbox's accessible name), `window-ms` (how long the
 * Ghost stays; set from the act by the offer unless the page sets it; default 30000). The items
 * are laid out by the shoal's `mass` part, a flex column by default (`::part(mass)` restyles it;
 * the Ghost is placed with `order`, so any flex or grid layout keeps it where the items were).
 *
 * Jobs (`employment.jobs`): Group (the mass), Identify (selected from not), Invite (the shared
 * acts), Report (the count), Receive (the Ghost is where a bulk act's consequence lands).
 */

/** The jobs a shoal does (`employment.jobs`). */
export const ConveyShoalJobs: readonly ConveyJob[] = Object.freeze(['group', 'identify', 'invite', 'report', 'receive'])

/** Why `convey-select` fired. */
export type ConveyShoalSelectReason = 'toggle' | 'range' | 'all' | 'clear' | 'destroy' | 'restore'

/** `convey-select`'s `detail`. */
export interface ConveyShoalSelectDetail {
  /** Every id the gesture asks to have selected, in document order. */
  readonly selected: readonly string[]
  readonly reason: ConveyShoalSelectReason
  /** The item the gesture was on, when there was one. */
  readonly id?: string
}

/** `convey-commit`'s `detail`: the ids whose Ghost's window passed. */
export interface ConveyShoalCommitDetail {
  readonly ids: readonly string[]
}

/** An item's layout box, before any lean. */
export interface ConveyShoalBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** How far one selected item leans: a translation in px and a tilt in degrees (clockwise). */
export interface ConveyShoalLean {
  readonly dx: number
  readonly dy: number
  readonly tilt: number
}

export interface ConveyShoalLeanOptions {
  /** The fraction of the distance to the centroid an item moves. Default 0.2. */
  readonly pull?: number
  /** The most an item moves, in px. Default 10. */
  readonly max?: number
  /** The most an item tilts, in degrees, when it sits fully beside the centroid. Default 1.5. */
  readonly maxTilt?: number
}

/**
 * How each of the selected `boxes` leans toward the selection's centroid: by `pull` of its
 * distance from it, never more than `max` px, and tilted by up to `maxTilt` degrees in proportion
 * to how much of that lean is sideways (an item left of the centroid tilts clockwise, its top
 * toward the mass). A box at the centroid (a selection of one, or the middle of three in a row)
 * does not lean. Pure: the browser tests check the element applies it.
 */
export function shoalLean(boxes: readonly ConveyShoalBox[], options: ConveyShoalLeanOptions = {}): ConveyShoalLean[] {
  const pull = options.pull ?? 0.2
  const max = options.max ?? 10
  const maxTilt = options.maxTilt ?? 1.5
  if (boxes.length === 0) return []
  const centers = boxes.map((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }))
  const cx = centers.reduce((s, c) => s + c.x, 0) / centers.length
  const cy = centers.reduce((s, c) => s + c.y, 0) / centers.length
  return centers.map((c) => {
    const vx = cx - c.x
    const vy = cy - c.y
    const d = Math.hypot(vx, vy)
    if (d < 1e-6) return { dx: 0, dy: 0, tilt: 0 }
    const m = Math.min(d * pull, max)
    const dx = (vx / d) * m
    const dy = (vy / d) * m
    return { dx, dy, tilt: max > 0 ? (dx / max) * maxTilt : 0 }
  })
}

export interface ConveyGhostThicknessOptions {
  /** The thickness of a single item's residue, in px. Default 40, `<convey-reversal>`'s `residue-height`. */
  readonly base?: number
  /** What each further item adds, in px: one stratum. Default 4. */
  readonly step?: number
  /** The most strata drawn. Default 15, so the thickest Ghost is 100 px by default. */
  readonly maxStrata?: number
}

/**
 * The Ghost's thickness for `count` destroyed items: `base` for one, plus `step` for each further
 * item, up to `maxStrata` further items. Linear because a person reads a stack of layers by
 * counting, and capped because a residue that grows without bound pushes the rest of the
 * collection off the screen to say "many".
 */
export function ghostThickness(count: number, options: ConveyGhostThicknessOptions = {}): number {
  const base = options.base ?? 40
  const step = options.step ?? 4
  const maxStrata = options.maxStrata ?? 15
  const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1))
  return base + step * Math.min(n - 1, maxStrata)
}

/** `ConveyReversalState` that remembers how its last pending batch ended. */
class ShoalReversalState extends ConveyReversalState<readonly string[]> {
  lastEnded: 'commit' | 'restore' | null = null

  override commit(): void {
    if (this.pending !== null) this.lastEnded = 'commit'
    super.commit()
  }

  override restore(): void {
    if (this.pending !== null) this.lastEnded = 'restore'
    super.restore()
  }
}

/** `conveyLongPress`'s default hold. An input threshold, not a motion. */
const LONG_PRESS_MS = 600
/** How far a press may wander before it is a drag, not a long press. */
const LONG_PRESS_SLOP_PX = 8
/** The gap between the mass's edge and the acts that grow from it. */
const ACTS_GAP_PX = 8

const EMPTY: readonly string[] = Object.freeze([])

/** One stratum of the Ghost: a hairline and its gap. Equal to `ghostThickness`'s default step. */
const STRATUM_PX = 4

export class ConveyShoalElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['selected', 'label', 'window-ms']
  }

  #shadow: ShadowRoot
  #listbox: HTMLElement
  #ghost: HTMLElement
  #ghostLabel: HTMLElement
  #strata: HTMLElement
  #acts: HTMLElement
  #status: HTMLElement
  #state = new ShoalReversalState([])
  #item: readonly string[] = EMPTY
  /** The batch the Ghost stands for, or `null`. */
  #ghosted: readonly string[] | null = null
  #ghostTimer: ReturnType<typeof setTimeout> | undefined
  #ghostHeld = false
  #keyboardLast = true
  #anchor: string | undefined
  #active: string | undefined
  #announcedCount: number | undefined
  #actsShown = false
  #actsAnim: Animation | undefined
  #press: { id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | undefined
  #suppressClick = false
  #mutations: MutationObserver | undefined
  #resize: ResizeObserver | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #rendering = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .mass { display: flex; flex-direction: column; gap: inherit; }
        .listbox { display: contents; }
        ::slotted([role="option"]) { outline-offset: -1px; }
        ::slotted([aria-selected="true"]) { outline: 1px solid currentColor; }
        ::slotted([role="option"]:focus-visible) { outline: 2px solid currentColor; outline-offset: 2px; }
        ::slotted([data-convey-ghosted]) { display: none !important; }
        .ghost { display: none; order: 1; box-sizing: border-box; position: relative; cursor: pointer;
          flex-direction: column; padding: 0 12px 6px; border-radius: 8px; overflow: hidden; }
        .ghost:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
        .ghost-label { flex: 1; display: flex; align-items: center; min-height: 0; }
        .strata { flex: none; pointer-events: none;
          background: repeating-linear-gradient(to bottom, currentColor 0 1px, transparent 1px 4px); }
        .acts { position: absolute; display: none; z-index: 1; transform-origin: top left; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="mass" part="mass">
        <div class="listbox" role="listbox" aria-multiselectable="true"><slot></slot></div>
        <div class="ghost" part="ghost" role="button" tabindex="0"><span class="ghost-label"></span><div class="strata" part="strata"></div></div>
      </div>
      <div class="acts" part="acts"><slot name="acts"></slot></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#listbox = this.#shadow.querySelector('.listbox')!
    this.#ghost = this.#shadow.querySelector('.ghost')!
    this.#ghostLabel = this.#shadow.querySelector('.ghost-label')!
    this.#strata = this.#shadow.querySelector('.strata')!
    this.#acts = this.#shadow.querySelector('.acts')!
    this.#status = this.#shadow.querySelector('.status')!

    this.#state.onChange(() => this.#onBatch())

    this.addEventListener('click', (e) => this.#onClick(e), true)
    this.addEventListener('pointerdown', (e) => this.#onPointerDown(e as PointerEvent))
    this.addEventListener('pointermove', (e) => this.#onPointerMove(e as PointerEvent))
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) this.addEventListener(type, () => this.#cancelPress())
    this.addEventListener('contextmenu', (e) => {
      if (this.#suppressClick) e.preventDefault()
    })
    this.addEventListener('keydown', (e) => this.#onKeyDown(e))
    // Which hand pressed last decides whether a bulk destroy hands focus to the Ghost: a click
    // focuses the offer it lands on, and a Ghost that took that focus would hold its window open.
    this.addEventListener('pointerdown', () => (this.#keyboardLast = false), { capture: true })
    this.addEventListener('keydown', () => (this.#keyboardLast = true), { capture: true })
    this.addEventListener('focusin', (e) => {
      const id = this.#optionOf(e.target)?.dataset.id
      if (id !== undefined && id !== this.#active) {
        this.#active = id
        this.#roveTabIndex()
      }
    })

    this.#ghost.addEventListener('click', () => this.#state.restore())
    this.#ghost.addEventListener('keydown', (e) => {
      if (e.target !== this.#ghost || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      this.#state.restore()
    })
    this.#ghost.addEventListener('focusin', () => {
      this.#ghostHeld = true
      this.#clearGhostTimer()
    })
    this.#ghost.addEventListener('focusout', () => {
      this.#ghostHeld = false
      if (this.#ghosted !== null) this.#startGhostTimer()
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['selected'])
    this.#labelListbox()
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => {
        if (!this.#rendering) this.#render(false)
      })
      this.#mutations.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id', 'slot'] })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#render(false))
      this.#resize.observe(this)
    }
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyShoalJobs))
    })
    this.#render(false)
    if (this.#ghosted !== null && !this.#ghostHeld) this.#startGhostTimer()
  }

  disconnectedCallback(): void {
    this.#mutations?.disconnect()
    this.#resize?.disconnect()
    this.#mutations = undefined
    this.#resize = undefined
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#cancelPress()
    this.#clearGhostTimer()
    if (this.#ghosted === null) return
    // Leaving the page commits a pending batch, as a <convey-reversal> does: the Ghost that
    // offered the undo is gone. A move (reconnected by the next microtask) is not a departure.
    queueMicrotask(() => {
      if (!this.isConnected && this.#ghosted !== null) this.#state.commit()
    })
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'label') this.#labelListbox()
    else if (name === 'selected') this.#render(true)
    else if (name === 'window-ms' && this.#ghosted !== null && !this.#ghostHeld) this.#startGhostTimer()
  }

  /** The selected item ids, from the `selected` attribute. Writing it rewrites the attribute. */
  get selected(): readonly string[] {
    const raw = this.getAttribute('selected')
    if (raw === null) return EMPTY
    return [...new Set(raw.split(/\s+/).filter((s) => s !== ''))]
  }

  set selected(value: Iterable<string> | null | undefined) {
    const ids = value === null || value === undefined ? [] : [...new Set([...value].map(String))]
    if (ids.length === 0) this.removeAttribute('selected')
    else this.setAttribute('selected', ids.join(' '))
  }

  /**
   * The shoal's batch reversal: `<convey-offer act>`'s `detail.reversal.state` when a destroy is
   * offered from the acts slot. `state.destroy(shoal.item)` collapses the selection into one Ghost.
   */
  get state(): ConveyReversalState<readonly string[]> {
    return this.#state
  }

  /** The current selection as one value (the same array until the selection changes), for `state.destroy`. */
  get item(): readonly string[] {
    return this.#item
  }

  // ── Items ─────────────────────────────────────────────────────────────────

  #options(): HTMLElement[] {
    return [...this.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.id !== undefined && el.slot !== 'acts',
    )
  }

  /** The visible items (not standing behind a Ghost). */
  #live(): HTMLElement[] {
    return this.#options().filter((el) => !el.hasAttribute('data-convey-ghosted'))
  }

  #optionOf(target: EventTarget | null): HTMLElement | undefined {
    let node = target instanceof Element ? target : null
    while (node !== null && node.parentElement !== this) node = node.parentElement
    if (!(node instanceof HTMLElement) || node.dataset.id === undefined || node.slot === 'acts') return undefined
    return node
  }

  /** The selection as it stands on screen: selected ids that name a live item, in document order. */
  #effectiveSelection(): string[] {
    const selected = new Set(this.selected)
    return this.#live()
      .map((el) => el.dataset.id!)
      .filter((id) => selected.has(id))
  }

  // ── Gestures ──────────────────────────────────────────────────────────────

  #request(selected: readonly string[], reason: ConveyShoalSelectReason, id?: string): void {
    const order = this.#options().map((el) => el.dataset.id!)
    const wanted = new Set(selected)
    const ordered = order.filter((x) => wanted.has(x))
    const detail: ConveyShoalSelectDetail = id === undefined ? { selected: ordered, reason } : { selected: ordered, reason, id }
    this.dispatchEvent(new CustomEvent('convey-select', { detail }))
  }

  #toggle(id: string): void {
    const current = new Set(this.#effectiveSelection())
    if (current.has(id)) current.delete(id)
    else current.add(id)
    this.#anchor = id
    this.#request([...current], 'toggle', id)
  }

  #extendTo(id: string, from?: string): void {
    const order = this.#live().map((el) => el.dataset.id!)
    const anchor = from ?? this.#anchor ?? id
    const a = order.indexOf(anchor)
    const b = order.indexOf(id)
    const current = new Set(this.#effectiveSelection())
    if (a >= 0 && b >= 0) for (const x of order.slice(Math.min(a, b), Math.max(a, b) + 1)) current.add(x)
    else current.add(id)
    this.#request([...current], 'range', id)
  }

  #onClick(e: MouseEvent): void {
    const option = this.#optionOf(e.target)
    if (option === undefined) return
    const id = option.dataset.id!
    const selecting = this.#effectiveSelection().length > 0
    if (this.#suppressClick) {
      this.#suppressClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (e.shiftKey && (selecting || this.#anchor !== undefined)) this.#extendTo(id)
    else if (e.ctrlKey || e.metaKey || selecting) this.#toggle(id)
    else return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  #onPointerDown(e: PointerEvent): void {
    if (e.button !== undefined && e.button !== 0) return
    const option = this.#optionOf(e.target)
    if (option === undefined) return
    this.#cancelPress()
    this.#suppressClick = false
    const id = option.dataset.id!
    const timer = setTimeout(() => {
      this.#press = undefined
      this.#suppressClick = true
      this.#toggle(id)
    }, LONG_PRESS_MS)
    this.#press = { id, x: e.clientX, y: e.clientY, timer }
  }

  #onPointerMove(e: PointerEvent): void {
    const press = this.#press
    if (press === undefined) return
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > LONG_PRESS_SLOP_PX) this.#cancelPress()
  }

  #cancelPress(): void {
    if (this.#press !== undefined) clearTimeout(this.#press.timer)
    this.#press = undefined
  }

  #onKeyDown(e: KeyboardEvent): void {
    const option = this.#optionOf(e.target)
    if (option === undefined || e.target !== option) return
    const live = this.#live()
    const index = live.indexOf(option)
    const id = option.dataset.id!
    const move = (to: number): HTMLElement | undefined => {
      const next = live[Math.max(0, Math.min(live.length - 1, to))]
      if (next === undefined) return undefined
      this.#active = next.dataset.id
      this.#roveTabIndex()
      next.focus()
      return next
    }
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowLeft': {
        e.preventDefault()
        const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight'
        const next = move(index + (forward ? 1 : -1))
        if (e.shiftKey && next !== undefined) this.#extendTo(next.dataset.id!, this.#anchor ?? id)
        return
      }
      case 'Home':
        e.preventDefault()
        move(0)
        return
      case 'End':
        e.preventDefault()
        move(live.length - 1)
        return
      case ' ':
        e.preventDefault()
        this.#toggle(id)
        return
      case 'Escape':
        if (this.#effectiveSelection().length === 0) return
        e.preventDefault()
        this.#request([], 'clear')
        return
      case 'a':
      case 'A':
        if (!(e.ctrlKey || e.metaKey)) return
        e.preventDefault()
        this.#request(
          live.map((el) => el.dataset.id!),
          'all',
        )
        return
    }
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  #labelListbox(): void {
    const label = this.getAttribute('label')
    if (label !== null && label !== '') this.#listbox.setAttribute('aria-label', label)
    else this.#listbox.removeAttribute('aria-label')
  }

  #roveTabIndex(): void {
    const live = this.#live()
    if (this.#active === undefined || !live.some((el) => el.dataset.id === this.#active)) this.#active = live[0]?.dataset.id
    for (const el of this.#options()) {
      const tab = el.dataset.id === this.#active && !el.hasAttribute('data-convey-ghosted') ? '0' : '-1'
      if (el.getAttribute('tabindex') !== tab) el.setAttribute('tabindex', tab)
    }
  }

  #render(animate: boolean): void {
    this.#rendering = true
    try {
      const selection = this.#effectiveSelection()
      const key = selection.join(' ')
      if (key !== this.#item.join(' ')) this.#item = Object.freeze(selection)
      const chosen = new Set(selection)
      for (const el of this.#options()) {
        if (el.getAttribute('role') !== 'option') el.setAttribute('role', 'option')
        const sel = String(chosen.has(el.dataset.id!))
        if (el.getAttribute('aria-selected') !== sel) el.setAttribute('aria-selected', sel)
      }
      this.#roveTabIndex()
      this.#lean(animate)
      this.#placeActs(selection.length > 0, animate)
      this.#announceCount(selection.length)
    } finally {
      // Our own attribute writes are not mutations to answer.
      this.#mutations?.takeRecords()
      this.#rendering = false
    }
  }

  /** Each live item's layout box relative to the host, unaffected by its own transform. */
  #box(el: HTMLElement): ConveyShoalBox {
    return { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }
  }

  #lean(animate: boolean): void {
    const selected = new Set(this.#effectiveSelection())
    const live = this.#live()
    const members = live.filter((el) => selected.has(el.dataset.id!))
    const leans = shoalLean(members.map((el) => this.#box(el)))
    const leanOf = new Map(members.map((el, i) => [el, leans[i]!]))
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    for (const el of this.#options()) {
      const lean = leanOf.get(el)
      const transform =
        lean === undefined || (lean.dx === 0 && lean.dy === 0 && lean.tilt === 0)
          ? ''
          : `translate(${round(lean.dx)}px, ${round(lean.dy)}px) rotate(${round(lean.tilt)}deg)`
      if (el.style.transform === transform) continue
      animateChange(el, ['transform'], () => (el.style.transform = transform), { duration: durationMs, easing, animate })
    }
  }

  #massBounds(): ConveyShoalBox | undefined {
    const selected = new Set(this.#effectiveSelection())
    const boxes = this.#live()
      .filter((el) => selected.has(el.dataset.id!))
      .map((el) => this.#box(el))
    if (boxes.length === 0) return undefined
    const x = Math.min(...boxes.map((b) => b.x))
    const y = Math.min(...boxes.map((b) => b.y))
    const right = Math.max(...boxes.map((b) => b.x + b.width))
    const bottom = Math.max(...boxes.map((b) => b.y + b.height))
    return { x, y, width: right - x, height: bottom - y }
  }

  #placeActs(show: boolean, animate: boolean): void {
    const bounds = this.#massBounds()
    if (show && bounds !== undefined) {
      const left = `${bounds.x}px`
      const top = `${bounds.y + bounds.height + ACTS_GAP_PX}px`
      if (!this.#actsShown) {
        this.#actsShown = true
        this.#actsAnim?.cancel()
        this.#acts.style.left = left
        this.#acts.style.top = top
        this.#acts.style.display = 'block'
        if (animate) {
          const { durationMs, easing } = toCss(grammarOf(this).get('reveal'))
          this.#actsAnim = safeAnimate(
            this.#acts,
            [
              { transform: 'scale(0.85)', opacity: '0' },
              { transform: 'scale(1)', opacity: '1' },
            ],
            { duration: durationMs, easing },
          )
        }
      } else {
        const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
        animateChange(
          this.#acts,
          ['left', 'top'],
          () => {
            this.#acts.style.left = left
            this.#acts.style.top = top
          },
          { duration: durationMs, easing, animate },
        )
      }
      return
    }
    if (!this.#actsShown) return
    this.#actsShown = false
    this.#actsAnim?.cancel()
    const hide = () => {
      if (!this.#actsShown) this.#acts.style.display = 'none'
    }
    if (!animate) {
      hide()
      return
    }
    const { durationMs, easing } = toCss(grammarOf(this).get('dismiss'))
    const anim = safeAnimate(
      this.#acts,
      [
        { transform: 'scale(1)', opacity: '1' },
        { transform: 'scale(0.85)', opacity: '0' },
      ],
      { duration: durationMs, easing },
    )
    this.#actsAnim = anim
    if (anim === undefined) hide()
    else anim.finished.then(hide, hide)
  }

  #announceCount(count: number): void {
    if (this.#announcedCount === undefined) {
      this.#announcedCount = count
      return
    }
    if (count === this.#announcedCount) return
    this.#announcedCount = count
    this.#status.textContent = count === 0 ? 'None selected' : `${count} selected`
  }

  // ── The Ghost ─────────────────────────────────────────────────────────────

  #windowMs(): number {
    const raw = this.getAttribute('window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? n : defaultReversalWindows.collection
  }

  #clearGhostTimer(): void {
    if (this.#ghostTimer !== undefined) clearTimeout(this.#ghostTimer)
    this.#ghostTimer = undefined
  }

  #startGhostTimer(): void {
    this.#clearGhostTimer()
    if (!this.isConnected) return
    this.#ghostTimer = setTimeout(() => this.#state.commit(), this.#windowMs())
  }

  #onBatch(): void {
    const pending = this.#state.pending
    const shown = this.#ghosted
    if (pending === shown) return
    if (shown !== null) this.#endGhost(shown, this.#state.lastEnded ?? 'commit')
    if (pending !== null) this.#showGhost(pending)
  }

  #showGhost(batch: readonly string[]): void {
    const ids = new Set(batch)
    const options = this.#options()
    const members = options.filter((el) => ids.has(el.dataset.id!))
    if (members.length === 0) return
    const focusInBatch = members.some((el) => el.contains(this.ownerDocument.activeElement))
    const focusInActs = this.#actsSlotHasFocus()
    const first = options.indexOf(members[0]!)
    this.#ghosted = batch
    this.#rendering = true
    try {
      options.forEach((el, i) => {
        if (ids.has(el.dataset.id!)) {
          el.setAttribute('data-convey-ghosted', '')
          el.style.order = '2'
        } else el.style.order = i < first ? '' : '2'
      })
    } finally {
      this.#mutations?.takeRecords()
      this.#rendering = false
    }
    const count = members.length
    const thickness = ghostThickness(count)
    // One hairline per item, as many as the thickness has room for: the count, drawn.
    this.#strata.style.height = `${thickness - ghostThickness(1) + STRATUM_PX}px`
    this.#ghostLabel.textContent = `Undo · ${count}`
    this.#ghost.setAttribute('aria-label', `Restore ${count} ${count === 1 ? 'item' : 'items'}`)
    this.#ghost.dataset.count = String(count)
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    animateChange(
      this.#ghost,
      ['height'],
      () => {
        this.#ghost.style.display = 'flex'
        this.#ghost.style.height = `${thickness}px`
      },
      { duration: durationMs, easing, animate: false },
    )
    this.#status.textContent = `${count} removed. Undo available.`
    // The destroyed items leave the selection; the caller writes that back.
    const remaining = this.#effectiveSelection()
    // One announcement for the gesture: the removal, not also the selection count it changed.
    this.#announcedCount = remaining.length
    this.#request(remaining, 'destroy')
    this.#render(true)
    if (!this.#ghostHeld) this.#startGhostTimer()
    if (this.#keyboardLast && (focusInBatch || focusInActs)) this.#ghost.focus()
  }

  #endGhost(batch: readonly string[], how: 'commit' | 'restore'): void {
    const ghostHadFocus = this.#shadow.activeElement === this.#ghost
    this.#clearGhostTimer()
    this.#ghosted = null
    this.#ghost.style.display = 'none'
    this.#ghost.style.height = ''
    const ids = new Set(batch)
    this.#rendering = true
    try {
      for (const el of this.#options()) {
        el.style.order = ''
        if (how === 'restore' && ids.has(el.dataset.id!)) el.removeAttribute('data-convey-ghosted')
      }
    } finally {
      this.#mutations?.takeRecords()
      this.#rendering = false
    }
    if (how === 'restore') {
      const count = batch.length
      this.#status.textContent = `${count} restored`
      const reselected = [...new Set([...this.#effectiveSelection(), ...batch])]
      this.#announcedCount = reselected.length
      this.#request(reselected, 'restore')
      this.#render(true)
      if (ghostHadFocus) {
        const first = this.#options().find((el) => ids.has(el.dataset.id!))
        if (first !== undefined) {
          this.#active = first.dataset.id
          this.#roveTabIndex()
          first.focus()
        }
      }
      return
    }
    this.#status.textContent = ''
    // Committed: the items stay hidden until the caller removes them.
    const detail: ConveyShoalCommitDetail = { ids: batch }
    this.dispatchEvent(new CustomEvent('convey-commit', { detail }))
    this.#render(false)
  }

  #actsSlotHasFocus(): boolean {
    const active = this.ownerDocument.activeElement
    if (active === null) return false
    return [...this.children].some((el) => el.slot === 'acts' && (el === active || el.contains(active)))
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-shoal')) {
  customElements.define('convey-shoal', ConveyShoalElement)
}

