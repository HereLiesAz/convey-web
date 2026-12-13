import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { announce, clearAnnouncements } from './escort.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import {
  ConveyState,
  ConveyStateController,
  acceptsAct,
  conveyFieldSubmit,
  conveyInPlaceReason,
  conveyStateDescription,
  labelForState,
  parseConveyLabels,
  parseConveyState,
  type ConveyFieldSubmit,
  type ConveyLabels,
} from './state.js'
import { applyStateMotion, attachFocusRing, type ConveyStateMotionHandle } from './state-motion.js'
import { ConveyColorVar } from './tokens/color.js'

/**
 * The shared base the stateful elements (field, stepper, choice, hold, notice, sheet, menu,
 * disclosure, tabs, rail, fab, morph control, slider, chip, switch, card, badge, avatar) extend: convey's "an element takes the nine
 * states in place" as one class. It owns what every one of them does the same way, and nothing
 * that is theirs:
 *
 * - `state`: an attribute and property holding one of the nine words (`ConveyState`); an unknown
 *   word reads as `rest`. The element renders the state it is handed and does not own it; drive
 *   the transient states with `controller` (or the `refuse()`/`yieldWhile()` shortcuts).
 * - `labels`: the words per state (`ConveyLabels`), as a JSON attribute or an object property.
 * - **Motion** (`applyStateMotion`): the host leans toward its gate while `blocked`, squeezes while
 *   pressed, compresses and fills in place while `yielding` (a clipped `fill` part, no spinner),
 *   shakes once when `refused` and overshoots once when `settled`; a focus ring (`ring` part)
 *   shows for keyboard focus. All of it on the grammar's meanings, behind `ConveyMotionPolicy`.
 * - **Semantics**: the state's words (`stateDescription`, `reason`) are published as
 *   `aria-description` on `semanticsTarget` (the stateDescription equivalent), `aria-busy` while
 *   `yielding`, and a hidden polite live region speaks a reason when it appears or a refusal
 *   happens. The element is **never** `disabled` and never `aria-disabled`: a blocked element stays
 *   focusable and operable and refuses when pressed (`handlePress()`), saying why.
 * - **Jobs**: whatever `jobs` returns is registered with the nearest `<convey-system>`'s
 *   `ConveyEmploymentRegistry` (`employment.four-jobs`).
 *
 * Extending it:
 *
 * ```ts
 * class MyField extends ConveyStatefulElement {
 *   static get observedAttributes() { return [...ConveyStatefulElement.observedAttributes, 'value'] }
 *   static get bodyTemplate() { return '<input part="input" />' }
 *   protected get semanticsTarget() { return this.shadowRoot!.querySelector('input')! }
 *   protected stateChanged(state, previous) { ... } // fold the state into your own look
 * }
 * customElements.define('my-field', MyField)
 * ```
 *
 * The shadow root holds the `body` (your `bodyTemplate`, default a `<slot>`), then the `fill`
 * (clipped to the host's shape), the `ring` and the visually hidden live region. A subclass's
 * `static stylesheet` is appended to the base stylesheet. Parts: `body`, `fill`, `ring`.
 *
 * Events: `convey-state-change` (`detail: { state, previous }`, after a connected change) and
 * `convey-refuse` (`detail: { reason }`, from `handlePress()` while blocked).
 */
