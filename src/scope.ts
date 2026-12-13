import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { composedClosest } from './context.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { safeAnimate } from './tokens/motion.js'
import type { ConveyJob } from './employment.js'
import { alpha, employ, meaningTiming, VISUALLY_HIDDEN_CSS } from './invention-support.js'

/**
 * `ConveyScope` — focus tunneling on the active block for authoring and composition UIs; the web
 * port of convey's `ConveyScope` (`ConveyScopeState`, `ConveyScopeBlock`).
 *
 * Replaces separate "Zen mode" screens: while one block is being authored, every other block
 * compresses into a single-line structural landmark above and below, so the outline stays visible
 * while the full measure belongs to the block under your fingers.
 *
 * ```html
 * <convey-scope>
 *   <convey-scope-block block-id="b1" landmark="1. Introduction"><p>…</p></convey-scope-block>
 *   <convey-scope-block block-id="b2" landmark="2. Method"><textarea></textarea></convey-scope-block>
 * </convey-scope>
 * ```
 *
 * `<convey-scope>` only provides a shared `ConveyScopeState` (property `state`, a state is made
 * for it); a `<convey-scope-block>` with no scope around it uses a state of its own, or the one
 * you set on it. `<convey-scope>` has no box of its own (`display: contents`).
 *
 * Attributes of the block: `block-id` (default its `id`), `landmark` (the one line it compresses
 * to). Properties: `state`, `scopeState` (`'focused' | 'landmark' | 'open'`).
 * Event: `convey-scope-change` from the block that changed the state (`detail: { focusedBlockId }`).
 *
 * Interaction: pressing a block focuses it, pressing the focused block clears the scope (convey's
 * `clickable`). Two web additions: pressing a control inside a block (a field, a button, a link)
 * focuses the block and never clears it, and focus moving into a block focuses it, since typing
 * into a field is what authoring is; Escape clears while the focused block holds focus.
 *
 * Accessibility: convey merges a block into one button saying "focused", "landmark" or "open". A
 * `role="button"` cannot hold a field, so here the block is a button only while compressed (its
 * content is then hidden, as in Kotlin, and the button's name is the landmark); while open or
 * focused it is a `role="group"` named by the landmark with `aria-current="true"` on the focused
 * one, and a polite live region says "focused", "landmark" or "open" when the state changes.
 *
 * Jobs (`employment.jobs`): Report, Separate (declared), Locate, Invite (derived in Kotlin).
 */

/** Everything a scope tunnel does (`employment.jobs`). */
export const ConveyScopeJobs: readonly ConveyJob[] = Object.freeze(['report', 'locate', 'separate', 'invite'])

type Listener = () => void

/** State holder tracking which block currently holds authoring focus. */
export class ConveyScopeState {
  #focused: string | null
  #listeners = new Set<Listener>()

  constructor(initialFocusedId: string | null = null) {
    this.#focused = initialFocusedId
  }

  get focusedBlockId(): string | null {
    return this.#focused
  }

  focus(id: string): void {
    if (this.#focused === id) return
    this.#focused = id
    this.#notify()
  }

  clear(): void {
    if (this.#focused === null) return
    this.#focused = null
    this.#notify()
  }

  /** True for every block except the focused one, while any block is focused. */
  isCompressed(id: string): boolean {
    return this.#focused !== null && this.#focused !== id
  }

  isFocused(id: string): boolean {
    return this.#focused === id
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

/** What a block is, relative to the scope: convey's `stateDescription`. */
export type ConveyScopeBlockState = 'focused' | 'landmark' | 'open'

export function scopeBlockState(state: ConveyScopeState, id: string): ConveyScopeBlockState {
  if (state.isFocused(id)) return 'focused'
  if (state.isCompressed(id)) return 'landmark'
  return 'open'
}

/** Provides a shared `ConveyScopeState` to the `<convey-scope-block>`s inside it. */
export class ConveyScopeElement extends ConveyElementBase {
  #state = new ConveyScopeState()

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
  }

  get state(): ConveyScopeState {
    return this.#state
  }

  set state(value: ConveyScopeState) {
    if (!(value instanceof ConveyScopeState)) throw new TypeError('<convey-scope>.state must be a ConveyScopeState.')
    this.#state = value
    // Blocks read the provider when they connect; tell the ones already there.
    for (const block of this.querySelectorAll('convey-scope-block')) (block as ConveyScopeBlockElement).refreshState()
  }
}

const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]'

export class ConveyScopeBlockElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['block-id', 'landmark']
  }

