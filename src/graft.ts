import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import { alpha, employ, meaningTiming, setExpanded } from './invention-support.js'

/**
 * `ConveyGraft` — cut-free structural relocation for authoring and composition UIs; the web port
 * of convey's `ConveyGraft` (`ConveyGraftState`, `ConveyGraftSeam`, `conveyGraftRelocate`).
 *
 * Replaces Cut/Paste clipboard anxiety: lifting a block never removes it from the document, so
 * there is no clipboard to lose; an insertion seam opens between blocks only while a block is
 * lifted, and pressing any seam grafts the block there. Cancelling returns it to where it was.
 *
 * ```ts
 * const graft = new ConveyGraftState<string>()
 * graft.lift('b3', 'Conclusion', 2, 'Conclusion')       // blocks.indexOf
 * seam.state = graft; seam.targetIndex = 0
 * seam.addEventListener('convey-graft', (e) => { blocks = graft.graftInto(blocks, e.detail.index) })
 * ```
 * ```html
 * <convey-graft-seam target-index="0"></convey-graft-seam>   <!-- or <convey-graft>, the same element -->
 * ```
 *
 * `<convey-graft-seam>`: property `state` (a `ConveyGraftState`, shared between the seams) and
 * `targetIndex` (attribute `target-index`). It has no box while nothing is lifted; when a block is
 * lifted it opens (the `reveal` meaning, `dismiss` on the way out; no motion under `rest`). Pressing
 * it fires `convey-graft` (`detail: { index }`): the caller grafts with `state.graftInto(items,
 * index)` and re-renders, as in Kotlin, where `onGraft` is the caller's.
 *
 * Accessibility: a native `<button>` named "Graft <label> here", in a polite live region (so the
 * seams opening are announced), reading `Place "<label>" here`.
 *
 * Beyond convey: Kotlin's doc comment also describes a faint ghost outline at the origin and the
 * live body riding at the viewport edge, but no composable in convey draws either (there is no
 * `ConveyGraftBanner`). The web draws both, as two more elements sharing the same state:
 *
 * `<convey-graft-ghost item-id="b3">` (or `origin-index="2"`): placed by the caller where the
 * lifted block lives; it has no box until that block is the lifted one, then shows a faint dashed
 * outline reading `"<label>" lifted from here` (the corner family via `followShape`, colours from
 * `ConveyColorVar`, `reveal`/`dismiss` timing, no motion under `rest`). `item-id` wins over
 * `origin-index`; with neither it matches whatever is lifted. A `role="note"`.
 *
 * `<convey-graft-banner edge="bottom|top">`: fixed to the viewport edge (default `bottom`) while a
 * block is lifted, a polite `role="status"` saying `"<label>" is lifted. Tap a seam to place it.`
 * with a "Return" button that calls `state.cancel()` (convey's `Return`) and fires
 * `convey-graft-return`. Where convey is silent the smallest behaviour was chosen: no timeout, no
 * Escape key, no drag; the banner never moves the block.
 *
 * Jobs (`employment.jobs`): Navigate, Report, Confirm, Interrupt (declared), Invite, Receive
 * (derived in Kotlin).
 */

/** Everything a graft relocation does (`employment.jobs`). */
export const ConveyGraftJobs: readonly ConveyJob[] = Object.freeze([
  'navigate',
  'report',
  'confirm',
  'interrupt',
  'invite',
  'receive',
])

/** One lifted block currently riding in a `ConveyGraftState`. */
export interface ConveyGraftPayload<T> {
  readonly id: string
  readonly label: string
  readonly originIndex: number
  readonly value: T
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/**
 * Pure list relocation: moves the item at `fromIndex` to `toIndex` (clamped into the list) and
 * returns a new array; an out-of-range `fromIndex`, or no move, returns `items` itself.
 */
export function conveyGraftRelocate<T>(items: readonly T[], fromIndex: number, toIndex: number): readonly T[] {
  if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= items.length) return items
  const to = clamp(Math.trunc(toIndex), 0, items.length - 1)
  if (fromIndex === to) return items
  const out = [...items]
  const [moved] = out.splice(fromIndex, 1)
  out.splice(to, 0, moved as T)
  return out
}

type Listener = () => void

/** State holder shared by the seams. */
export class ConveyGraftState<T> {
  #lifted: ConveyGraftPayload<T> | null = null
  #listeners = new Set<Listener>()

  get lifted(): ConveyGraftPayload<T> | null {
    return this.#lifted
  }

  get isLifted(): boolean {
    return this.#lifted !== null
  }

  lift(id: string, label: string, originIndex: number, value: T): void {
    this.#lifted = Object.freeze({ id, label, originIndex, value })
    this.#notify()
  }

  /** Grafts the lifted payload into `items` at `targetIndex`, clears the lift, returns the result. */
  graftInto(items: readonly T[], targetIndex: number): readonly T[] {
    const payload = this.#lifted
    if (payload === null) return items
    this.#lifted = null
    this.#notify()
    return conveyGraftRelocate(items, payload.originIndex, targetIndex)
  }

