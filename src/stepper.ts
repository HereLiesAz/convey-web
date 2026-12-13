import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { announce } from './escort.js'
import { ConveyState, conveyInPlaceReason, type ConveyLabels } from './state.js'
import { attachPressSqueeze, focusRingCss, meaningTiming } from './input-support.js'
import { attachFocusRing } from './state-motion.js'
import { safeAnimate } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import './input-message.js'

/** Why a `<convey-stepper>` refused a press (convey's `ConveyStepRefusal`). */
export type ConveyStepRefusal = 'at-minimum' | 'at-maximum' | 'blocked'

/** Every refusal, in convey's declaration order. */
export const ConveyStepRefusals: readonly ConveyStepRefusal[] = Object.freeze(['at-minimum', 'at-maximum', 'blocked'])

/** Inclusive limits (Kotlin's `IntRange`). Empty when `min > max`. */
export interface ConveyStepRange {
  readonly min: number
  readonly max: number
}

/** What a press on a stepper button amounts to (convey's `StepperOutcome`). */
export type ConveyStepOutcome =
  | { readonly kind: 'land'; readonly value: number }
  | { readonly kind: 'refuse'; readonly reason: ConveyStepRefusal }
  | { readonly kind: 'ignore' }

function requireRange(range: ConveyStepRange): void {
  if (!Number.isInteger(range.min) || !Number.isInteger(range.max) || range.min > range.max) {
    throw new RangeError(`range must not be empty and must be whole numbers, was ${range.min}..${range.max}.`)
  }
}

function requireStep(step: number): void {
  if (!Number.isInteger(step) || step <= 0) throw new RangeError(`step must be a positive whole number, was ${step}.`)
}

/**
 * Decides a press (convey's `stepperResolve`). `direction` is `-1` (fewer) or `1` (more). A step that
 * would pass a limit lands on the limit; a press while already at (or past, in that direction) the
 * limit is refused. A `yielding` or `residue` stepper ignores presses (a write is in flight, or the
 * element is gone); a `blocked` one refuses every press. Plain numbers are exact far beyond the
 * 32-bit range convey's `Long` arithmetic protects, so nothing wraps or overflows.
 */
export function stepperResolve(
  state: ConveyState,
  value: number,
  direction: number,
  step: number,
  range: ConveyStepRange,
): ConveyStepOutcome {
  if (direction !== -1 && direction !== 1) throw new RangeError(`direction must be -1 or 1, was ${direction}.`)
  requireStep(step)
  requireRange(range)
  if (state === ConveyState.Yielding || state === ConveyState.Residue) return { kind: 'ignore' }
  if (state === ConveyState.Blocked) return { kind: 'refuse', reason: 'blocked' }
  if (direction > 0 && value >= range.max) return { kind: 'refuse', reason: 'at-maximum' }
  if (direction < 0 && value <= range.min) return { kind: 'refuse', reason: 'at-minimum' }
  const target = value + direction * step
  return { kind: 'land', value: Math.min(range.max, Math.max(range.min, target)) }
}

/** `1` when the number should roll up (it grew), `-1` when it should roll down, `0` when it did not change (convey's `stepperRollDirection`). */
export function stepperRollDirection(from: number, to: number): number {
  const d = to - from
  return d > 0 ? 1 : d < 0 ? -1 : 0
}

/** The words shown in place under the control: only `blocked` and `refused` say anything (convey's `stepperMessage`). */
export function stepperMessage(state: ConveyState, labels: ConveyLabels): string | null {
  return conveyInPlaceReason(state, labels)
}

/** What assistive technology hears for the value: the number, then why, or what is happening (convey's `stepperDescription`). */
export function stepperDescription(valueText: string, state: ConveyState, labels: ConveyLabels): string {
  let extra: string | null | undefined
  if (state === ConveyState.Blocked || state === ConveyState.Refused) extra = stepperMessage(state, labels)
  else if (state === ConveyState.Yielding) extra = labels.yielding
  else if (state === ConveyState.Settled) extra = labels.settled
  return extra != null && extra.trim() !== '' ? `${valueText}. ${extra}` : valueText
}