  #shadow: ShadowRoot
  #frame: HTMLElement
  #content: HTMLElement
  #landmark: HTMLElement
  #status: HTMLElement
  #own: ConveyScopeState | undefined
  #state: ConveyScopeState | undefined
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #shown: ConveyScopeBlockState | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .frame { box-sizing: border-box; padding: 0.75rem; cursor: pointer; border: 1px solid ${alpha('currentColor', 18)};
          ${followShape('surface', '0.625rem')} }
        .frame[data-state="landmark"] { padding-block: 0.375rem; min-height: 2.75rem; display: flex; align-items: center; }
        .frame[data-state="focused"] { border-color: ${ConveyColorVar.Primary}; }
        .frame:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        .landmark { font-size: 0.75rem; color: ${alpha('currentColor', 65)}; }
        .status { ${VISUALLY_HIDDEN_CSS} }
      </style>
      <div class="frame" part="frame">
        <div class="content" part="content"><slot></slot></div>
        <div class="landmark" part="landmark" hidden></div>
      </div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#frame = this.#shadow.querySelector('.frame')!
    this.#content = this.#shadow.querySelector('.content')!
    this.#landmark = this.#shadow.querySelector('.landmark')!
    this.#status = this.#shadow.querySelector('.status')!

    this.#frame.addEventListener('click', (e) => {
      const state = this.#current()
      const id = this.blockId
      const path = e.composedPath()
      const inside = path.slice(0, path.indexOf(this.#frame)).some((n) => n instanceof Element && n.matches(INTERACTIVE))
      if (state.isFocused(id) && !inside) state.clear()
      else state.focus(id)
      this.#changed()
    })
    this.#frame.addEventListener('keydown', (e) => {
      const state = this.#current()
      const id = this.blockId
      if (e.target === this.#frame && state.isCompressed(id) && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        state.focus(id)
        this.#changed()
      } else if (e.key === 'Escape' && state.isFocused(id)) {
        state.clear()
        this.#changed()
      }
    })
    this.addEventListener('focusin', (e) => {
      // On the host `target` is retargeted to the host itself; the origin is first on the path.
      if (e.composedPath()[0] === this.#frame) return
      const state = this.#current()
      if (!state.isFocused(this.blockId)) {
        state.focus(this.blockId)
        this.#changed()
      }
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
    this.#undoJobs = employ(this, ConveyScopeJobs)
    this.refreshState()
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    this.#state = undefined
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render(false)
  }

  get blockId(): string {
    return this.getAttribute('block-id') ?? this.id
  }

  set blockId(value: string) {
    this.setAttribute('block-id', value)
  }

  get landmark(): string {
    return this.getAttribute('landmark') ?? ''
  }

  set landmark(value: string) {
    this.setAttribute('landmark', value)
  }

  /** The state in use: the one set on this block, else the nearest `<convey-scope>`'s, else its own. */
  get state(): ConveyScopeState {
    return this.#current()
  }

  set state(value: ConveyScopeState) {
    if (!(value instanceof ConveyScopeState)) throw new TypeError('<convey-scope-block>.state must be a ConveyScopeState.')
    this.#own = value
    if (this.isConnected) this.refreshState()
  }

  get scopeState(): ConveyScopeBlockState {
    return scopeBlockState(this.#current(), this.blockId)
  }

  /** Re-reads which state applies (called when a provider's state is replaced). */
  refreshState(): void {
    this.#unsub?.()
    const state = this.#current()
    this.#state = state
    this.#unsub = state.onChange(() => this.#render(true))
    this.#render(false)
  }

  #current(): ConveyScopeState {
    if (this.#own !== undefined) return this.#own
    const provider = composedClosest(this, 'convey-scope') as ConveyScopeElement | null
    if (provider !== null && provider.state instanceof ConveyScopeState) return provider.state
    this.#own = new ConveyScopeState()
    return this.#own
  }

  #changed(): void {
    this.dispatchEvent(
      new CustomEvent('convey-scope-change', { detail: { focusedBlockId: this.#current().focusedBlockId }, bubbles: true }),
    )
  }

  #render(animate: boolean): void {
    const s = this.scopeState
    const compressed = s === 'landmark'
    this.#frame.dataset.state = s
    this.#landmark.textContent = this.landmark
    if (compressed) {
      this.#frame.setAttribute('role', 'button')
      this.#frame.tabIndex = 0
      this.#frame.removeAttribute('aria-current')
      this.#frame.setAttribute('aria-label', this.landmark)
    } else {
      this.#frame.setAttribute('role', 'group')
      this.#frame.removeAttribute('tabindex')
      this.#frame.setAttribute('aria-label', this.landmark)
      if (s === 'focused') this.#frame.setAttribute('aria-current', 'true')
      else this.#frame.removeAttribute('aria-current')
    }
    if (s === this.#shown) return
    const first = this.#shown === undefined
    this.#shown = s
    this.#content.hidden = compressed
    this.#landmark.hidden = !compressed
    if (!first) {
      this.#status.textContent = s
      if (animate) {
        const arriving = compressed ? this.#landmark : this.#content
        safeAnimate(arriving, [{ opacity: 0 }, { opacity: 1 }], meaningTiming(this, compressed ? 'dismiss' : 'reveal'))
      }
    }
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-scope')) customElements.define('convey-scope', ConveyScopeElement)
  if (!customElements.get('convey-scope-block')) customElements.define('convey-scope-block', ConveyScopeBlockElement)
}