  /** Returns the lifted block to its origin (nothing was moved, so nothing needs undoing). */
  cancel(): void {
    if (this.#lifted === null) return
    this.#lifted = null
    this.#notify()
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

/** The seam's text, exactly convey's. */
export function graftSeamText(label: string): string {
  return `Place "${label}" here`
}

/** The seam's accessible name, exactly convey's. */
export function graftSeamDescription(label: string): string {
  return `Graft ${label} here`
}

export interface ConveyGraftEventDetail {
  readonly index: number
}

export class ConveyGraftSeamElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['target-index']
  }

  #shadow: ShadowRoot
  #wrap: HTMLElement
  #button: HTMLButtonElement
  #state = new ConveyGraftState<unknown>()
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #anim: Animation | undefined
  #open = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .seam { display: block; width: 100%; box-sizing: border-box; min-height: 2.75rem; padding: 0.375rem 0.75rem; cursor: pointer;
          font: inherit; font-size: 0.75rem; text-align: center; color: ${ConveyColorVar.Primary};
          background: ${alpha(ConveyColorVar.Primary, 12)}; border: 1px solid ${alpha(ConveyColorVar.Primary, 50)};
          ${followShape('control', '0.5rem')} }
        .seam:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      </style>
      <div class="wrap" hidden><button type="button" class="seam" part="seam" aria-live="polite"></button></div>
    `
    this.#wrap = this.#shadow.querySelector('.wrap')!
    this.#button = this.#shadow.querySelector('.seam')!
    this.#button.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent<ConveyGraftEventDetail>('convey-graft', { detail: { index: this.targetIndex } }))
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'targetIndex'])
    this.#undoJobs = employ(this, ConveyGraftJobs)
    this.#subscribe()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    this.#anim?.cancel()
  }

  attributeChangedCallback(): void {
    // `target-index` is read when the seam is pressed.
  }

  get targetIndex(): number {
    const n = Number.parseInt(this.getAttribute('target-index') ?? '', 10)
    return Number.isFinite(n) ? n : 0
  }

  set targetIndex(value: number) {
    this.setAttribute('target-index', String(value))
  }

  get state(): ConveyGraftState<unknown> {
    return this.#state
  }

  set state(value: ConveyGraftState<unknown>) {
    if (!(value instanceof ConveyGraftState)) throw new TypeError('<convey-graft-seam>.state must be a ConveyGraftState.')
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#render(false)
    }
  }

  #subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.#state.onChange(() => this.#render(true))
  }

  #render(animate: boolean): void {
    const lifted = this.#state.lifted
    if (lifted !== null) {
      this.#button.textContent = graftSeamText(lifted.label)
      this.#button.setAttribute('aria-label', graftSeamDescription(lifted.label))
    }
    const open = lifted !== null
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

/** `<convey-graft>`: the same element under the family's own name (`<convey-graft-seam>` is convey's `ConveyGraftSeam`). */
export class ConveyGraftElement extends ConveyGraftSeamElement {}

/** The ghost's text. */
export function graftGhostText(label: string): string {
  return `"${label}" lifted from here`
}

/** The banner's text. */
export function graftBannerText(label: string): string {
  return `"${label}" is lifted. Tap a seam to place it.`
}

/** The banner's Return button label and accessible name. */
export const graftBannerReturnText = 'Return'
export function graftBannerReturnDescription(label: string): string {
  return `Return ${label} to where it was`
}

/** Shared by the ghost and the banner: follows a state, renders on change. */
abstract class GraftFollower extends ConveyElementBase {
  #state = new ConveyGraftState<unknown>()
  #unsub: (() => void) | undefined
  protected anim: Animation | undefined
  protected shown = false

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
    this.subscribe()
    this.sync(false)
  }

  disconnectedCallback(): void {
    this.#unsub?.()
    this.#unsub = undefined
    this.anim?.cancel()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.sync(false)
  }

  get state(): ConveyGraftState<unknown> {
    return this.#state
  }

  set state(value: ConveyGraftState<unknown>) {
    if (!(value instanceof ConveyGraftState)) throw new TypeError(`<${this.localName}>.state must be a ConveyGraftState.`)
    this.#state = value
    if (this.isConnected) {
      this.subscribe()
      this.sync(false)
    }
  }

  private subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.#state.onChange(() => this.sync(true))
  }

  /** Whether this element shows for the current lift. */
  protected abstract shows(lifted: ConveyGraftPayload<unknown> | null): boolean
  protected abstract paint(lifted: ConveyGraftPayload<unknown> | null): void
  protected abstract wrap(): HTMLElement

  protected sync(animate: boolean): void {
    const lifted = this.#state.lifted
    const open = this.shows(lifted)
    if (open) this.paint(lifted)
    if (open === this.shown) return
    this.shown = open
    const wrap = this.wrap()
    if (!animate) {
      this.anim?.cancel()
      wrap.hidden = !open
      return
    }
    this.anim = setExpanded(wrap, open, meaningTiming(this, open ? 'reveal' : 'dismiss'), this.anim)
  }
}

export class ConveyGraftGhostElement extends GraftFollower {
  static get observedAttributes(): string[] {
    return ['item-id', 'origin-index']
  }

  #wrap: HTMLElement
  #note: HTMLElement

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .note { box-sizing: border-box; min-height: 2.75rem; padding: 0.375rem 0.75rem; display: flex; align-items: center;
          font: inherit; font-size: 0.75rem; color: ${alpha(ConveyColorVar.OnSurface, 60)};
          border: 1px dashed ${alpha(ConveyColorVar.Primary, 50)}; background: ${alpha(ConveyColorVar.Primary, 6)};
          ${followShape('control', '0.5rem')} }
      </style>
      <div class="wrap" hidden><div class="note" part="ghost" role="note"></div></div>
    `
    this.#wrap = shadow.querySelector('.wrap')!
    this.#note = shadow.querySelector('.note')!
  }

  get itemId(): string | null {
    return this.getAttribute('item-id')
  }

  set itemId(value: string | null) {
    if (value === null) this.removeAttribute('item-id')
    else this.setAttribute('item-id', value)
  }

  get originIndex(): number | null {
    const raw = this.getAttribute('origin-index')
    if (raw === null) return null
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : null
  }

  set originIndex(value: number | null) {
    if (value === null) this.removeAttribute('origin-index')
    else this.setAttribute('origin-index', String(value))
  }

  protected wrap(): HTMLElement {
    return this.#wrap
  }

  protected shows(lifted: ConveyGraftPayload<unknown> | null): boolean {
    if (lifted === null) return false
    const id = this.itemId
    if (id !== null) return lifted.id === id
    const index = this.originIndex
    return index === null || lifted.originIndex === index
  }

  protected paint(lifted: ConveyGraftPayload<unknown> | null): void {
    if (lifted !== null) this.#note.textContent = graftGhostText(lifted.label)
  }
}