/** Discrete positions between the ends of the range when moving by `step`, for `aria-valuenow`'s step count (convey's `stepperRangeSteps`). */
export function stepperRangeSteps(range: ConveyStepRange, step: number): number {
  requireStep(step)
  if (range.min > range.max) return 0
  const span = range.max - range.min
  return Math.min(Math.max(Math.trunc(span / step) - 1, 0), 2147483647)
}

const GLYPH = (plus: boolean): string =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M18 24H30${plus ? 'M24 18V30' : ''}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`

/**
 * A numeric control with a minus and a plus: the web port of convey's `ConveyStepper`. It replaces
 * the disabled "−" at zero and the greyed "+" at the cap: at either limit the press is **refused**
 * (the control shakes and, when you hand it the words, says the limit in place), never dimmed.
 *
 * ```html
 * <convey-stepper label="Quantity" value="2" min="0" max="5"
 *   labels='{"refused":"Five is the most per order."}'></convey-stepper>
 * ```
 *
 * The number rolls in the direction it was pushed (`navigate`). A change is a write, so the page
 * usually answers it with `yielding` while it lands (the control compresses and a bar fills along its
 * bottom edge, `yield`), then `settled` (one overshoot, `confirm`). The stepper does not own that
 * state: it reports the act and renders the state it is handed.
 *
 * Like `<convey-switch>`, it does not change its own `value` unless it has `auto`: listen for
 * `convey-change` (`detail: { value, previous }`) and set `value` yourself. A press that cannot
 * land fires `convey-refuse` (`detail: { reason, limit }`, `limit` being `at-minimum`, `at-maximum` or
 * `blocked`, `reason` the in-place words or null) and the stepper shows `refused` itself, so its
 * `labels.refused` is said in place and to a screen reader; set `labels` in the handler to say which
 * limit. `yielding` ignores presses (the write is in flight); `blocked` refuses all.
 *
 * Attributes: `value` (default `min`), `min` (0), `max` (10), `step` (1), `label` (the accessible name,
 * default `labels.rest`, else "Value"), `decrease-label` ("Fewer"), `increase-label` ("More"), `auto`,
 * plus the base's `state`, `labels` and `lean`. Properties: `value`, `min`, `max`, `step`, `format`
 * (`(n) => string`, how a value is written, for the display and for assistive technology).
 *
 * Semantics: the number is an ARIA `spinbutton` (`aria-valuenow`/`min`/`max`, `aria-valuetext` = the
 * value, then the reason or what is happening, as convey's `stepperDescription`), focusable, answering
 * ArrowUp/ArrowDown, PageUp/PageDown (ten steps) and Home/End (the limits); a limit press is refused like
 * any other. The minus and plus are real `<button>`s, 48px targets, out of the tab order (the spinbutton
 * does the keyboard's job, as in the ARIA pattern) and still reachable by touch, pointer and a screen
 * reader's activate. A polite live region says each new value and the reason. Never `disabled`.
 * Shape: the control follows the page's corner family (`control`).
 */
export class ConveyStepperElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'value', 'min', 'max', 'step', 'label', 'decrease-label', 'increase-label']
  }

  static get bodyTemplate(): string {
    return `
      <div class="row" part="row">
        <button class="btn minus" part="button decrease" type="button" tabindex="-1">${GLYPH(false)}</button>
        <div class="number" part="value" role="spinbutton" tabindex="0">
          <span class="roll from" aria-hidden="true"></span><span class="roll shown" aria-hidden="true"></span>
        </div>
        <button class="btn plus" part="button increase" type="button" tabindex="-1">${GLYPH(true)}</button>
        <span class="focusring" part="ring" aria-hidden="true"></span>
      </div>
      <div class="msgbox"><convey-input-message class="message" part="message" aria-hidden="true"></convey-input-message></div>
      <div class="said" role="status" aria-live="polite" aria-atomic="true"></div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: inline-block; text-align: center; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]) { display: none; }
      .row {
        position: relative; display: flex; align-items: center; gap: 4px; padding: 6px; box-sizing: border-box; height: 60px;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.SurfaceContainerHigh};
      }
      .btn {
        flex: none; width: 48px; height: 48px; margin: 0; padding: 0; border: 0; cursor: pointer;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.Surface}; color: ${ConveyColorVar.OnSurface}; font: inherit;
        display: grid; place-items: center; -webkit-tap-highlight-color: transparent;
      }
      .btn svg { width: 48px; height: 48px; }
      .btn:focus-visible { outline: 3px solid ${ConveyColorVar.OnSurface}; outline-offset: -3px; }
      .number {
        position: relative; flex: none; width: 76px; height: 48px; overflow: hidden; outline: none;
        font-size: 26px; font-weight: 900; line-height: 48px; text-align: center; font-variant-numeric: tabular-nums;
      }
      .roll { position: absolute; inset: 0; white-space: nowrap; }
      .from { opacity: 0; }
      .msgbox { width: 0; min-width: 100%; }
      .message { margin: 0; text-align: center; }
      .said {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; border: 0;
      }
      /* The yield bar fills along the control's bottom edge, 4px, in the accent. */
      .fillbox { inset: auto 0 auto 0; top: 56px; bottom: auto; height: 4px; border-radius: 0; }
      .fill { background-color: ${ConveyColorVar.Primary} !important; }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #number: HTMLElement
  #from: HTMLElement
  #shown: HTMLElement
  #said: HTMLElement
  #message: HTMLElement & { text: string | null }
  #minus: HTMLButtonElement
  #plus: HTMLButtonElement
  #format: ((n: number) => string) | undefined
  #started = false
  #shownValue = 0
  #detach: Array<() => void> = []
  #detachRing: (() => void) | undefined

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#number = root.querySelector('.number')!
    this.#from = root.querySelector('.from')!
    this.#shown = root.querySelector('.shown')!
    this.#said = root.querySelector('.said')!
    this.#message = root.querySelector('.message')!
    this.#minus = root.querySelector('.minus')!
    this.#plus = root.querySelector('.plus')!
    this.#minus.addEventListener('click', () => this.#press(-1))
    this.#plus.addEventListener('click', () => this.#press(1))
    this.#number.addEventListener('keydown', (e) => this.#onKey(e))
  }

  /** The value: the `value` attribute, clamped to a whole number, `min` when absent or not a number. */
  get value(): number {
    const n = Number.parseInt(this.getAttribute('value') ?? '', 10)
    return Number.isFinite(n) ? n : this.min
  }

  set value(next: number) {
    this.setAttribute('value', String(Math.trunc(next)))
  }

  /** The lowest value (inclusive). Default 0. */
  get min(): number {
    return this.#intAttr('min', 0)
  }

  set min(next: number) {
    this.setAttribute('min', String(Math.trunc(next)))
  }

  /** The highest value (inclusive). Default 10. */
  get max(): number {
    return this.#intAttr('max', 10)
  }

  set max(next: number) {
    this.setAttribute('max', String(Math.trunc(next)))
  }

  /** How far one press moves the value. Default 1; a non-positive or non-numeric `step` reads as 1. */
  get step(): number {
    const n = this.#intAttr('step', 1)
    return n > 0 ? n : 1
  }

  set step(next: number) {
    this.setAttribute('step', String(Math.trunc(next)))
  }

  /** How a value is written, for the display and for assistive technology. Default `String(n)`. */
  get format(): (n: number) => string {
    return this.#format ?? ((n) => String(n))
  }

  set format(fn: ((n: number) => string) | undefined) {
    this.#format = fn
    if (this.#started) this.#renderValue(false)
  }

  /** The range, with an empty one (`min > max`) read as just `min`. */
  get range(): ConveyStepRange {
    const min = this.min
    return { min, max: Math.max(min, this.max) }
  }

  protected get semanticsTarget(): HTMLElement {
    return this.#number
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['report', 'progress', 'confirm', 'invite']
  }

  /** A press squeezes the button under the finger, not the whole control. */
  protected override setPressing(_on: boolean): void {}

  /** The value, then the reason or what is happening, goes in `aria-valuetext`: nothing is said twice. */
  protected override describe(): string | null {
    return null
  }

  protected override publishSemantics(): void {
    super.publishSemantics()
    const n = this.#number
    const { min, max } = this.range
    const value = Math.min(max, Math.max(min, this.value))
    n.setAttribute('aria-valuenow', String(value))
    n.setAttribute('aria-valuemin', String(min))
    n.setAttribute('aria-valuemax', String(max))
    n.setAttribute('aria-valuetext', stepperDescription(this.format(this.value), this.state, this.labels))
    n.setAttribute('aria-label', this.getAttribute('label') ?? this.labels.rest ?? 'Value')
    this.#minus.setAttribute('aria-label', this.getAttribute('decrease-label') ?? 'Fewer')
    this.#plus.setAttribute('aria-label', this.getAttribute('increase-label') ?? 'More')
  }

  protected override stateChanged(): void {
    this.#message.text = stepperMessage(this.state, this.labels)
  }

  protected override labelsChanged(): void {
    this.#message.text = stepperMessage(this.state, this.labels)
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['value', 'min', 'max', 'step', 'format'])
    // convey's lean for this element, unless the page set its own.
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '6')
    super.connectedCallback()
    this.#shownValue = this.value
    this.#renderValue(false)
    this.#detach = [
      attachPressSqueeze(this, this.#minus, () => this.state !== ConveyState.Yielding),
      attachPressSqueeze(this, this.#plus, () => this.state !== ConveyState.Yielding),
    ]
    this.#detachRing = attachFocusRing(this.#number, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#started = true
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    for (const off of this.#detach) off()
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#detach = []
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'value') this.#renderValue(true)
    else if (name === 'min' || name === 'max' || name === 'step') this.publishSemantics()
    else if (name === 'label' || name === 'decrease-label' || name === 'increase-label') this.publishSemantics()
  }

  #intAttr(name: string, fallback: number): number {
    const n = Number.parseInt(this.getAttribute(name) ?? '', 10)
    return Number.isFinite(n) ? n : fallback
  }

  /** Shows the value, rolling from the one shown if it changed, and says it. */
  #renderValue(roll: boolean): void {
    const to = this.value
    const from = this.#shownValue
    const text = this.format
    this.#from.textContent = text(from)
    this.#shown.textContent = text(to)
    this.#shownValue = to
    this.publishSemantics()
    if (!roll || from === to) return
    const direction = stepperRollDirection(from, to)
    const h = this.#number.offsetHeight || 48
    const timing = meaningTiming(this, 'navigate')
    safeAnimate(
      this.#from,
      [
        { transform: 'translateY(0px)', opacity: 1 },
        { transform: `translateY(${-direction * h}px)`, opacity: 0 },
      ],
      timing,
    )
    safeAnimate(
      this.#shown,
      [
        { transform: `translateY(${direction * h}px)`, opacity: 0 },
        { transform: 'translateY(0px)', opacity: 1 },
      ],
      timing,
    )
    announce(this.#said, stepperDescription(text(to), this.state, this.labels))
  }

  #onKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const { min, max } = this.range
    switch (e.key) {
      case 'ArrowUp':
        this.#press(1)
        break
      case 'ArrowDown':
        this.#press(-1)
        break
      case 'PageUp':
        this.#press(1, this.step * 10)
        break
      case 'PageDown':
        this.#press(-1, this.step * 10)
        break
      case 'Home':
        this.#press(-1, Math.max(1, max - min))
        break
      case 'End':
        this.#press(1, Math.max(1, max - min))
        break
      default:
        return
    }
    e.preventDefault()
  }

  #press(direction: -1 | 1, step: number = this.step): void {
    const outcome = stepperResolve(this.state, this.value, direction, step, this.range)
    if (outcome.kind === 'ignore') return
    if (outcome.kind === 'refuse') {
      const reason = conveyInPlaceReason(ConveyState.Refused, this.labels)
      this.dispatchEvent(
        new CustomEvent('convey-refuse', { detail: { reason, limit: outcome.reason }, bubbles: true, composed: true }),
      )
      void this.refuse()
      return
    }
    const previous = this.value
    if (outcome.value === previous) return
    if (this.hasAttribute('auto')) this.value = outcome.value
    this.dispatchEvent(
      new CustomEvent('convey-change', { detail: { value: outcome.value, previous }, bubbles: true, composed: true }),
    )
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-stepper')) {
  customElements.define('convey-stepper', ConveyStepperElement)
}
