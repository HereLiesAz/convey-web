import { ConveyElementBase } from '../base.js'
import { upgradeProperties } from '../upgrade.js'
import { animateChange, toCss } from '../tokens/motion.js'
import { ConveyColorVar } from '../tokens/color.js'
import { followShape } from '../tokens/shape.js'
import { grammarOf } from '../system.js'
import {
  announceRefusal,
  documentAnnouncer,
  nearestEscortRegistry,
  playRefuseShake,
  refusalReason,
  type ConveyGate,
} from '../escort.js'

/**
 * A toggle — the web port of convey's `ConveySwitch`. The thumb is one persistent element
 * that slides between positions and morphs color — it is never replaced with a different
 * drawable for on vs. off, the same "one element is one thing across all its states"
 * principle used throughout convey.
 *
 * ```html
 * <convey-switch checked aria-label="Notifications"></convey-switch>
 * <label>Dark mode <convey-switch auto name="dark"></convey-switch></label>
 * ```
 *
 * Attributes: `checked`, `disabled`, `auto`, `name`, `value` (default `on`), `track-width`/
 * `track-height`/`thumb-size` (CSS lengths in any unit, default `52px`/`32px`/`24px`).
 *
 * Semantics: the host is the control — `role="switch"`, focusable, Space and Enter toggle, and
 * `aria-checked`/`aria-disabled` follow its state. It is named by `aria-label`, by an
 * associated `<label>`, or by text slotted into it. It is form-associated: with a `name`, a
 * checked switch submits `value` and an unchecked one submits nothing, like a checkbox, and a
 * form reset restores the `checked` it had when it was first connected (moving it later does not
 * change that). A disabled ancestor `<fieldset>` disables it exactly as its own `disabled`
 * attribute does.
 *
 * `checked` is both an attribute and a settable property (setting it writes the attribute, the
 * single source of truth).
 *
 * `gate` (a JS property, a `ConveyGate`, as on `<convey-escorted>`) is the Conveyance way to say
 * "not yet": while it is unmet the switch looks and stays exactly as it is, focusable and
 * operable, and a toggle refuses instead (the track shakes on the grammar's `refuse`, a polite
 * live region in the document says `reason` or `needs <identity>`, and the surface is escorted to the gate's
 * `<convey-gate-location>`); nothing changes and no `convey-change` fires. `disabled` remains for
 * a switch that genuinely cannot be used (and for `<fieldset disabled>`): it is dimmed and leaves
 * the tab order, the one state that should not be reached for to say "not yet".
 *
 * Fires a `convey-change` event with `detail: { checked: boolean }` when the person toggles.
 * By default it does not change its own `checked` — the same contract as a controlled input:
 * listen for `convey-change` and set `checked` yourself, keeping one source of truth for the
 * state. `auto` is the named opt-out for plain markup: the switch toggles itself first (and
 * also fires native `input` and `change`), which is what an ordinary `<form>` needs.
 */
export class ConveySwitchElement extends ConveyElementBase {
  static formAssociated = true

  static get observedAttributes(): string[] {
    return ['checked', 'disabled', 'value', 'track-width', 'track-height', 'thumb-size']
  }

