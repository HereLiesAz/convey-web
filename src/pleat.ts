import { ConveyElementBase } from './base.js'
import { lookupProvided, grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { upgradeProperty } from './upgrade.js'

/**
 * `ConveyPleat` — continuous in-place depth expansion for Master-Detail UIs; the web port of
 * convey's `ConveyPleat`.
 *
 * It replaces push/pop detail screens and rigid two-pane splits: any item in a collection unfolds in
 * place to the exact depth needed (`folded`, `peek`, `full`) while the rows around it stay visible
 * above and below it (`continuity.antecedent`).
 *
 * ```html
 * <convey-pleat item-id="msg-1">
 *   <strong slot="header">Quarterly report</strong>
 *   <p slot="peek">Revenue is up 12%.</p>
 *   <article slot="full">The whole report.</article>
 * </convey-pleat>
 * ```
 *
 * Pressing the header (or the item's own surface, away from any control inside it) cycles the
 * depth `folded -> peek -> full -> folded` (`conveyPleatNextDepth`). The host reflects the depth as
 * its `depth` attribute (and `data-depth` for the header's styling hook), so what Kotlin's `header(depth)`
 * lambda receives is `:host([depth="full"])` here. Setting the `depth` attribute (or `depth` property)
 * sets that item's depth through the state, so it follows the same one-Full rule.
 *
 * **Shared state.** Items in one collection share a `ConveyPleatState`, which is what makes
 * `singleFull` (opening one item to Full demotes the Full one to Peek) work across rows. Provide one
 * on an ancestor with `providePleatState(root, state)`; an item with none provided keeps a state of
 * its own (`single-full="false"` turns that off).
 *
 * Reduced motion: under `rest` nothing animates; peek and full appear and go at once, as Kotlin shows
 * them with no `AnimatedVisibility` there. Otherwise a region grows from and shrinks to nothing in
 * height, timed by the grammar (`reveal` in, `dismiss` out; Kotlin's `expandVertically` default is its own spring).
 *
 * **Parity.** Kotlin's whole column is one `Role.Button` with `mergeDescendants`; here the header is
 * the button (`aria-expanded`, plus `aria-description` carrying Kotlin's `stateDescription`:
 * `folded`/`peek`/`full`) and the peek and full regions are siblings of it, because a web `button`'s
 * descendants are presentational and a pleat's whole point is the live item inside it. A press on the
 * item's surface still cycles it, except one that begins on a control inside it (Kotlin's nested
 * clickables consume their own presses). The border follows the system's surface corner family
 * (`<convey-system shape>`); Kotlin's fixed `12.dp` is the fallback, so the default look is unchanged.
 *
 * Jobs (`employment.jobs`): Report, Navigate, Group, Invite, Identify — all declared here, since this
 * port derives none (see `employment.ts`).
 *
 * Attributes: `item-id` (the key in the state; falls back to `data-id`, then a generated one),
 * `depth`, `single-full`. Properties: `itemId`, `depth`, `state`. Methods: `cycle()`.
 * Event: `convey-pleat-change` with `{ id, depth }` whenever this item's depth changes.
 */

/** Everything a pleat item does (`employment.jobs`). */
export const ConveyPleatJobs: readonly ConveyJob[] = Object.freeze(['report', 'navigate', 'group', 'invite', 'identify'])

/** Three progressive in-place depths for a pleated collection item. */
export type ConveyPleatDepth = 'folded' | 'peek' | 'full'

const DEPTHS: readonly ConveyPleatDepth[] = ['folded', 'peek', 'full']

/** True when `value` is one of the three depths. */
export function isConveyPleatDepth(value: unknown): value is ConveyPleatDepth {
  return typeof value === 'string' && (DEPTHS as readonly string[]).includes(value)
}

/** Cycles `depth` forward: `folded -> peek -> full -> folded`. */
export function conveyPleatNextDepth(depth: ConveyPleatDepth): ConveyPleatDepth {
  switch (depth) {
    case 'folded':
      return 'peek'
    case 'peek':
      return 'full'
    case 'full':
      return 'folded'
  }
}

/** State holder tracking the pleat depth of items in a collection (`ConveyPleatState`). */
export class ConveyPleatState {
  readonly #depths = new Map<string, ConveyPleatDepth>()
  readonly #listeners = new Set<() => void>()

  /** When true (the default), setting an item to `full` demotes any other `full` item to `peek`. */
  readonly singleFull: boolean

  constructor(singleFull = true) {
    this.singleFull = singleFull
  }

  /** The depth of `id`; an item never set is `folded`. */
  depthOf(id: string): ConveyPleatDepth {
    return this.#depths.get(id) ?? 'folded'
  }

  /** Advances `id` to its next depth (`folded -> peek -> full -> folded`) and returns it. */
  cycle(id: string): ConveyPleatDepth {
    const next = conveyPleatNextDepth(this.depthOf(id))
    this.setDepth(id, next)
    return next
  }

  /** Explicitly sets `id`'s depth. When `singleFull` is true, demotes any other `full` item to `peek`. */
  setDepth(id: string, depth: ConveyPleatDepth): void {
    if (!isConveyPleatDepth(depth)) throw new TypeError(`A pleat depth is folded, peek or full, not ${JSON.stringify(depth)}`)
    let changed = false
    if (depth === 'full' && this.singleFull) {
      for (const [key, value] of [...this.#depths]) {
        if (key !== id && value === 'full') {
          this.#depths.set(key, 'peek')
          changed = true
        }
      }
    }
    if (depth === 'folded') {
      changed = this.#depths.delete(id) || changed
    } else if (this.#depths.get(id) !== depth) {
      this.#depths.set(id, depth)
      changed = true
    }
    if (changed) this.#emit()
  }

  /** Folds every item. */
  foldAll(): void {
    if (this.#depths.size === 0) return
    this.#depths.clear()
    this.#emit()
  }

  /** Calls `listener` after any depth changes. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #emit(): void {
    for (const listener of [...this.#listeners]) listener()
  }
}

const providedState = new WeakMap<Element, ConveyPleatState>()

/** Provides `state` to every `<convey-pleat>` under `root`. */
export function providePleatState(root: Element, state: ConveyPleatState): void {
  providedState.set(root, state)
}

/** The nearest `ConveyPleatState` an ancestor of `el` provided. */
export function nearestPleatState(el: Element): ConveyPleatState | undefined {
  return lookupProvided(providedState, el)
}

/** `detail` of `convey-pleat-change`. */
export interface ConveyPleatChangeDetail {
  readonly id: string
  readonly depth: ConveyPleatDepth
}

/** Controls a press on which must not cycle the pleat: they own their own press. */
const CONTROL_SELECTOR =
  'a[href], button, input, select, textarea, summary, label, [contenteditable=""], [contenteditable="true"], ' +
  '[role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="tab"], [tabindex]:not([tabindex="-1"])'

let generated = 0

export class ConveyPleatElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['depth', 'item-id', 'data-id', 'single-full']
  }

  #shadow: ShadowRoot
  #pleat: HTMLElement
  #header: HTMLElement
  #regions: Record<'peek' | 'full', HTMLElement>
  #animations = new Map<HTMLElement, Animation>()
  #ownState: ConveyPleatState | undefined
  #stateProp: ConveyPleatState | undefined
  #unsubscribe: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #generatedId = ''
  #shown: ConveyPleatDepth | undefined
  #started = false
  #reflecting = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .pleat {
          box-sizing: border-box;
          overflow: hidden;
          padding: 0.75rem;
          border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
          ${followShape('surface', '0.75rem')}
          cursor: pointer;
        }
        :host([depth="full"]) .pleat { border-color: ${ConveyColorVar.Primary}; }
        .header { cursor: pointer; border-radius: 0.25rem; }
        .header:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .region { overflow: hidden; }
        .region[hidden] { display: none; }
      </style>
      <div class="pleat" part="pleat">
        <div class="header" part="header" role="button" tabindex="0"><slot name="header"></slot></div>
        <div class="region peek" part="peek" hidden><slot name="peek"></slot></div>
        <div class="region full" part="full" hidden><slot name="full"></slot></div>
      </div>
    `
    this.#pleat = this.#shadow.querySelector('.pleat')!
    this.#header = this.#shadow.querySelector('.header')!
    this.#regions = {
      peek: this.#shadow.querySelector('.peek')!,
      full: this.#shadow.querySelector('.full')!,
    }
    this.#header.addEventListener('keydown', (e) => {
      if (e.target !== this.#header) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.cycle()
      }
    })
    this.#pleat.addEventListener('click', (e) => {
      // A press that begins on a control inside the item belongs to that control.
      for (const node of e.composedPath()) {
        if (node === this.#pleat) break
        if (node instanceof Element && node !== this.#header && node.matches(CONTROL_SELECTOR)) return
      }
      this.cycle()
    })
  }

  connectedCallback(): void {
    this.#started = true
    upgradeProperty(this, 'state')
    upgradeProperty(this, 'itemId')
    // A `depth` written in the markup is the item's starting depth.
    const wanted = this.getAttribute('depth')
    if (isConveyPleatDepth(wanted) && wanted !== this.state.depthOf(this.itemId)) this.state.setDepth(this.itemId, wanted)
    this.#cancelPending = whenContextReady(this, () => {
      this.#bindState()
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyPleatJobs))
      this.#render(false)
    })
    this.#bindState()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    for (const anim of this.#animations.values()) anim.cancel()
    this.#animations.clear()
    this.#started = false
  }

  attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    // Before connectedCallback has run the attribute is the starting depth, not a request; and what
    // this element writes back to reflect the depth is not one either.
    if (!this.#started || this.#reflecting) return
    if (name === 'depth') {
      // The attribute is also what this element reflects: only a different one is a request.
      const wanted = value as ConveyPleatDepth | null
      if (isConveyPleatDepth(wanted) && wanted !== this.state.depthOf(this.itemId)) this.state.setDepth(this.itemId, wanted)
      else if (!isConveyPleatDepth(wanted)) this.#render(false)
      return
    }
    if (name === 'single-full') {
      this.#ownState = undefined
      this.#bindState()
    }
    this.#render(false)
  }

  /** The key of this item in the state: `item-id`, else `data-id`, else a generated one. */
  get itemId(): string {
    const given = this.getAttribute('item-id') ?? this.getAttribute('data-id')
    if (given !== null && given.trim() !== '') return given
    return (this.#generatedId ||= `convey-pleat-${++generated}`)
  }

  set itemId(id: string) {
    this.setAttribute('item-id', id)
  }

  /** The state this item reads: the property, else the one an ancestor provided, else its own. */
  get state(): ConveyPleatState {
    return this.#stateProp ?? nearestPleatState(this) ?? (this.#ownState ??= new ConveyPleatState(this.getAttribute('single-full') !== 'false'))
  }

  set state(state: ConveyPleatState | undefined) {
    this.#stateProp = state
    if (this.isConnected) {
      this.#bindState()
      this.#render(false)
    }
  }

  /** This item's depth. Setting it goes through the state. */
  get depth(): ConveyPleatDepth {
    return this.state.depthOf(this.itemId)
  }

  set depth(depth: ConveyPleatDepth) {
    this.state.setDepth(this.itemId, depth)
  }

  /** Advances this item to its next depth and returns it. */
  cycle(): ConveyPleatDepth {
    return this.state.cycle(this.itemId)
  }

  #bindState(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = this.state.subscribe(() => this.#render(true))
  }

  #render(animate: boolean): void {
    const depth = this.depth
    const previous = this.#shown
    this.#shown = depth
    if (this.getAttribute('depth') !== depth) {
      this.#reflecting = true
      try {
        this.setAttribute('depth', depth)
      } finally {
        this.#reflecting = false
      }
    }
    this.dataset.depth = depth
    this.#header.setAttribute('aria-expanded', String(depth !== 'folded'))
    this.#header.setAttribute('aria-description', depth)
    this.#setRegion(this.#regions.peek, depth === 'peek', animate && previous !== undefined)
    this.#setRegion(this.#regions.full, depth === 'full', animate && previous !== undefined)
    if (previous !== undefined && previous !== depth) {
      this.dispatchEvent(
        new CustomEvent<ConveyPleatChangeDetail>('convey-pleat-change', { detail: { id: this.itemId, depth } }),
      )
    }
  }

  /** Shows or hides one region, growing or shrinking it in height when motion is allowed. */
  #setRegion(region: HTMLElement, visible: boolean, animate: boolean): void {
    this.#animations.get(region)?.cancel()
    this.#animations.delete(region)
    if (visible === !region.hidden) return
    const grammar = grammarOf(this)
    if (visible) {
      region.hidden = false
      if (!animate) return
      const { durationMs, easing } = toCss(grammar.get('reveal'))
      const full = region.getBoundingClientRect().height
      const anim = safeAnimate(region, [{ height: '0px' }, { height: `${full}px` }], { duration: durationMs, easing })
      if (anim) this.#animations.set(region, anim)
    } else {
      if (!animate) {
        region.hidden = true
        return
      }
      const from = region.getBoundingClientRect().height
      const { durationMs, easing } = toCss(grammar.get('dismiss'))
      const anim = safeAnimate(region, [{ height: `${from}px` }, { height: '0px' }], { duration: durationMs, easing })
      if (!anim) {
        region.hidden = true
        return
      }
      this.#animations.set(region, anim)
      // Hidden only once it has shrunk, and only if it was not opened again meanwhile.
      const done = () => {
        if (this.#animations.get(region) === anim) {
          this.#animations.delete(region)
          region.hidden = true
        }
      }
      void anim.finished.then(done, () => undefined)
      region.hidden = false
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-pleat')) {
  customElements.define('convey-pleat', ConveyPleatElement)
}
