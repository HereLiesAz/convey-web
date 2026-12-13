import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { safeAnimate } from './tokens/motion.js'
import type { ConveyJob } from './employment.js'
import { mix, registerJobs, meaningTiming } from './c4-support.js'

/**
 * `ConveyFidelity` — continuous Raw to Rendered morph for authoring and composition UIs; the web
 * port of convey's `ConveyFidelity`.
 *
 * Replaces Edit-mode vs Preview-mode tabs: a fidelity value (`0` raw structure or markup, `1`
 * finished rendered output) lets you peek under the hood of one block in place, without switching
 * tabs, so nothing around it moves and a selection or caret in the surrounding page is kept. The
 * two faces cross-fade in place (the `morph` meaning); under `rest` motion they swap.
 *
 * ```html
 * <convey-fidelity>
 *   <pre slot="raw">**bold**</pre>
 *   <strong slot="rendered">bold</strong>
 * </convey-fidelity>
 * ```
 *
 * Attribute: `fidelity` (0 to 1, default 1; clamped). Properties: `fidelity`, `isRaw`, `state`
 * (a `ConveyFidelityState`, private to the element until you set one). Methods: `toggle()`,
 * `adjustTo(value)`. Event: `convey-fidelity-change` (`detail: { fidelity, isRaw }`).
 *
 * As in Kotlin, one face shows at a time: raw below `0.5`, rendered from `0.5` up. The face that
 * is not showing is `hidden`, so it is out of the accessibility tree and the tab order.
 *
 * Accessibility: the switch is a native `<button>` reading "Raw · tap for Rendered" or "Rendered ·
 * tap for Raw", named "Switch to rendered view" / "Switch to raw view".
 *
 * Jobs (`employment.jobs`): Report, Navigate, Confirm (declared), Invite (derived in Kotlin).
 */

/** Everything a fidelity surface does (`employment.jobs`). */
export const ConveyFidelityJobs: readonly ConveyJob[] = Object.freeze(['report', 'navigate', 'confirm', 'invite'])

type Listener = () => void

const clamp01 = (n: number): number => (Number.isNaN(n) ? 1 : Math.min(1, Math.max(0, n)))

/** State holder: `0` = raw source, `1` = rendered artifact. */
export class ConveyFidelityState {
  #fidelity: number
  #listeners = new Set<Listener>()

  constructor(initial = 1) {
    this.#fidelity = clamp01(initial)
  }

  get fidelity(): number {
    return this.#fidelity
  }

  get isRaw(): boolean {
    return this.#fidelity < 0.5
  }