  #track!: HTMLElement
  #thumb!: HTMLElement
  #gate: ConveyGate | null = null
  #internals: ElementInternals | undefined
  #defaultChecked: boolean | undefined
  #formDisabled = false

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-flex; align-items: center; gap: 0.5em; cursor: pointer; }
        :host([disabled]), :host(:disabled) { opacity: 0.5; pointer-events: none; }
        :host(:focus-visible) { outline: none; }
        :host(:focus-visible) .track { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .track {
          box-sizing: border-box;
          ${followShape('control', '999px')}
          display: flex;
          align-items: center;
          flex: none;
        }
        .thumb { ${followShape('control', '50%')} }
      </style>
      <span class="track" part="track" aria-hidden="true"><span class="thumb" part="thumb"></span></span>
      <slot></slot>
    `
    this.#track = shadow.querySelector('.track')!
    this.#thumb = shadow.querySelector('.thumb')!
    try {
      this.#internals = this.attachInternals?.()
    } catch {
      this.#internals = undefined
    }
    this.addEventListener('click', () => this.#toggle())
    this.addEventListener('keydown', (e) => {
      if (e.target !== this || (e.key !== ' ' && e.key !== 'Enter')) return
      e.preventDefault()
      this.#toggle()
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['checked', 'value', 'gate'])
    // Once: a reset restores the state the switch started with, not the one it had when moved.
    this.#defaultChecked ??= this.checked
    if (!this.hasAttribute('role')) this.setAttribute('role', 'switch')
    this.#syncDisabled()
    this.#applyGeometry()
    this.#applyState(false)
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'checked') this.#applyState(true)
    else if (name === 'disabled') this.#syncDisabled()
    else if (name === 'value') this.#syncForm()
    else this.#applyGeometry()
  }

  get checked(): boolean {
    return this.hasAttribute('checked')
  }

  set checked(value: boolean) {
    this.toggleAttribute('checked', Boolean(value))
  }

  get value(): string {
    return this.getAttribute('value') ?? 'on'
  }

  set value(value: string) {
    this.setAttribute('value', value)
  }

  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value ?? null
  }

  formResetCallback(): void {
    this.checked = this.#defaultChecked ?? false
  }

  /** Called when an ancestor `<fieldset disabled>` changes; it disables the switch like its own `disabled`. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled
    this.#syncDisabled()
  }

  formStateRestoreCallback(state: unknown): void {
    this.checked = state === 'checked'
  }

  #dims() {
    const trackWidth = this.getAttribute('track-width') ?? '52px'
    const trackHeight = this.getAttribute('track-height') ?? '32px'
    const thumbSize = this.getAttribute('thumb-size') ?? '24px'
    return { trackWidth, trackHeight, thumbSize }
  }

  #applyGeometry(): void {
    const { trackWidth, trackHeight, thumbSize } = this.#dims()
    this.#track.style.width = trackWidth
    this.#track.style.height = trackHeight
    this.#thumb.style.width = thumbSize
    this.#thumb.style.height = thumbSize
    this.#thumb.style.marginLeft = `calc((${trackHeight} - ${thumbSize}) / 2)`
    this.#applyState(false)
  }

  #disabled(): boolean {
    return this.hasAttribute('disabled') || this.#formDisabled
  }

  #syncDisabled(): void {
    const disabled = this.#disabled()
    this.setAttribute('aria-disabled', String(disabled))
    if (disabled) this.removeAttribute('tabindex')
    else if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0')
  }

  #syncForm(): void {
    this.#internals?.setFormValue?.(this.checked ? this.value : null, this.checked ? 'checked' : 'unchecked')
  }

  #applyState(animate: boolean): void {
    const checked = this.checked
    this.setAttribute('aria-checked', String(checked))
    this.#syncForm()
    const trackColor = checked ? ConveyColorVar.Primary : ConveyColorVar.SurfaceContainerHighest
    const thumbColor = checked ? ConveyColorVar.OnPrimary : ConveyColorVar.OnSurfaceVariant
    const { trackWidth, trackHeight } = this.#dims()
    // The thumb has padding on both sides, so it travels the track's width less its height
    // (track - thumb - 2 * ((track height - thumb) / 2)); calc() keeps any unit exact.
    const travel = checked ? `calc(${trackWidth} - ${trackHeight})` : '0px'

    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    const options = { duration: durationMs, easing, animate }
    animateChange(this.#track, ['backgroundColor'], () => (this.#track.style.backgroundColor = trackColor), options)
    animateChange(
      this.#thumb,
      ['backgroundColor', 'transform'],
      () => {
        this.#thumb.style.backgroundColor = thumbColor
        this.#thumb.style.transform = `translateX(${travel})`
      },
      options,
    )
  }

  #toggle(): void {
    if (this.#disabled()) return
    const gate = this.#gate
    if (gate !== null && !gate.isSatisfied()) {
      void this.#refuseAndEscort(gate.identity)
      return
    }
    const next = !this.checked
    if (this.hasAttribute('auto')) this.checked = next
    this.dispatchEvent(new CustomEvent('convey-change', { detail: { checked: next } }))
    if (this.hasAttribute('auto')) {
      this.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
      this.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }

  async #refuseAndEscort(identity: string): Promise<void> {
    announceRefusal(documentAnnouncer(), refusalReason(this.getAttribute('reason'), identity))
    await playRefuseShake(this.#track, grammarOf(this))
    await nearestEscortRegistry(this)?.escortTo(identity)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-switch')) {
  customElements.define('convey-switch', ConveySwitchElement)
}
