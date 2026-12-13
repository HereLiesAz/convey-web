import { ConveyElementBase } from './base.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyMorphController } from './morph.js'
import { attachFocusRing } from './state-motion.js'
import { animateChange } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, parseShape, type ConveyShapeToken } from './tokens/shape.js'
import { focusRingCss, meaningTiming } from './input-support.js'
import { conveyLength, conveyShortSideShape } from './nav-support.js'

/**
 * Persistent identity across DIFFERENT KINDS of control, not just different states of the same one: the web
 * port of convey's `ConveyMorphControl`.
 *
 * `<convey-state-host>` proved a button can become a spinner can become a checkmark: three moments of one
 * control. `<convey-morph-control>` takes the premise one step further: the element can become a structurally
 * different control entirely. A compact button that sets a value becomes, on demand, the slider that sets it
 * precisely. Nothing is spawned and nothing is dismissed. The button IS the slider's collapsed form.
 *
 * This matters because the two representations are not really different features: a button that opens "a slider
 * dialog" and a button that BECOMES a slider tell the person two different things about their relationship to the
 * value. The first says "elsewhere". The second says "here, now, more precisely". Conveyance is the second one, always.
 *
 * ```html
 * <convey-morph-control label="Volume" value="50" auto>Set volume</convey-morph-control>
 * ```
 *
 * The element's content is the collapsed label. Collapsed it is a button of `collapsed-width` (150px); expanded it
 * is a slider and a value badge in `expanded-width` (230px). Height is constant (`height`, 44px): only the control's
 * kind changes, never its vertical footprint, so surrounding layout never reflows during the morph. Width and
 * shape move on `morph` (`ConveyMorphController`); the body swaps at once, the surface carries the change.
 * The collapsed shape is `collapsed-shape` (default squircle) and the expanded one is always a squircle, as in convey,
 * which does not follow the page's corner family here.
 *
 * It is controlled, like `<convey-stepper>`: pressing the collapsed form fires `convey-toggle`
 * (`detail: { expanded: true }`) and the page sets `expanded`. Unlike a FAB, a slider mid-drag is never one stray
 * tap away from disappearing: collapsing back is the page's decision, asked for by `convey-collapse` (from the
 * value badge, which is a button named "Done", or Escape in the slider), so it can, for instance, snap the value to
 * a step on collapse without doing so on every drag tick. Moving the slider fires `convey-change`
 * (`detail: { value, previous }`) and the page sets `value`; the thumb returns to `value` if it does not. With
 * `auto` the element does all of that itself. (convey documents an `onCollapse` it never calls; here the
 * affordance exists, because without it a keyboard could never leave the expanded form.)
 *
 * Attributes: `expanded`, `value` (default `min`), `min` (0), `max` (100), `step` (default `any`, continuous),
 * `label` (the slider's accessible name, default "Value"), `collapse-label` ("Done"), `collapsed-width`,
 * `expanded-width`, `height` (a number is px, or any CSS length), `collapsed-shape`, `color`, `content-color`,
 * `auto`. Properties: `expanded`, `value`, `min`, `max`, `format` (`(n) => string`, how the badge and assistive
 * technology write the value; default the rounded number).
 *
 * Semantics: collapsed, a `<button>` with `aria-expanded="false"` named by its content; expanded, a native
 * `<input type="range">` (arrow keys, Home, End, PageUp and PageDown as the platform gives them) with
 * `aria-valuetext` the formatted value, and the badge as a button. Focus follows a keyboard toggle (to the slider on
 * opening, to the button on closing). Reduced motion lands every change at once.
 */