  adjustTo(value: number): void {
    const next = clamp01(value)
    if (next === this.#fidelity) return
    this.#fidelity = next
    for (const l of [...this.#listeners]) l()
  }

  toggle(): void {
    this.adjustTo(this.isRaw ? 1 : 0)
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

/** The switch's visible text, exactly convey's. */
export function fidelityLabelText(isRaw: boolean): string {
  return isRaw ? 'Raw · tap for Rendered' : 'Rendered · tap for Raw'
}

/** The switch's accessible name, exactly convey's. */
export function fidelityDescription(isRaw: boolean): string {
  return isRaw ? 'Switch to rendered view' : 'Switch to raw view'
}

export interface ConveyFidelityChangeDetail {
  readonly fidelity: number
  readonly isRaw: boolean
}

export class ConveyFidelityElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['fidelity']
  }

  #shadow: ShadowRoot
  #toggle: HTMLButtonElement
  #raw: HTMLElement
  #rendered: HTMLElement
  #state = new ConveyFidelityState(1)
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #showingRaw: boolean | undefined
  #anims: Animation[] = []
  #fromAttribute = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .frame { box-sizing: border-box; display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem;
          border: 1px solid ${mix('currentColor', 22)}; ${followShape('surface', '0.75rem')} }
        .bar { display: flex; justify-content: flex-end; align-items: center; }
        .toggle { position: relative; font: inherit; font-size: 0.6875rem; background: none; border: 0; padding: 0; cursor: pointer;
          color: ${ConveyColorVar.Primary}; }
        .toggle::after { content: ''; position: absolute; inset: -0.75rem -0.5rem; }
        .toggle:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      </style>
      <div class="frame" part="frame">
        <div class="bar"><button type="button" class="toggle" part="toggle"></button></div>
        <div class="raw" part="raw"><slot name="raw"></slot></div>
        <div class="rendered" part="rendered"><slot name="rendered"><slot></slot></slot></div>
      </div>
    `
    this.#toggle = this.#shadow.querySelector('.toggle')!
    this.#raw = this.#shadow.querySelector('.raw')!
    this.#rendered = this.#shadow.querySelector('.rendered')!
    this.#toggle.addEventListener('click', () => this.#state.toggle())
  }

  connectedCallback(): void {
    upgradeProperties(this, ['fidelity', 'state'])
    this.#undoJobs = registerJobs(this, ConveyFidelityJobs)
    this.#subscribe()
    if (this.hasAttribute('fidelity')) this.#readAttribute()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    this.#cancel()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#readAttribute()
  }

  get state(): ConveyFidelityState {
    return this.#state
  }

  set state(value: ConveyFidelityState) {
    if (!(value instanceof ConveyFidelityState)) throw new TypeError('<convey-fidelity>.state must be a ConveyFidelityState.')
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#render(false)
    }
  }

  get fidelity(): number {
    return this.#state.fidelity
  }

  set fidelity(value: number) {
    this.#state.adjustTo(Number(value))
  }

  get isRaw(): boolean {
    return this.#state.isRaw
  }

  toggle(): void {
    this.#state.toggle()
  }

  adjustTo(value: number): void {
    this.#state.adjustTo(value)
  }

  #readAttribute(): void {
    const n = Number.parseFloat(this.getAttribute('fidelity') ?? '')
    this.#fromAttribute = true
    this.#state.adjustTo(Number.isFinite(n) ? n : 1)
    this.#fromAttribute = false
  }

  #subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.#state.onChange(() => {
      this.#render(true)
      if (!this.#fromAttribute) {
        this.dispatchEvent(
          new CustomEvent<ConveyFidelityChangeDetail>('convey-fidelity-change', {
            detail: { fidelity: this.#state.fidelity, isRaw: this.#state.isRaw },
          }),
        )
      }
    })
  }

  #cancel(): void {
    for (const a of this.#anims) a.cancel()
    this.#anims = []
  }

  #render(animate: boolean): void {
    const raw = this.#state.isRaw
    this.#toggle.textContent = fidelityLabelText(raw)
    this.#toggle.setAttribute('aria-label', fidelityDescription(raw))
    if (raw === this.#showingRaw) return
    const first = this.#showingRaw === undefined
    this.#showingRaw = raw
    const incoming = raw ? this.#raw : this.#rendered
    const outgoing = raw ? this.#rendered : this.#raw
    this.#cancel()
    if (first || !animate) {
      incoming.hidden = false
      outgoing.hidden = true
      return
    }
    // Cross-fade in place: the leaver fades out while the arriver fades in, then the leaver goes.
    const timing = meaningTiming(this, 'morph')
    incoming.hidden = false
    const fadeIn = safeAnimate(incoming, [{ opacity: 0 }, { opacity: 1 }], timing)
    const fadeOut = safeAnimate(outgoing, [{ opacity: 1 }, { opacity: 0 }], { ...timing, fill: 'forwards' })
    if (fadeOut === undefined) {
      outgoing.hidden = true
      return
    }
    this.#anims = [fadeOut, ...(fadeIn === undefined ? [] : [fadeIn])]
    fadeOut.addEventListener('finish', () => {
      if (this.#showingRaw === raw) {
        outgoing.hidden = true
        outgoing.style.opacity = ''
      }
      fadeOut.cancel()
    })
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-fidelity')) {
  customElements.define('convey-fidelity', ConveyFidelityElement)
}
