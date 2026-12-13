import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyGate, nearestEscortRegistry } from './escort.js'
import { ConveyState, conveyFieldSubmit } from './state.js'
import { applyInputYieldPulse, attachFocusRing } from './state-motion.js'
import { focusRingCss } from './input-support.js'
import { animateChange, toCss } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import './input-message.js'

/** What a `<convey-field>` draws for a state, as plain flags so the decision can be tested without a DOM (convey's `ConveyFieldLook`). */
export interface ConveyFieldLook {
  /** The label has travelled up to make room for the value. */
  readonly labelFloated: boolean
  /** The bar under the field is filled. */
  readonly barFilled: boolean
  /** The bar is in the error colour (the field was refused). */
  readonly barDanger: boolean
  /** The accepted check mark is showing. */
  readonly markShown: boolean
  /** The bar breathes: the field is working in place. */
  readonly pulsing: boolean
}

/**
 * The look of a field (convey's `conveyFieldLook`). `focused` and `hasValue` are the field's own
 * facts (it knows where focus is and whether it holds text); `state` is the one it was handed. A
 * working, accepted or refused field always keeps its label up and its bar filled, whether or not
 * it still has focus.
 */
export function conveyFieldLook(state: ConveyState, focused: boolean, hasValue: boolean): ConveyFieldLook {
  const working = state === ConveyState.Yielding
  const settled = state === ConveyState.Settled
  const refused = state === ConveyState.Refused
  return {
    labelFloated: focused || hasValue || working || settled || refused,
    barFilled: focused || working || settled || refused,
    barDanger: refused,
    markShown: settled,
    pulsing: working,
  }
}

/**
 * Whether typing changes the value (convey's `conveyFieldAcceptsInput`). A `blocked` field is
 * locked, so it takes no edits; a `yielding` field is checking the value it has, so it takes none
 * either. Every other state (including `refused`: typing is how a person fixes it) accepts input.
 */
export function conveyFieldAcceptsInput(state: ConveyState): boolean {
  return state !== ConveyState.Blocked && state !== ConveyState.Yielding
}

const PASS_THROUGH = ['type', 'autocomplete', 'inputmode', 'maxlength', 'enterkeyhint'] as const

/**
 * A text field that takes the nine states in place: the web port of convey's `ConveyField`. It
 * replaces the disabled input, the red helper text that appears from nowhere, the validation
 * spinner and the "please fix the errors above" summary.
 *
 * ```html
 * <convey-field label="Email" name="email" state="rest"
 *   labels='{"refused":"That is not an address. It needs an @ and a domain."}'></convey-field>
 * ```
 *
 * - The label is one element that travels: it sits where the value will go, and moves up and
 *   shrinks (`morph`) when the field has focus or a value.
 * - `blocked` never greys the field out. It leans toward its gate and says why in place, from
 *   `labels.blocked`. The real `<input>` is `readonly` (not `disabled`): it takes no edits, stays
 *   in the tab order and can be read. Pressing it, or Enter in it, refuses: it shakes once, fires
 *   `convey-refuse` and escorts to `gate` (a `ConveyGate`, JS property) if there is one.
 * - `yielding` is async validation: the bar under the field fills and breathes (`yield`) while the
 *   field works in place, no spinner. It takes no edits while it works.
 * - `settled` shows a check mark in place when the value is accepted.
 * - `refused` shakes once (`refuse`), turns the bar to the error colour and says `labels.refused`
 *   (falling back to `labels.blocked`) in place. Typing is how it is fixed, so it still takes
 *   edits; the page moves it back to `rest` when the value changes (`input`).
 *
 * The field renders the state it is handed and does not own it. Focus and "has a value" are the
 * field's own facts and are folded into the look, so a field at `rest` still looks focused when it
 * has focus. Drive the transient states with `refuse()`/`yieldWhile()` (the base's controller).
 *
 * Attributes: `label` (required: a field names what it is for; falls back to `labels.rest`),
 * `value`, `name`, `type`, `autocomplete`, `inputmode`, `maxlength`, `enterkeyhint`, plus the base's
 * `state`, `labels` and `lean`. Properties: `value`, `labelText`, `gate`. Events: `input` and
 * `change` (native, so a `<form>` and `oninput` work), `convey-submit` (`detail: { value }`, cancelable;
 * the Enter key while the field can act, and then the form's `requestSubmit()` unless prevented),
 * `convey-refuse` and `convey-state-change` (the base's).
 *
 * Semantics: the real `<input>` is the control, named by its `<label>`. Its `aria-description` is the
 * reason while blocked or refused ("locked"/"refused" with none given) or "checking"/"accepted" (or the
 * matching label) while yielding or settled; `aria-invalid` while refused; `aria-busy` while yielding.
 * The in-place reason is spoken once, by the base's polite live region. The field is never
 * `disabled` or `aria-disabled`, and is at least 56px tall (the control height plus 12px).
 *
 * Form-associated: with a `name` it submits its value; a form reset restores the `value` attribute.
 * Shape: the surface follows the page's corner family (`surface`).
 */