export class ConveyStatefulElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['state', 'labels', 'lean']
  }

  /** The element's own markup inside the `body` part. Default: a `<slot>`. */
  static get bodyTemplate(): string {
    return '<slot></slot>'
  }

  /** CSS appended to the base stylesheet, inside the shadow root. */
  static get stylesheet(): string {
    return ''
  }

  #body: HTMLElement
  #fill: HTMLElement
  #ring: HTMLElement
  #live: HTMLElement
  #motion: ConveyStateMotionHandle | undefined
  #detachRing: (() => void) | undefined
  #controller: ConveyStateController | undefined
  #unsubscribeController: (() => void) | undefined
  #labelsOverride: ConveyLabels | undefined
  #previous: ConveyState = ConveyState.Rest
  #pressing = false
  #announcedReason: string | null = null
  #connectedOnce = false
  /** True between `connectedCallback` and `disconnectedCallback`: an upgrade fires attribute callbacks first. */
  #active = false
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #onPointerUp = (): void => this.setPressing(false)

  constructor() {
    super()
    const ctor = this.constructor as typeof ConveyStatefulElement
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; position: relative; box-sizing: border-box; }
        .body { position: relative; }
        .fillbox { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; }
        .fill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; pointer-events: none; }
        .ring {
          position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; pointer-events: none;
          border: 3px solid ${ConveyColorVar.Primary}; opacity: 0;
        }
        .live {
          position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
          clip-path: inset(50%); white-space: nowrap; border: 0;
        }
        :host(:focus-visible) { outline: none; }
        ${ctor.stylesheet}
      </style>
      <div class="body" part="body">${ctor.bodyTemplate}</div>
      <div class="fillbox" aria-hidden="true"><div class="fill" part="fill"></div></div>
      <span class="ring" part="ring" aria-hidden="true"></span>
      <div class="live" role="status" aria-live="polite" aria-atomic="true"></div>
    `
    this.#body = shadow.querySelector('.body')!
    this.#fill = shadow.querySelector('.fill')!
    this.#ring = shadow.querySelector('.ring')!
    this.#live = shadow.querySelector('.live')!
    this.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      this.setPressing(true)
      window.addEventListener('pointerup', this.#onPointerUp, { once: true })
      window.addEventListener('pointercancel', this.#onPointerUp, { once: true })
    })
  }

  // -- Subclass hooks ---------------------------------------------------------------------------

  /** The `body` part, where a subclass's own markup lives. */
  protected get body(): HTMLElement {
    return this.#body
  }

  /** The element the state's words and `aria-busy` are published on. Default: the host. */
  protected get semanticsTarget(): HTMLElement {
    return this
  }

  /** The jobs this element does (`employment.jobs`), registered with the nearest `<convey-system>`. */
  protected get jobs(): readonly ConveyJob[] {
    return []
  }

  /**
   * The words published as the state's description. Default: `conveyStateDescription` (the
   * supplied label, else "locked"/"checking"/"accepted"/"refused"). Override to add more.
   */
  protected describe(): string | null {
    return conveyStateDescription(this.state, this.labels)
  }

  /**
   * Whether the base's polite live region speaks the reason (`blocked`/`refused` words) when it appears.
   * Default true. An element whose own text already is a live region (the notice) turns it off so the
   * words are not spoken twice.
   */
  protected get announcesReason(): boolean {
    return true
  }

  /** How far a blocked element leans when no `lean` attribute says (px). Default: the engine's. */
  protected get defaultLean(): number | undefined {
    return undefined
  }

  /**
   * The state the host's own motion (lean, squeeze, shake, overshoot, fill) is driven by. Default:
   * the element's state, or `pressed` while a finger is down on it. An element whose own parts move
   * instead of the whole (a slider's handle) maps the states it does not want the host to play to
   * `rest`. Call `refreshMotion()` when what this reads changes without the state changing.
   */
  protected motionStateFor(state: ConveyState, pressing: boolean): ConveyState {
    return pressing && state !== ConveyState.Pressed ? ConveyState.Pressed : state
  }

  /** Brings the host's motion in line with `motionStateFor` again. */
  protected refreshMotion(): void {
    this.#motion?.update(this.#motionState())
  }

  /** Called after the `state` changed (including the first read on connect, with `previous === state`). */
  protected stateChanged(_state: ConveyState, _previous: ConveyState): void {}

  /** Called after the labels changed. */
  protected labelsChanged(): void {}

  // -- Public surface ---------------------------------------------------------------------------

  /** The state: the attribute's word, or `rest` when absent or not one of the nine. */
  get state(): ConveyState {
    return parseConveyState(this.getAttribute('state'))
  }

  set state(value: ConveyState) {
    this.setAttribute('state', value)
  }

  /** The words per state: the property if set, else the `labels` attribute (JSON), else none. */
  get labels(): ConveyLabels {
    return this.#labelsOverride ?? parseConveyLabels(this.getAttribute('labels'))
  }

  set labels(value: ConveyLabels | undefined) {
    this.#labelsOverride = value === undefined ? undefined : parseConveyLabels(value as Record<string, unknown>)
    if (this.#active) {
      this.#sync(false)
      this.labelsChanged()
    }
  }

  /** The words for the current state, falling back to `rest`'s (null when there are none). */
  get label(): string | null {
    return labelForState(this.labels, this.state)
  }

  /** The reason said in place: `blocked`'s, or `refused`'s (falling back to `blocked`'s), else null. */
  get reason(): string | null {
    return conveyInPlaceReason(this.state, this.labels)
  }

  /** Whether a press does the act right now (not blocked, yielding, refused, settled or removed). */
  get acceptsAct(): boolean {
    return acceptsAct(this.state)
  }

  /** The controller that drives `refused`/`yielding`/`settled` and writes them to `state`. */
  get controller(): ConveyStateController {
    if (!this.#controller) {
      const controller = ConveyStateController.forGrammar(grammarOf(this), this.state)
      this.#unsubscribeController = controller.onChange((next) => {
        if (this.state !== next) this.state = next
      })
      this.#controller = controller
    }
    return this.#controller
  }

  /** Shows `refused`, then returns to where it was (see `ConveyStateController.refuse`). */
  refuse(returnTo?: ConveyState): Promise<void> {
    return this.controller.refuse(returnTo)
  }

  /** Runs `work` as `yielding`, then settles and rests on `true` or refuses on `false` (see the controller). */
  yieldWhile(work: () => Promise<boolean> | boolean, failedTo?: ConveyState): Promise<boolean> {
    return this.controller.yieldWhile(work, failedTo)
  }

  /**
   * What a press does now, and the refusal if it is one: `submit` runs the act; `ignore` (already
   * working) does nothing; `refuse` (blocked) shows `refused`, speaks the reason and fires
   * `convey-refuse`, and the caller then escorts to the gate if it has one.
   */
  protected handlePress(): ConveyFieldSubmit {
    const outcome = conveyFieldSubmit(this.state)
    if (outcome === 'refuse') {
      const reason = this.reason
      this.dispatchEvent(new CustomEvent('convey-refuse', { detail: { reason }, bubbles: true, composed: true }))
      void this.refuse()
    }
    return outcome
  }

  /** Marks the element as pressed (the squeeze) while the finger or key is down on an element that takes the act. */
  protected setPressing(on: boolean): void {
    const next = on && acceptsAct(this.state)
    if (next === this.#pressing) return
    this.#pressing = next
    this.#motion?.update(this.#motionState())
  }

  // -- Lifecycle --------------------------------------------------------------------------------

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'labels'])
    this.#active = true
    this.#motion = applyStateMotion(this, this.state, {
      fill: this.#fill,
      grammar: () => grammarOf(this),
      lean: this.#lean(),
    })
    this.#detachRing = attachFocusRing(this, this.#ring, () => grammarOf(this))
    this.#cancelPending = whenContextReady(this, () => {
      const jobs = this.jobs
      if (jobs.length === 0) return
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(jobs))
    })
    this.#previous = this.state
    this.#sync(true)
    this.labelsChanged()
    this.#connectedOnce = true
  }

  disconnectedCallback(): void {
    this.#active = false
    this.#motion?.destroy()
    this.#motion = undefined
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#cancelPending?.()
    this.#cancelPending = undefined
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#controller?.cancel()
    this.#unsubscribeController?.()
    this.#unsubscribeController = undefined
    this.#controller = undefined
    this.#pressing = false
    window.removeEventListener('pointerup', this.#onPointerUp)
    window.removeEventListener('pointercancel', this.#onPointerUp)
  }

  attributeChangedCallback(name: string): void {
    if (!this.#active) return
    if (name !== 'state' && name !== 'labels') return
    if (name === 'labels') this.#labelsOverride = undefined
    this.#sync(false)
    if (name === 'labels') this.labelsChanged()
  }

  /**
   * Publishes the state's words (`describe()`) as `aria-description` and `aria-busy` while
   * yielding, on `semanticsTarget`. Called on every state or label change; call it again when
   * whatever `describe()` reads changes on its own.
   */
  protected publishSemantics(): void {
    const target = this.semanticsTarget
    const words = this.describe()
    if (words !== null) target.setAttribute('aria-description', words)
    else target.removeAttribute('aria-description')
    if (this.state === ConveyState.Yielding) target.setAttribute('aria-busy', 'true')
    else target.removeAttribute('aria-busy')
  }

  // -- Internals --------------------------------------------------------------------------------

  #lean(): number | undefined {
    const raw = this.getAttribute('lean')
    const n = raw === null ? NaN : Number.parseFloat(raw)
    return Number.isFinite(n) ? n : this.defaultLean
  }

  #motionState(): ConveyState {
    return this.motionStateFor(this.state, this.#pressing)
  }

  /** Brings motion, semantics and the live region in line with `state` and `labels`. */
  #sync(initial: boolean): void {
    const state = this.state
    const previous = this.#previous
    const changed = state !== previous

    // A press ends when the state stops accepting it.
    if (this.#pressing && !acceptsAct(state)) this.#pressing = false
    this.#motion?.update(this.#motionState())
    this.#controller?.set(state)

    this.publishSemantics()

    const reason = this.reason
    if (!initial && this.announcesReason) {
      if (reason === null) {
        if (this.#announcedReason !== null) clearAnnouncements(this.#live)
      } else if (reason !== this.#announcedReason || (state === ConveyState.Refused && changed)) {
        announce(this.#live, reason)
      }
    }
    this.#announcedReason = reason

    this.#previous = state
    this.stateChanged(state, previous)
    if (changed && this.#connectedOnce) {
      this.dispatchEvent(new CustomEvent('convey-state-change', { detail: { state, previous }, bubbles: true, composed: true }))
    }
  }
}
