import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { animateChange, toCss } from './tokens/motion.js'
import { ConveyShape, applyShape } from './tokens/shape.js'
import { grammarOf } from './system.js'

/**
 * The framework's replacement for confirmation dialogs, undo snackbars, and trash/archive
 * round-trips — the web port of convey's `ConveyReversal`.
 *
 * A destroyed subject does not vanish behind a modal, and its undo does not live in a bar at
 * the bottom of the screen that steals the space and then leaves. It collapses in place into
 * a compact, reversible residue — occupying the space it held, in the position it held, for a
 * window. Clicking the residue restores the subject. Letting the window elapse lets it go.
 *
 * The reversal is located in the world, which is where a person's hand already is — not in a
 * modal before the fact, and not in an orphaned report after it.
 *
 * Historically not named `ConveyGhost` because the old four-level `ConveyWeight` had a
 * `'ghost'` tier claiming the word for something unrelated (a present-but-inert element).
 * The canonical five-level Act-emphasis outline has no `'ghost'` tier at all, so that
 * collision is gone: "Ghost" now means only this — the reversible residue of a destroyed
 * subject. The name stays `ConveyReversal` regardless, since it says what it does.
 *
 * ```ts
 * const state = new ConveyReversalState(messages)
 * ```
 * ```html
 * <convey-reversal>
 *   <div slot="content">...message row...</div>
 * </convey-reversal>
 * <script>
 *   const el = document.querySelector('convey-reversal')
 *   el.state = state
 *   el.item = messages[0]
 * </script>
 * ```
 */

type Listener = () => void

/**
 * Tracks a list of items and which one (if any) is mid-destruction. Reactive via a plain
 * `change` callback list rather than a framework-specific store — call `onChange()` to
 * subscribe (returns an unsubscribe function), the way any framework adapter's own effect
 * hook would want to.
 *
 * Item identity is reference equality (`===`), the JS analog of Kotlin's structural
 * `List - item`: pass the same object reference you used to add the item when calling
 * `destroy()`.
 */
export class ConveyReversalState<T> {
  #items: readonly T[]
  #pending: T | null = null
  #listeners = new Set<Listener>()

  constructor(initial: readonly T[] = []) {
    this.#items = initial
  }

  get items(): readonly T[] {
    return this.#items
  }