export class ConveyFieldElement extends ConveyStatefulElement {
  static formAssociated = true

  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'label', 'value', 'name', ...PASS_THROUGH]
  }

  static get bodyTemplate(): string {
    return `
      <div class="surface" part="surface">
        <label class="label" part="label" for="in"></label>
        <input class="input" part="input" id="in" />
        <span class="bar" part="bar" aria-hidden="true"></span>
        <span class="focusring" part="ring" aria-hidden="true"></span>
        <svg class="mark" part="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12 L10 17 L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <convey-input-message class="message" part="message" aria-hidden="true"></convey-input-message>`
  }

  static get stylesheet(): string {
    return `
      :host {
        display: block; min-width: 160px;
        --cv-field-h: calc(max(var(--convey-control-height, 52px), 48px) + 12px);
        color: ${ConveyColorVar.OnSurface};
      }
      :host([hidden]) { display: none; }
      .surface {
        position: relative; height: var(--cv-field-h); overflow: hidden; box-sizing: border-box;
        ${followShape('surface', ConveyShape.ExtraLarge.borderRadius!)}
        background: ${ConveyColorVar.SurfaceContainerHigh}; cursor: text;
      }
      :host([state="blocked"]) .surface { cursor: not-allowed; }
      .label {
        position: absolute; inset-inline-start: 20px; top: calc((var(--cv-field-h) - 22px) / 2);
        font-size: 17px; line-height: 22px; font-weight: 700; white-space: nowrap; pointer-events: none;
        color: ${ConveyColorVar.OnSurfaceVariant};
        transform-origin: top left; transform: none;
      }
      :host(:dir(rtl)) .label { transform-origin: top right; }
      .surface[data-floated] .label { transform: translateY(calc(7px - (var(--cv-field-h) - 22px) / 2)) scale(0.7); }
      .input {
        position: absolute; inset-inline: 20px 56px; bottom: 10px; box-sizing: border-box; width: calc(100% - 76px);
        margin: 0; padding: 0; border: 0; outline: none; background: transparent; min-height: 22px;
        font: inherit; font-size: 17px; line-height: 22px; font-weight: 700;
        color: ${ConveyColorVar.OnSurface}; caret-color: ${ConveyColorVar.Primary};
      }
      .bar {
        position: absolute; inset-inline: 0; bottom: 0; height: 4px; pointer-events: none;
        background: ${ConveyColorVar.Primary}; transform: scaleX(0); transform-origin: center;
      }
      .surface[data-bar] .bar { transform: scaleX(1); }
      .surface[data-danger] .bar { background: ${ConveyColorVar.Error}; }
      .mark {
        position: absolute; inset-inline-end: 18px; top: 50%; width: 24px; height: 24px; margin-top: -12px;
        opacity: 0; pointer-events: none; color: ${ConveyColorVar.OnSurface};
      }
      .surface[data-mark] .mark { opacity: 1; }
      .message { margin: 0; }
      /* The engine's yield fill covers the field, not the message under it. */
      .fillbox { inset: 0 0 auto 0; bottom: auto; height: var(--cv-field-h); ${followShape('surface', ConveyShape.ExtraLarge.borderRadius!)} }
      ${focusRingCss(ConveyColorVar.Primary)}
      .fill { background-color: color-mix(in srgb, ${ConveyColorVar.Primary} 18%, transparent) !important; }
    `
  }

  #surface: HTMLElement
  #label: HTMLElement
  #input: HTMLInputElement
  #bar: HTMLElement
  #detachRing: (() => void) | undefined
  #message: HTMLElement & { text: string | null }
  #gate: ConveyGate | null = null
  #internals: ElementInternals | undefined
  #focused = false
  #started = false
  #look: ReturnType<typeof conveyFieldLook> | undefined

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#surface = root.querySelector('.surface')!
    this.#label = root.querySelector('.label')!
    this.#input = root.querySelector('.input')!
    this.#bar = root.querySelector('.bar')!
    this.#message = root.querySelector('.message')!
    try {
      this.#internals = this.attachInternals?.()
    } catch {
      this.#internals = undefined
    }
    this.#input.addEventListener('focus', () => this.#setFocused(true))
    this.#input.addEventListener('blur', () => this.#setFocused(false))
    this.#input.addEventListener('input', () => {
      this.#syncForm()
      this.#renderLook(true)
    })
    this.#input.addEventListener('change', () => this.dispatchEvent(new Event('change', { bubbles: true })))
    this.#input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      const outcome = conveyFieldSubmit(this.state)
      if (outcome === 'refuse') {
        e.preventDefault()
        this.#press()
      } else if (outcome === 'submit') {
        this.#submit()
      } else {
        e.preventDefault()
      }
    })
    this.#surface.addEventListener('click', (e) => {
      if (this.state === ConveyState.Blocked) {
        this.#press()
        return
      }
      if (e.target !== this.#input) this.#input.focus()
    })
  }

  /** What a blocked field is waiting on: a press escorts to where this gate lives. */
  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value ?? null
  }

  /** The text. Setting it writes the real input (not the `value` attribute, which is the default). */
  get value(): string {
    return this.#input.value
  }

  set value(next: string) {
    this.#input.value = next ?? ''
    this.#syncForm()
    if (this.#started) this.#renderLook(true)
  }

  /** The label that travels: the `label` attribute, else `labels.rest`. */
  get labelText(): string {
    return this.getAttribute('label') ?? this.labels.rest ?? ''
  }

  set labelText(next: string) {
    this.setAttribute('label', next)
  }

  /** Whether typing changes the value now. */
  get acceptsInput(): boolean {
    return conveyFieldAcceptsInput(this.state)
  }

  /** Focuses the real input. */
  override focus(options?: FocusOptions): void {
    this.#input.focus(options)
  }

  protected get semanticsTarget(): HTMLElement {
    return this.#input
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['report', 'progress', 'confirm', 'warn', 'invite']
  }

  /** Typing never squeezes a field: it is not a button. */
  protected override setPressing(_on: boolean): void {}

  protected override publishSemantics(): void {
    super.publishSemantics()
    if (this.state === ConveyState.Refused) this.#input.setAttribute('aria-invalid', 'true')
    else this.#input.removeAttribute('aria-invalid')
  }

  protected override stateChanged(): void {
    this.#input.readOnly = !conveyFieldAcceptsInput(this.state)
    this.#message.text = this.reason
    this.#renderLook(this.#started)
  }

  protected override labelsChanged(): void {
    this.#renderLabel()
    this.#message.text = this.reason
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['value', 'labelText', 'gate'])
    this.#applyAttributes()
    // convey's lean for this element, unless the page set its own.
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    super.connectedCallback()
    this.#renderLabel()
    this.#syncForm()
    this.#renderLook(false)
    this.#detachRing = attachFocusRing(this.#input, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#started = true
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    applyInputYieldPulse(this.#bar, false, grammarOf(this))
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'label') this.#renderLabel()
    else if (name === 'value') this.#applyValue(this.getAttribute('value'))
    else if (name === 'name') this.#syncForm()
    else if ((PASS_THROUGH as readonly string[]).includes(name)) this.#applyPassThrough(name, this.getAttribute(name))
  }

  formResetCallback(): void {
    this.#applyValue(this.getAttribute('value'))
  }

  formStateRestoreCallback(state: unknown): void {
    if (typeof state === 'string') this.value = state
  }

  #applyAttributes(): void {
    for (const name of PASS_THROUGH) this.#applyPassThrough(name, this.getAttribute(name))
    if (this.hasAttribute('value') && this.#input.value === '') this.#input.value = this.getAttribute('value')!
  }

  #applyPassThrough(name: string, value: string | null): void {
    if (value === null) this.#input.removeAttribute(name)
    else this.#input.setAttribute(name, value)
  }

  #applyValue(next: string | null): void {
    this.#input.value = next ?? ''
    this.#syncForm()
    this.#renderLook(true)
  }

  #syncForm(): void {
    this.#internals?.setFormValue?.(this.getAttribute('name') ? this.#input.value : null)
  }

  #renderLabel(): void {
    this.#label.textContent = this.labelText
  }

  #setFocused(on: boolean): void {
    this.#focused = on
    this.#renderLook(true)
  }

  #timing(): { duration: number; easing: string } {
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    return { duration: durationMs, easing }
  }

  /** Brings the label, bar, mark and pulse in line with the look: the field's facts folded into its state. */
  #renderLook(animate: boolean): void {
    const look = conveyFieldLook(this.state, this.#focused, this.#input.value !== '')
    const before = this.#look
    this.#look = look
    const options = { ...this.#timing(), animate }
    const set = (el: HTMLElement, name: string, on: boolean): void => {
      el.toggleAttribute(name, on)
    }
    if (before === undefined || before.labelFloated !== look.labelFloated) {
      animateChange(this.#label, ['transform'], () => set(this.#surface, 'data-floated', look.labelFloated), options)
    }
    if (before === undefined || before.barFilled !== look.barFilled || before.barDanger !== look.barDanger) {
      animateChange(
        this.#bar,
        ['transform', 'backgroundColor'],
        () => {
          set(this.#surface, 'data-bar', look.barFilled)
          set(this.#surface, 'data-danger', look.barDanger)
        },
        options,
      )
    }
    if (before === undefined || before.markShown !== look.markShown) {
      const mark = this.#surface.querySelector<HTMLElement>('.mark')!
      animateChange(mark, ['opacity'], () => set(this.#surface, 'data-mark', look.markShown), options)
    }
    if (before === undefined || before.pulsing !== look.pulsing) {
      applyInputYieldPulse(this.#bar, look.pulsing, grammarOf(this))
    }
  }

  /** A press on a blocked field: refuse (shake, say why, fire `convey-refuse`), then escort to the gate. */
  #press(): void {
    if (this.handlePress() !== 'refuse') return
    const gate = this.#gate
    if (gate) void nearestEscortRegistry(this)?.escortTo(gate.identity)
  }

  #submit(): void {
    const event = new CustomEvent('convey-submit', { detail: { value: this.value }, bubbles: true, composed: true, cancelable: true })
    if (!this.dispatchEvent(event)) return
    this.#internals?.form?.requestSubmit?.()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-field')) {
  customElements.define('convey-field', ConveyFieldElement)
}
