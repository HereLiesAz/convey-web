import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyGate, nearestEscortRegistry } from './escort.js'
import { ConveyState, conveyFieldSubmit } from './state.js'
import { applyInputYieldPulse, attachFocusRing } from './state-motion.js'
import { attachPressSqueeze, focusRingCss } from './input-support.js'
import { librarySpec } from './grammar.js'
import { yieldPeriodMillis } from './state.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import type { ConveyGrammar } from './grammar.js'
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

/** The default mask glyph: a bullet, as a password input draws (convey's `ConveyDefaultMaskCharacter`). */
export const ConveyDefaultMaskCharacter = '\u2022'

/**
 * The words a masked field's show/hide control says (convey's `ConveyRevealLabels`). The control's name
 * is the action it takes (`show` while the text is hidden, `hide` while it is shown); its description says
 * how the text is now (`hidden` or `shown`). None of them ever carries the value.
 */
export interface ConveyRevealLabels {
  readonly show: string
  readonly hide: string
  readonly shown: string
  readonly hidden: string
}

/** The control's default words. */
export const ConveyDefaultRevealLabels: ConveyRevealLabels = Object.freeze({
  show: 'Show text',
  hide: 'Hide text',
  shown: 'shown',
  hidden: 'hidden',
})

/** `partial` over the defaults: a word that is not a non-empty string keeps its default. */
export function conveyRevealLabels(partial?: Partial<Record<keyof ConveyRevealLabels, unknown>> | null): ConveyRevealLabels {
  const pick = (key: keyof ConveyRevealLabels): string => {
    const word = partial?.[key]
    return typeof word === 'string' && word !== '' ? word : ConveyDefaultRevealLabels[key]
  }
  return { show: pick('show'), hide: pick('hide'), shown: pick('shown'), hidden: pick('hidden') }
}

/** What the show/hide control reads as, for the text being `shown` or not: its name (the action), then its description (the state). */
export function conveyRevealDescription(labels: ConveyRevealLabels, shown: boolean): readonly [name: string, description: string] {
  return shown ? [labels.hide, labels.shown] : [labels.show, labels.hidden]
}

/**
 * Whether `next` is `previous` with exactly one character (one code point) typed or pasted at the
 * end (convey's `conveyMaskAppendedOne`). Only then does a masked field show the new character in
 * the clear for a moment; deleting, replacing, inserting in the middle or pasting several does not.
 */
export function conveyMaskAppendedOne(previous: string, next: string): boolean {
  if (next.length <= previous.length || !next.startsWith(previous)) return false
  const added = next.length - previous.length
  const last = next.charCodeAt(next.length - 1)
  if (added === 1) return last < 0xd800 || last > 0xdfff
  if (added === 2) {
    const high = next.charCodeAt(next.length - 2)
    return high >= 0xd800 && high <= 0xdbff && last >= 0xdc00 && last <= 0xdfff
  }
  return false
}

/** The index where the clear tail starts after an edit from `previous` to `next`, or -1 for none (convey's `conveyMaskRevealStart`). */
export function conveyMaskRevealStart(previous: string, next: string, reveal: boolean): number {
  return reveal && conveyMaskAppendedOne(previous, next) ? previous.length : -1
}

/**
 * How long the just-typed character stays in the clear, in milliseconds; 0 for never (convey's
 * `conveyMaskRevealMillis`). The time is the period of the grammar's `yield` meaning, so a product
 * tunes it where it tunes every other duration; `override` replaces it when positive, and 0 or less
 * (or `NaN`) turns the reveal off. A snapped `yield`, or reduced motion (`ConveyMotionPolicy` at
 * `rest`), is 0 whatever `override` says.
 */
export function conveyMaskRevealMillis(grammar: ConveyGrammar, override: number | null): number {
  if (ConveyMotionPolicy.current === 'rest' || librarySpec(grammar, 'yield').kind === 'snap') return 0
  if (override !== null) return Number.isFinite(override) ? Math.max(0, Math.trunc(override)) : 0
  return yieldPeriodMillis(grammar)
}

/**
 * The text a masked field draws (convey's `conveyMaskText`): `mask` for every character of `text`,
 * except the characters from `clearFrom` (a UTF-16 index, -1 for none) on, which stay as typed. convey
 * draws one glyph per UTF-16 unit; a native password input draws one bullet per code point (an emoji is
 * one bullet), so this does too, and the input's own caret lands on the glyphs.
 */
export function conveyMaskText(text: string, mask: string, clearFrom: number): string {
  if (text === '') return text
  const from = clearFrom >= 0 && clearFrom <= text.length ? clearFrom : text.length
  return mask.repeat(Array.from(text.slice(0, from)).length) + text.slice(from)
}

const MASK_ATTRIBUTES = ['masked', 'mask-character', 'revealable', 'reveal-labels', 'last-character-millis'] as const