  get pending(): T | null {
    return this.#pending
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /**
   * Marks `item` for destruction: it starts showing its residue instead of its ordinary
   * content. Only one reversal window is open at a time — a prior pending item commits
   * immediately first.
   */
  destroy(item: T): void {
    this.commit()
    this.#pending = item
    this.#notify()
  }

  /** Cancels the pending destruction. `pending` returns to `null`. */
  restore(): void {
    if (this.#pending === null) return
    this.#pending = null
    this.#notify()
  }

  /**
   * Commits the pending destruction immediately, removing it from `items`. Called
   * automatically when a `<convey-reversal>`'s window elapses; safe to call when nothing is
   * pending.
   */
  commit(): void {
    if (this.#pending === null) return
    this.#items = this.#items.filter((i) => i !== this.#pending)
    this.#pending = null
    this.#notify()
  }

  #notify(): void {
    for (const listener of this.#listeners) listener()
  }
}

/**
 * Wraps a single item's display. When `item` is `state.pending`, this collapses to the
 * `residue` slot (a compact "undo" residue — defaults to a plain "Undo" label when nothing is
 * slotted) for `window-ms`; letting that window elapse without a click commits the destruction
 * via `state.commit()`. Activating the residue restores the item via `state.restore()`.
 *
 * The residue is a real control: a focusable `role="button"` that Enter and Space activate,
 * announced through a polite live region when it appears ("<label> removed"), so undo is as
 * reachable from the keyboard and a screen reader as from a pointer. The window is a timer the
 * person did not choose, so it does not elapse while the residue holds focus; it restarts when
 * focus leaves.
 *
 * Attributes:
 * - `window-ms` — how long the residue stays reversible (default `4000`). The framework's
 *   guidance is that this should scale with the weight of what was destroyed — a single
 *   message is quick to reconsider, a whole conversation deserves longer — so set this per
 *   instance rather than relying on one fixed value everywhere.
 * - `residue-height` — the collapsed height while showing the residue (default `40px`).
 * - `label` — what was removed (default `Item`): the announcement says "<label> removed", and
 *   the default residue reads "Undo <label>". A slotted residue is named by its own content.
 *
 * Properties (not attributes — both carry live values an attribute string can't express):
 * `item` (the value this instance represents) and `state` (its `ConveyReversalState`). The
 * subscription follows the element's connection: moving it in the DOM keeps it in sync.
 *
 * Slots: `content` (ordinary display), `residue` (optional custom residue content).
 */
export class ConveyReversalElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['window-ms', 'residue-height', 'label']
  }

  #shadow!: ShadowRoot
  #box!: HTMLElement
  #residue!: HTMLElement
  #contentSlot!: HTMLSlotElement
  #status!: HTMLElement
  #what!: HTMLElement
  #item: unknown = undefined
  #state: ConveyReversalState<unknown> | undefined
  #unsubscribe: (() => void) | undefined
  #timer: ReturnType<typeof setTimeout> | undefined
  #isResidue = false
  #held = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; overflow: hidden; position: relative; }
        .box { box-sizing: border-box; }
        .residue { cursor: pointer; display: none; height: 100%; }
        .residue:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
        .what { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="box" part="box">
        <slot name="content"></slot>
        <div class="residue" part="residue" role="button" tabindex="0">
          <slot name="residue"><span class="residue-default">Undo<span class="what"></span></span></slot>
        </div>
      </div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#box = this.#shadow.querySelector('.box')!
    this.#residue = this.#shadow.querySelector('.residue')!
    this.#contentSlot = this.#shadow.querySelector('slot[name="content"]')!
    this.#status = this.#shadow.querySelector('.status')!
    this.#what = this.#shadow.querySelector('.what')!

    this.#residue.addEventListener('click', () => this.#state?.restore())
    this.#residue.addEventListener('keydown', (e) => {
      if (e.target !== this.#residue) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#state?.restore()
      }
    })
    this.#residue.addEventListener('focusin', () => {
      this.#held = true
      this.#clearTimer()
    })
    this.#residue.addEventListener('focusout', () => {
      this.#held = false
      if (this.#isResidue) this.#startTimer()
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['item', 'state'])
    applyShape(this.#box, ConveyShape.None)
    this.#subscribe()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#clearTimer()
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'window-ms' && this.#isResidue && !this.#held) this.#startTimer()
    else if (name === 'label') this.#labelResidue()
  }

  get item(): unknown {
    return this.#item
  }

  set item(value: unknown) {
    this.#item = value
    if (this.isConnected) this.#render(false)
  }

  get state(): ConveyReversalState<unknown> | undefined {
    return this.#state
  }

  set state(value: ConveyReversalState<unknown> | undefined) {
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#render(false)
    }
  }

  #subscribe(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = this.#state?.onChange(() => this.#render(true))
  }

  #windowMs(): number {
    const raw = this.getAttribute('window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : 4000
  }

  #clearTimer(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = undefined
  }

  #startTimer(): void {
    this.#clearTimer()
    this.#timer = setTimeout(() => this.#state?.commit(), this.#windowMs())
  }

  #labelResidue(): void {
    this.#what.textContent = ` ${this.getAttribute('label') ?? 'Item'}`
  }

  #render(reactToStateChange: boolean): void {
    const isPending = this.#state !== undefined && this.#state.pending === this.#item
    const wasResidue = this.#isResidue
    this.#isResidue = isPending
    const residueHeight = this.getAttribute('residue-height') ?? '40px'
    this.#clearTimer()

    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    animateChange(
      this.#box,
      ['height'],
      () => {
        applyShape(this.#box, isPending ? ConveyShape.Small : ConveyShape.None)
        this.#box.style.height = isPending ? residueHeight : ''
        this.#contentSlot.style.display = isPending ? 'none' : ''
        this.#residue.style.display = isPending ? 'block' : 'none'
      },
      { duration: durationMs, easing, animate: reactToStateChange && wasResidue !== isPending },
    )

    if (isPending) {
      this.#labelResidue()
      if (!wasResidue) this.#status.textContent = `${this.getAttribute('label') ?? 'Item'} removed. Undo available.`
      if (!this.#held) this.#startTimer()
    } else {
      this.#status.textContent = ''
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-reversal')) {
  customElements.define('convey-reversal', ConveyReversalElement)
}