export interface ConveyGraftReturnDetail {
  readonly id: string
}

export class ConveyGraftBannerElement extends GraftFollower {
  static get observedAttributes(): string[] {
    return ['edge']
  }

  #wrap: HTMLElement
  #text: HTMLElement
  #button: HTMLButtonElement

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: contents; }
        [hidden] { display: none !important; }
        .wrap { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1; display: flex; justify-content: center;
          padding: 0.5rem; pointer-events: none; }
        :host([edge="top"]) .wrap { top: 0; bottom: auto; }
        .banner { pointer-events: auto; box-sizing: border-box; max-width: 100%; display: flex; align-items: center; gap: 0.75rem;
          padding: 0.375rem 0.75rem; font: inherit; font-size: 0.875rem; color: ${ConveyColorVar.OnSurface};
          background: ${ConveyColorVar.SurfaceContainerHigh}; border: 1px solid ${alpha(ConveyColorVar.Primary, 50)};
          ${followShape('surface', '0.75rem')} }
        .back { min-height: 2.75rem; min-width: 2.75rem; padding: 0 0.75rem; cursor: pointer; font: inherit; font-size: 0.75rem;
          color: ${ConveyColorVar.Primary}; background: ${alpha(ConveyColorVar.Primary, 12)}; border: 1px solid ${alpha(ConveyColorVar.Primary, 50)};
          ${followShape('control', '0.5rem')} }
        .back:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      </style>
      <div class="wrap" hidden>
        <div class="banner" part="banner" role="status" aria-live="polite"><span class="text"></span>
          <button type="button" class="back" part="return"></button></div>
      </div>
    `
    this.#wrap = shadow.querySelector('.wrap')!
    this.#text = shadow.querySelector('.text')!
    this.#button = shadow.querySelector('.back')!
    this.#button.addEventListener('click', () => {
      const lifted = this.state.lifted
      if (lifted === null) return
      this.state.cancel()
      this.dispatchEvent(new CustomEvent<ConveyGraftReturnDetail>('convey-graft-return', { detail: { id: lifted.id } }))
    })
  }

  get edge(): 'top' | 'bottom' {
    return this.getAttribute('edge') === 'top' ? 'top' : 'bottom'
  }

  set edge(value: 'top' | 'bottom') {
    this.setAttribute('edge', value)
  }

  protected wrap(): HTMLElement {
    return this.#wrap
  }

  protected shows(lifted: ConveyGraftPayload<unknown> | null): boolean {
    return lifted !== null
  }

  protected paint(lifted: ConveyGraftPayload<unknown> | null): void {
    if (lifted === null) return
    this.#text.textContent = graftBannerText(lifted.label)
    this.#button.textContent = graftBannerReturnText
    this.#button.setAttribute('aria-label', graftBannerReturnDescription(lifted.label))
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-graft-ghost')) customElements.define('convey-graft-ghost', ConveyGraftGhostElement)
  if (!customElements.get('convey-graft-banner')) customElements.define('convey-graft-banner', ConveyGraftBannerElement)
  if (!customElements.get('convey-graft-seam')) customElements.define('convey-graft-seam', ConveyGraftSeamElement)
  if (!customElements.get('convey-graft')) customElements.define('convey-graft', ConveyGraftElement)
}