export class ConveyMorphControlElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return [
      'expanded', 'value', 'min', 'max', 'step', 'label', 'collapse-label', 'collapsed-width', 'expanded-width', 'height',
      'collapsed-shape', 'color', 'content-color',
    ]
  }

  #surface: HTMLElement
  #face: HTMLButtonElement
  #slider: HTMLElement
  #range: HTMLInputElement
  #badge: HTMLButtonElement
  #format: ((n: number) => string) | undefined
  #morph: ConveyMorphController | undefined
  #morphGrammar: unknown
  #shape: ConveyShapeToken | undefined
  #drawn: boolean | undefined
  #started = false
  #detach: Array<() => void> = []

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; position: relative; vertical-align: top; }
        :host([hidden]) { display: none; }
        .surface {
          position: relative; box-sizing: border-box; overflow: hidden; display: flex; align-items: center;
          width: 9.375rem; height: 2.75rem; background-color: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary};
        }
        .face {
          flex: 1; align-self: stretch; min-width: 0; margin: 0; padding: 0 8px; border: 0; border-radius: inherit;
          background: none; color: inherit; font: inherit; cursor: pointer; display: grid; place-items: center;
          -webkit-tap-highlight-color: transparent;
        }
        .face:focus { outline: none; }
        .badge:focus-visible, .range:focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }
        .slider { flex: 1; min-width: 0; display: flex; align-items: center; align-self: stretch; }
        .slider[hidden], .face[hidden] { display: none; }
        .range {
          flex: 1; min-width: 0; margin: 0 8px; height: 100%; background: transparent; color: inherit;
          -webkit-appearance: none; appearance: none; cursor: pointer;
          --cv-p: 50%; --cv-to: right;
        }
        .range::-webkit-slider-runnable-track {
          height: 4px; border-radius: 2px;
          background: linear-gradient(to var(--cv-to), currentColor var(--cv-p), color-mix(in srgb, currentColor 30%, transparent) var(--cv-p));
        }
        .range::-moz-range-track { height: 4px; border-radius: 2px; background: color-mix(in srgb, currentColor 30%, transparent); }
        .range::-moz-range-progress { height: 4px; border-radius: 2px; background: currentColor; }
        .range::-webkit-slider-thumb {
          -webkit-appearance: none; appearance: none; width: 20px; height: 20px; margin-top: -8px; border: 0; border-radius: 50%;
          background: currentColor;
        }
        .range::-moz-range-thumb { width: 20px; height: 20px; border: 0; border-radius: 50%; background: currentColor; }
        .badge {
          flex: none; margin: 0 8px 0 0; padding: 0 4px; min-width: 2.5ch; border: 0; border-radius: 8px; background: none;
          color: inherit; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; text-align: center;
        }
        ${focusRingCss('currentColor')}
        .focusring { z-index: 1; }
      </style>
      <div class="surface" part="surface">
        <button class="face" part="face" type="button" aria-expanded="false"><slot></slot></button>
        <div class="slider" part="slider" hidden>
          <input class="range" part="range" type="range" />
          <button class="badge" part="badge" type="button"></button>
        </div>
        <span class="focusring" part="ring" aria-hidden="true"></span>
      </div>`
    this.#surface = shadow.querySelector('.surface')!
    this.#face = shadow.querySelector('.face')!
    this.#slider = shadow.querySelector('.slider')!
    this.#range = shadow.querySelector('.range')!
    this.#badge = shadow.querySelector('.badge')!
    this.#face.addEventListener('click', () => this.#toggle())
    this.#badge.addEventListener('click', () => this.#collapse())
    this.#range.addEventListener('input', () => this.#onInput())
    this.#range.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        this.#collapse()
      }
    })
  }

  // -- Public surface -----------------------------------------------------------------------------

  /** Whether the control is its slider form (the `expanded` attribute). */
  get expanded(): boolean {
    return this.hasAttribute('expanded')
  }

  set expanded(on: boolean) {
    this.toggleAttribute('expanded', on)
  }

  /** The lowest value. Default 0. */
  get min(): number {
    return this.#number('min', 0)
  }

  set min(next: number) {
    this.setAttribute('min', String(next))
  }

  /** The highest value. Default 100; never below `min`. */
  get max(): number {
    return Math.max(this.min, this.#number('max', 100))
  }

  set max(next: number) {
    this.setAttribute('max', String(next))
  }

  /** The value, held to `min..max`; `min` when absent or not a number. */
  get value(): number {
    const n = this.#number('value', this.min)
    return Math.min(this.max, Math.max(this.min, n))
  }

  set value(next: number) {
    this.setAttribute('value', String(next))
  }

  /** How the value is written, in the badge and for assistive technology. Default the rounded number. */
  get format(): (n: number) => string {
    return this.#format ?? ((n) => String(Math.round(n)))
  }

  set format(fn: ((n: number) => string) | undefined) {
    this.#format = fn
    if (this.#started) this.#renderValue()
  }

  // -- Lifecycle ----------------------------------------------------------------------------------

  connectedCallback(): void {
    upgradeProperties(this, ['expanded', 'value', 'min', 'max', 'format'])
    this.#detach = [
      attachFocusRing(this.#face, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this)),
    ]
    this.#started = true
    this.#drawn = undefined
    this.#renderValue()
    this.#apply(false)
  }

  disconnectedCallback(): void {
    for (const off of this.#detach) off()
    this.#detach = []
    this.#started = false
  }

  attributeChangedCallback(name: string): void {
    if (!this.#started) return
    if (name === 'value' || name === 'min' || name === 'max' || name === 'step' || name === 'label' || name === 'collapse-label') {
      this.#renderValue()
      return
    }
    this.#apply(true, name)
  }

  // -- Internals ----------------------------------------------------------------------------------

  #number(name: string, fallback: number): number {
    const n = Number.parseFloat(this.getAttribute(name) ?? '')
    return Number.isFinite(n) ? n : fallback
  }

  #renderValue(): void {
    const range = this.#range
    const { min, max, value } = this
    range.min = String(min)
    range.max = String(max)
    range.step = this.getAttribute('step') ?? 'any'
    range.value = String(value)
    range.setAttribute('aria-label', this.getAttribute('label') ?? 'Value')
    range.setAttribute('aria-valuetext', this.format(value))
    const percent = max > min ? ((value - min) / (max - min)) * 100 : 0
    range.style.setProperty('--cv-p', `${percent}%`)
    range.style.setProperty('--cv-to', getComputedStyle(this).direction === 'rtl' ? 'left' : 'right')
    this.#badge.textContent = this.format(value)
    this.#badge.setAttribute('aria-label', `${this.getAttribute('collapse-label') ?? 'Done'}, ${this.format(value)}`)
  }

  #toggle(): void {
    this.dispatchEvent(new CustomEvent('convey-toggle', { detail: { expanded: true }, bubbles: true, composed: true }))
    if (this.hasAttribute('auto')) this.expanded = true
  }

  #collapse(): void {
    this.dispatchEvent(new CustomEvent('convey-collapse', { bubbles: true, composed: true }))
    if (this.hasAttribute('auto')) this.expanded = false
  }

  #onInput(): void {
    const previous = this.value
    const value = Number.parseFloat(this.#range.value)
    this.dispatchEvent(new CustomEvent('convey-change', { detail: { value, previous }, bubbles: true, composed: true }))
    if (this.hasAttribute('auto')) this.value = value
    // The thumb shows what the page says the value is, not where the finger put it.
    this.#renderValue()
  }

  #shapeController(): ConveyMorphController {
    const grammar = grammarOf(this)
    if (this.#morph === undefined || this.#morphGrammar !== grammar) {
      this.#morph = new ConveyMorphController(this.#surface, grammar)
      this.#morphGrammar = grammar
      if (this.#shape) this.#morph.morphTo({ shape: this.#shape })
    }
    return this.#morph
  }

  /** Brings the width, the shape, the colours and which form shows in line with the attributes. */
  #apply(animate: boolean, changed?: string): void {
    const expanded = this.expanded
    const surface = this.#surface
    const flipped = this.#drawn !== undefined && this.#drawn !== expanded
    const collapsedWidth = conveyLength(this.getAttribute('collapsed-width'), '9.375rem')
    const expandedWidth = conveyLength(this.getAttribute('expanded-width'), '14.375rem')
    const height = conveyLength(this.getAttribute('height'), '2.75rem')
    const morph = meaningTiming(this, 'morph')

    animateChange(
      surface,
      ['width'],
      () => {
        surface.style.width = expanded ? expandedWidth : collapsedWidth
        surface.style.height = height
      },
      { ...morph, animate: animate && changed !== 'color' && changed !== 'content-color' },
    )

    // Percent radii are a share of the short side (the height), as Compose's rounded shapes are.
    const wanted = expanded ? ConveyShape.Squircle : (parseShape(this.getAttribute('collapsed-shape') ?? '') ?? ConveyShape.Squircle)
    const shape = conveyShortSideShape(wanted, height)
    if (this.#shape?.name !== wanted.name || this.#shape?.borderRadius !== shape.borderRadius) {
      this.#shape = shape
      this.#shapeController().morphTo({ shape })
    }

    surface.style.backgroundColor = this.getAttribute('color') ?? ConveyColorVar.Primary
    surface.style.color = this.getAttribute('content-color') ?? ConveyColorVar.OnPrimary

    if (this.#drawn === undefined || flipped) {
      const active = this.shadowRoot!.activeElement
      const onFace = active === this.#face
      const inSlider = active !== null && this.#slider.contains(active)
      this.#face.hidden = expanded
      this.#slider.hidden = !expanded
      this.#face.setAttribute('aria-expanded', String(expanded))
      // Focus follows the form that holds the control now (a hidden form cannot take it, so after the swap).
      if (!expanded && inSlider) this.#face.focus()
      if (expanded && onFace && flipped) this.#range.focus()
    }
    this.#drawn = expanded
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-morph-control')) {
  customElements.define('convey-morph-control', ConveyMorphControlElement)
}