const EYE = (crossed: boolean): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12 C5 6.5 8.5 5 12 5 C15.5 5 19 6.5 22 12 C19 17.5 15.5 19 12 19 C8.5 19 5 17.5 2 12 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/>${
    crossed ? '<path d="M4 20 L20 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' : ''
  }</svg>`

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
    return [...ConveyStatefulElement.observedAttributes, 'label', 'value', 'name', ...PASS_THROUGH, ...MASK_ATTRIBUTES]
  }

  static get bodyTemplate(): string {
    return `
      <div class="surface" part="surface">
        <label class="label" part="label" for="in"></label>
        <input class="input" part="input" id="in" />
        <span class="mask" part="mask" aria-hidden="true"><span class="masktext"></span></span>
        <span class="probe" aria-hidden="true"></span>
        <button class="eye" part="reveal" type="button" hidden>${EYE(false)}<span class="eyering" aria-hidden="true"></span></button>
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
      /* Masked: the real native input keeps the value and the keyboard's behaviour; its glyphs are drawn
         by .mask instead (the caret and selection stay the input's own), one cell per UTF-16 unit. */
      .surface[data-masked] .input { color: transparent; -webkit-text-fill-color: transparent; }
      .mask, .probe {
        position: absolute; box-sizing: border-box; margin: 0; padding: 0; pointer-events: none; white-space: pre;
        font: inherit; font-size: 17px; line-height: 22px; font-weight: 700;
      }
      .mask {
        display: none; inset-inline: 20px 56px; bottom: 10px; width: calc(100% - 76px); height: 22px; overflow: hidden;
        color: ${ConveyColorVar.OnSurface};
      }
      .surface[data-masked] .mask { display: block; }
      .masktext { display: inline-block; min-width: 100%; }
      .masktext .tail { display: inline-block; text-align: center; letter-spacing: 0; }
      .probe { visibility: hidden; inset-inline-start: 0; top: 0; }
      /* The show/hide control sits inside the field at its end; the text area and the check mark make room for it. */
      .surface[data-eye] .input, .surface[data-eye] .mask { inset-inline: 20px 96px; width: calc(100% - 116px); }
      .surface[data-eye] .mark { inset-inline-end: 58px; }
      .eye {
        position: absolute; inset-inline-end: 4px; top: calc((var(--cv-field-h) - 48px) / 2); width: 48px; height: 48px;
        margin: 0; padding: 0; border: 0; cursor: pointer; display: grid; place-items: center; box-sizing: border-box;
        ${followShape('control', '999px')}
        background: transparent; color: ${ConveyColorVar.OnSurfaceVariant}; font: inherit; -webkit-tap-highlight-color: transparent;
      }
      .eye[hidden] { display: none; }
      .eye svg { width: 24px; height: 24px; }
      .eyering {
        position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; pointer-events: none;
        border: 3px solid ${ConveyColorVar.Primary}; opacity: 0;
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
  #eye: HTMLButtonElement
  #maskText: HTMLElement
  #probe: HTMLElement
  #detachEye: (() => void)[] = []
  #shown = false
  #crossed: boolean | undefined
  #revealLabelsOverride: ConveyRevealLabels | undefined
  #previousValue = ''
  #clearFrom = -1
  #clearTimer: ReturnType<typeof setTimeout> | undefined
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
    this.#eye = root.querySelector('.eye')!
    this.#maskText = root.querySelector('.masktext')!
    this.#probe = root.querySelector('.probe')!
    try {
      this.#internals = this.attachInternals?.()
    } catch {
      this.#internals = undefined
    }
    this.#input.addEventListener('focus', () => this.#setFocused(true))
    this.#input.addEventListener('blur', () => this.#setFocused(false))
    this.#input.addEventListener('input', () => {
      const previous = this.#previousValue
      this.#previousValue = this.#input.value
      this.#syncForm()
      this.#revealTail(previous, this.#input.value)
      this.#renderLook(true)
    })
    for (const name of ['scroll', 'keyup', 'select', 'pointerup'] as const) {
      this.#input.addEventListener(name, () => this.#syncMaskScroll())
    }
    // A masked field gives nothing to the clipboard (paste still works) and nothing to a drag.
    for (const name of ['copy', 'cut', 'dragstart'] as const) {
      this.#input.addEventListener(name, (e) => {
        if (this.masked) e.preventDefault()
      })
    }
    this.#eye.addEventListener('click', () => {
      if (this.state === ConveyState.Blocked) this.#press()
      else this.shown = !this.#shown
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
      if (e.target instanceof Node && this.#eye.contains(e.target)) return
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

  /** Whether the field is masked: its text is drawn as mask glyphs and the secret-entry hygiene applies (the `masked` attribute). */
  get masked(): boolean {
    return this.hasAttribute('masked')
  }

  set masked(on: boolean) {
    this.toggleAttribute('masked', !!on)
  }

  /** The glyph drawn per character while masked: the first character of `mask-character`, else a bullet. */
  get maskCharacter(): string {
    return Array.from(this.getAttribute('mask-character') ?? '')[0] ?? ConveyDefaultMaskCharacter
  }

  set maskCharacter(next: string) {
    this.setAttribute('mask-character', next)
  }

  /** Whether a masked field shows its show/hide control. True unless `revealable="false"`. */
  get revealable(): boolean {
    return this.getAttribute('revealable') !== 'false'
  }

  set revealable(on: boolean) {
    this.setAttribute('revealable', on ? 'true' : 'false')
  }

  /** The words of the show/hide control: the property if set, else the `reveal-labels` attribute (JSON), else the defaults. */
  get revealLabels(): ConveyRevealLabels {
    return this.#revealLabelsOverride ?? conveyRevealLabels(this.#parseRevealLabels())
  }

  set revealLabels(next: Partial<ConveyRevealLabels> | undefined) {
    this.#revealLabelsOverride = next === undefined ? undefined : conveyRevealLabels(next)
    if (this.#started) this.#syncMasking()
  }

  /**
   * How long the just-typed character stays in the clear, in ms: `null` (attribute absent) takes the
   * grammar's `yield` period, 0 is off, a positive number replaces the grammar's time. Reduced motion never reveals.
   */
  get lastCharacterMillis(): number | null {
    const raw = this.getAttribute('last-character-millis')
    const n = raw === null || raw.trim() === '' ? Number.NaN : Number(raw)
    return Number.isFinite(n) ? n : null
  }

  set lastCharacterMillis(next: number | null) {
    if (next === null || next === undefined) this.removeAttribute('last-character-millis')
    else this.setAttribute('last-character-millis', String(next))
  }

  /** Whether the masked text is shown in the clear now (the show/hide control's state). Only counts while `masked` and `revealable`. */
  get shown(): boolean {
    return this.masked && this.revealable && this.#shown
  }

  set shown(on: boolean) {
    this.#shown = !!on
    if (this.#started) this.#syncMasking()
  }

  /** The text. Setting it writes the real input (not the `value` attribute, which is the default). */
  get value(): string {
    return this.#input.value
  }

  set value(next: string) {
    this.#input.value = next ?? ''
    this.#previousValue = this.#input.value
    this.#endReveal()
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
    upgradeProperties(this, ['value', 'labelText', 'gate', 'masked', 'maskCharacter', 'revealable', 'revealLabels', 'lastCharacterMillis', 'shown'])
    this.#applyAttributes()
    // convey's lean for this element, unless the page set its own.
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    super.connectedCallback()
    this.#renderLabel()
    this.#syncForm()
    this.#renderLook(false)
    this.#detachRing = attachFocusRing(this.#input, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#detachEye = [
      attachPressSqueeze(this, this.#eye, () => this.state !== ConveyState.Blocked),
      attachFocusRing(this.#eye, this.#eye.querySelector('.eyering')!, () => grammarOf(this)),
    ]
    this.#started = true
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    for (const off of this.#detachEye) off()
    this.#detachEye = []
    this.#endReveal()
    applyInputYieldPulse(this.#bar, false, grammarOf(this))
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'label') this.#renderLabel()
    else if (name === 'value') this.#applyValue(this.getAttribute('value'))
    else if (name === 'name') this.#syncForm()
    else if ((PASS_THROUGH as readonly string[]).includes(name)) {
      this.#applyPassThrough(name, this.getAttribute(name))
      this.#syncMasking()
    } else if (name === 'masked') {
      this.#shown = false
      this.#syncMasking()
    } else if (name === 'reveal-labels') {
      this.#revealLabelsOverride = undefined
      this.#syncMasking()
    } else if (name === 'mask-character' || name === 'revealable') this.#syncMasking()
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
    this.#previousValue = this.#input.value
    this.#syncMasking()
  }

  #parseRevealLabels(): Record<string, unknown> | null {
    const raw = this.getAttribute('reveal-labels')
    if (raw === null) return null
    try {
      const parsed: unknown = JSON.parse(raw)
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
    } catch {
      return null
    }
  }

  /**
   * Brings the input and the show/hide control in line with `masked`, `shown` and `revealable`. A masked
   * field is a native `<input type="password">` (the browser's own masking, copy and keyboard handling)
   * with autocapitalize, autocorrect and spellcheck off; shown, it is a text input with the same hygiene.
   * Unmasked, the input is exactly what the page's own attributes say.
   */
  #syncMasking(): void {
    const input = this.#input
    const masked = this.masked
    const hasEye = masked && this.revealable
    const clear = hasEye && this.#shown
    const obscured = masked && !clear
    const typeAttr = this.getAttribute('type')
    const autocomplete = this.getAttribute('autocomplete')
    if (!masked) {
      this.#applyPassThrough('type', typeAttr)
      this.#applyPassThrough('autocomplete', autocomplete)
      for (const name of ['autocapitalize', 'autocorrect', 'spellcheck']) input.removeAttribute(name)
    } else {
      input.setAttribute('type', obscured ? 'password' : typeAttr && typeAttr !== 'password' ? typeAttr : 'text')
      // The page's own autocomplete wins ("current-password", "one-time-code"...); otherwise the entry is not offered back.
      input.setAttribute('autocomplete', autocomplete ?? 'off')
      input.setAttribute('autocapitalize', 'off')
      input.setAttribute('autocorrect', 'off')
      input.setAttribute('spellcheck', 'false')
    }
    this.#surface.toggleAttribute('data-masked', obscured)
    this.#surface.toggleAttribute('data-eye', hasEye)
    this.#eye.hidden = !hasEye
    const [name, description] = conveyRevealDescription(this.revealLabels, clear)
    this.#eye.setAttribute('aria-label', name)
    this.#eye.setAttribute('aria-description', description)
    if (this.#crossed !== clear) {
      this.#crossed = clear
      this.#eye.querySelector('svg')!.outerHTML = EYE(clear)
    }
    if (!obscured) this.#endReveal()
    else this.#renderMask()
  }

  /** Starts (or ends) the last-character reveal after an edit from `previous` to `next`. */
  #revealTail(previous: string, next: string): void {
    this.#endReveal(false)
    if (!this.masked || this.shown) return
    const ms = conveyMaskRevealMillis(grammarOf(this), this.lastCharacterMillis)
    const atEnd = this.#input.selectionStart === next.length && this.#input.selectionEnd === next.length
    const from = conveyMaskRevealStart(previous, next, ms > 0 && atEnd)
    if (from >= 0) {
      this.#clearFrom = from
      this.#clearTimer = setTimeout(() => this.#endReveal(), ms)
    }
    this.#renderMask()
  }

  #endReveal(render = true): void {
    if (this.#clearTimer !== undefined) clearTimeout(this.#clearTimer)
    this.#clearTimer = undefined
    this.#clearFrom = -1
    if (render) this.#renderMask()
  }

  /**
   * Draws the mask glyphs over the (transparent) native text: one cell per UTF-16 unit, each as wide as the
   * native bullet, so the input's own caret and selection land where the glyphs are.
   */
  #renderMask(): void {
    const box = this.#maskText
    box.textContent = ''
    if (!this.#surface.hasAttribute('data-masked')) return
    const text = conveyMaskText(this.#input.value, this.maskCharacter, this.#clearFrom)
    const head = this.#clearFrom < 0 ? text.length : Array.from(this.#input.value.slice(0, this.#clearFrom)).length * this.maskCharacter.length
    const cell = this.#cellWidth()
    box.style.letterSpacing = cell.spacing
    if (this.#clearFrom < 0 || this.#clearFrom > this.#input.value.length) {
      box.textContent = text
    } else {
      const tail = document.createElement('span')
      tail.className = 'tail'
      tail.textContent = this.#input.value.slice(this.#clearFrom)
      if (cell.width > 0) tail.style.width = `${cell.width * Array.from(tail.textContent).length}px`
      box.append(text.slice(0, head), tail)
    }
    this.#syncMaskScroll()
  }

  /** The advance of the native bullet and the letter-spacing that gives the mask glyph the same advance. */
  #cellWidth(): { width: number; spacing: string } {
    const probe = this.#probe
    const measure = (glyph: string): number => {
      probe.textContent = glyph.repeat(10)
      return probe.getBoundingClientRect().width / 10
    }
    const width = measure(ConveyDefaultMaskCharacter)
    if (!(width > 0)) {
      probe.textContent = ''
      return { width: 0, spacing: '' }
    }
    const own = this.maskCharacter === ConveyDefaultMaskCharacter ? width : measure(this.maskCharacter)
    probe.textContent = ''
    const delta = width - own
    return { width, spacing: Math.abs(delta) < 0.01 ? '' : `${delta}px` }
  }

  #syncMaskScroll(): void {
    if (!this.#surface.hasAttribute('data-masked')) return
    this.#maskText.style.translate = this.#input.scrollLeft === 0 ? '' : `${-this.#input.scrollLeft}px`
  }

  #applyPassThrough(name: string, value: string | null): void {
    if (value === null) this.#input.removeAttribute(name)
    else this.#input.setAttribute(name, value)
  }

  #applyValue(next: string | null): void {
    this.#input.value = next ?? ''
    this.#previousValue = this.#input.value
    this.#endReveal()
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
    if (!on) this.#endReveal()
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
