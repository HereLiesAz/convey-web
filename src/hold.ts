import { ConveyStatefulElement } from './stateful.js'
import { upgradeProperties } from './upgrade.js'
import { announce } from './escort.js'
import {
  ConveyState,
  acceptsAct,
  labelForState,
  type ConveyLabels,
} from './state.js'
import { animateChange } from './tokens/motion.js'
import { animateTogether, focusRingCss, meaningTiming } from './input-support.js'
import { attachFocusRing } from './state-motion.js'
import { grammarOf } from './context.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'

/** What pressing the hold button does, given the state it is rendering (convey's `HoldPress`). */
export type ConveyHoldPress = 'begin' | 'refuse' | 'ignore'

/** Convey's `holdPressDecision`: acting states begin a hold, `blocked` refuses, the rest are ignored. */
export function holdPressDecision(state: ConveyState): ConveyHoldPress {
  if (acceptsAct(state)) return 'begin'
  if (state === ConveyState.Blocked) return 'refuse'
  return 'ignore'
}

/** How far a hold of `holdMillis` has got after `elapsedMillis`, from 0 (not started) to 1 (done) (convey's `holdProgress`). */
export function holdProgress(elapsedMillis: number, holdMillis: number): number {
  requireHoldMillis(holdMillis)
  if (elapsedMillis <= 0) return 0
  if (elapsedMillis >= holdMillis) return 1
  return elapsedMillis / holdMillis
}

function requireHoldMillis(holdMillis: number): void {
  if (!(holdMillis > 0) || !Number.isFinite(holdMillis)) throw new RangeError(`holdMillis must be positive, was ${holdMillis}.`)
}

/** Where a hold stands (convey's `ConveyHoldOutcome`). */
export type ConveyHoldOutcome = 'idle' | 'holding' | 'completed' | 'cancelled'

/**
 * The clock of one hold, with no clock of its own: it is told what time it is (convey's
 * `ConveyHoldTimer`). `advance` is called as frames arrive and `release` when the pointer or key lets
 * go. Each hold ends exactly once, as `completed` or `cancelled`; after that the timer is `idle` until
 * `start` is called again.
 */
export class ConveyHoldTimer {
  readonly holdMillis: number
  #startedAt = 0
  #started = false
  #running = false

  constructor(holdMillis: number) {
    requireHoldMillis(holdMillis)
    this.holdMillis = holdMillis
  }

  /** True between `start` and the hold's end. */
  get isRunning(): boolean {
    return this.#running
  }

  start(nowMillis: number): void {
    this.#startedAt = nowMillis
    this.#started = true
    this.#running = true
  }

  /** Progress at `nowMillis`, 0 before `start`. It keeps reporting where the last hold reached after it ends. */
  progress(nowMillis: number): number {
    return this.#started ? holdProgress(nowMillis - this.#startedAt, this.holdMillis) : 0
  }

  /** Reports `completed` the first time `nowMillis` reaches the hold time. */
  advance(nowMillis: number): ConveyHoldOutcome {
    if (!this.#running) return 'idle'
    if (nowMillis - this.#startedAt >= this.holdMillis) {
      this.#running = false
      return 'completed'
    }
    return 'holding'
  }

  /** Ends the hold at `nowMillis`: `completed` if it had reached its time, otherwise `cancelled`. */
  release(nowMillis: number): ConveyHoldOutcome {
    if (!this.#running) return 'idle'
    this.#running = false
    return nowMillis - this.#startedAt >= this.holdMillis ? 'completed' : 'cancelled'
  }
}

const DEFAULT_HOLD_ACT = 'Hold to confirm'
const DEFAULT_HOLD_SETTLED = 'Done'
const DEFAULT_HOLD_UNDO = 'Done. Undo'

/** The act's name, for assistive technology (convey's `holdActionName`). */
export function holdActionName(labels: ConveyLabels): string {
  return labels.rest ?? DEFAULT_HOLD_ACT
}

/** The words on the button's face in `state` (convey's `holdFaceLabel`). */
export function holdFaceLabel(state: ConveyState, labels: ConveyLabels): string {
  if (state === ConveyState.Settled) return labels.settled ?? DEFAULT_HOLD_SETTLED
  return labelForState(labels, state) ?? DEFAULT_HOLD_ACT
}

/** The Undo's text (convey's `holdUndoLabel`). */
export function holdUndoLabel(labels: ConveyLabels): string {
  return labels.residue ?? DEFAULT_HOLD_UNDO
}

/** The state description of the button: why it will not act, what it is doing, or that it is done. Null at rest (convey's `holdStatus`). */
export function holdStatus(state: ConveyState, labels: ConveyLabels): string | null {
  let text: string | null | undefined
  switch (state) {
    case ConveyState.Blocked:
      text = labels.blocked
      break
    case ConveyState.Refused:
      text = labels.refused ?? labels.blocked
      break
    case ConveyState.Yielding:
      text = labels.yielding
      break
    case ConveyState.Settled:
      text = labels.settled ?? DEFAULT_HOLD_SETTLED
      break
    case ConveyState.Residue:
      text = labels.residue ?? DEFAULT_HOLD_UNDO
      break
    default:
      text = null
  }
  return text != null && text.trim() !== '' ? text : null
}

const DEFAULT_HOLD_MILLIS = 1200

/**
 * A destructive (or otherwise weighty) act that you confirm by *holding* the button, instead of
 * answering a confirm dialog: the web port of convey's `ConveyHold`. It replaces the "Are you sure?"
 * modal and the confirm step that trains people to tap through it: the cost of confirming is time
 * spent holding, not a second decision in a second place.
 *
 * ```html
 * <convey-hold undo labels='{"rest":"Hold to delete","settled":"Deleted","residue":"Deleted. Undo"}'></convey-hold>
 * ```
 *
 * - **Holding** fills the button start to end over `hold-millis` (default 1200) while it squeezes under
 *   the finger: the fill is driven by the real elapsed time, so it is determinate.
 * - **Releasing early** springs the fill back (`confirm`) and fires `convey-cancel`. Nothing happened.
 * - **Completing** fires `convey-confirm` once. The page answers with `state="settled"`: the button
 *   shrinks to a check (`morph`, then `confirm`), and then `state="residue"`: it collapses away
 *   (`dismiss`) and, with `undo`, leaves an Undo behind in its place (`reveal`). Pressing it fires
 *   `convey-undo`; undoing is the page's job, typically by returning to `rest`. The same idea as
 *   `<convey-reversal>`, inside the control that did the deed.
 *
 * The hold itself is internal (a pointer or key is down for some time); the *state* is not. A press while
 * `blocked` does not start a hold: it fires `convey-refuse` (`detail: { reason }`) and shows `refused`.
 * Presses in any other state that does not take the act are ignored.
 *
 * Attributes: `hold-millis` (default 1200; a value that is not positive reads as the default), `width`
 * (a CSS length, default `220px`), `destructive` (`false` for the tone's accent instead of the error
 * container), `undo`, plus the base's `state`, `labels` and `lean`. Labels: `rest` is the act ("Hold to
 * confirm" if absent), `blocked`/`refused` say why in place, `yielding` is the status while the page works,
 * `settled` the check's spoken name ("Done"), `residue` the Undo text ("Done. Undo"). Properties:
 * `holdMillis` (throws on a value that is not positive), `destructive`, `undoable`.
 *
 * `hold-millis` is a safety duration, not an animation: it is not scaled by the motion speed or by reduced
 * motion, and the fill still advances under reduced motion (it is the hold's progress, not decoration);
 * the spring back, the shrink, the check and the Undo's reveal land without playing.
 *
 * Input and semantics: a real `<button>` named by the act. Pointer: press and hold; moving off the button,
 * a cancelled gesture or losing focus counts as a release. Keyboard: hold Enter or Space (key repeat is
 * ignored). A screen reader or switch cannot "hold": a click that did not come from a pointer or key press
 * (assistive activation) confirms directly, the one place the hold time is skipped, as convey's long-click
 * action does. `aria-description` carries the reason, "Done" once settled, or the Undo text, and a polite live
 * region says `yielding`, `settled` and `residue`. The Undo is its own button. Never `disabled`. Shape: the
 * control follows the page's corner family (`control`).
 */
export class ConveyHoldElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'hold-millis', 'width', 'destructive', 'undo']
  }

  static get bodyTemplate(): string {
    return `
      <button class="btn" part="button" type="button">
        <span class="progress" part="progress" aria-hidden="true"></span>
        <span class="face" part="face" aria-hidden="true"></span>
        <span class="focusring" part="ring" aria-hidden="true"></span>
        <svg class="check" part="check" viewBox="0 0 26 26" aria-hidden="true"><path d="M5 13 L10 18 L21 6" pathLength="1" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="undo" part="undo" type="button" hidden></button>
      <div class="said" role="status" aria-live="polite" aria-atomic="true"></div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: inline-flex; align-items: center; --cv-hold-h: var(--convey-control-height, 52px); }
      :host([hidden]) { display: none; }
      .body { display: flex; align-items: center; }
      .btn {
        position: relative; display: grid; place-items: center; box-sizing: border-box; flex: none; margin: 0; padding: 0; border: 0;
        width: var(--cv-hold-w, 220px); height: var(--cv-hold-h); min-height: 48px; overflow: hidden;
        ${followShape('control', '999px')}
        background: var(--cv-hold-bg); color: var(--cv-hold-ink);
        font: inherit; font-size: 15px; font-weight: 800; letter-spacing: 0.09em; white-space: nowrap; cursor: pointer;
        user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
      }
      .btn[data-phase="settled"] { width: var(--cv-hold-h); min-width: 48px; }
      .btn[data-phase="residue"] { width: 0; min-width: 0; }
      .btn:focus-visible { outline: none; }
      .progress {
        position: absolute; inset-block: 0; inset-inline-start: 0; width: 0; pointer-events: none;
        background: color-mix(in srgb, ${ConveyColorVar.Scrim} 45%, transparent);
      }
      .face { position: relative; }
      .btn[data-phase="settled"] .face, .btn[data-phase="residue"] .face { opacity: 0; }
      .check { position: absolute; width: 26px; height: 26px; left: 50%; top: 50%; margin: -13px 0 0 -13px; pointer-events: none; }
      .check path { stroke-dasharray: 1; stroke-dashoffset: 1; }
      .btn[data-phase="settled"] .check path { stroke-dashoffset: 0; }
      .undo {
        flex: none; margin: 0; padding: 0 14px; border: 0; min-height: 48px; max-width: 0; overflow: hidden; opacity: 0; cursor: pointer;
        background: transparent; color: ${ConveyColorVar.OnSurface}; font: inherit; font-size: 14px; font-weight: 800;
        letter-spacing: 0.06em; text-decoration: underline; white-space: nowrap; -webkit-tap-highlight-color: transparent;
      }
      .undo[data-shown] { max-width: 100vw; opacity: 1; }
      .undo:focus-visible { outline: 3px solid ${ConveyColorVar.OnSurface}; outline-offset: -3px; ${followShape('control', '999px')} }
      .said {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; border: 0;
      }
      .fillbox { ${followShape('control', '999px')} }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #btn: HTMLButtonElement
  #progress: HTMLElement
  #face: HTMLElement
  #check: SVGPathElement
  #undo: HTMLButtonElement
  #said: HTMLElement
  #detachRing: (() => void) | undefined
  #timer: ConveyHoldTimer | undefined
  #frame = 0
  #holding = false
  #keyHeld = false
  #gesture = false
  #started = false
  #phase: 'rest' | 'settled' | 'residue' | undefined
  #phaseToken = 0
  #holdMillisOverride: number | undefined
  #onMove = (e: PointerEvent): void => {
    if (!this.#holding) return
    const r = this.#btn.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) this.#release()
  }
  #onUp = (): void => {
    window.removeEventListener('pointermove', this.#onMove)
    this.#release()
    setTimeout(() => (this.#gesture = false), 0)
  }

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#btn = root.querySelector('.btn')!
    this.#progress = root.querySelector('.progress')!
    this.#face = root.querySelector('.face')!
    this.#check = root.querySelector('.check path')!
    this.#undo = root.querySelector('.undo')!
    this.#said = root.querySelector('.said')!

    this.#btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      this.#gesture = true
      this.#press()
      window.addEventListener('pointermove', this.#onMove)
      window.addEventListener('pointerup', this.#onUp, { once: true })
      window.addEventListener('pointercancel', this.#onUp, { once: true })
    })
    this.#btn.addEventListener('contextmenu', (e) => e.preventDefault())
    this.#btn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.preventDefault()
      if (e.repeat || this.#keyHeld) return
      this.#keyHeld = true
      this.#gesture = true
      this.#press()
    })
    this.#btn.addEventListener('keyup', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      e.preventDefault()
      this.#keyHeld = false
      this.#release()
      this.#gesture = false
    })
    this.#btn.addEventListener('blur', () => {
      this.#keyHeld = false
      this.#release()
    })
    // A click that did not come from a hold is an assistive activation: it confirms directly.
    this.#btn.addEventListener('click', () => {
      if (this.#gesture) {
        this.#gesture = false
        return
      }
      const decision = holdPressDecision(this.state)
      if (decision === 'begin') this.#confirm()
      else if (decision === 'refuse') this.#refuseBlocked()
    })
    this.#undo.addEventListener('click', () => this.dispatchEvent(new CustomEvent('convey-undo', { bubbles: true, composed: true })))
  }

  /** How long the hold takes, in milliseconds. */
  get holdMillis(): number {
    if (this.#holdMillisOverride !== undefined) return this.#holdMillisOverride
    const n = Number.parseFloat(this.getAttribute('hold-millis') ?? '')
    return n > 0 && Number.isFinite(n) ? n : DEFAULT_HOLD_MILLIS
  }

  set holdMillis(next: number) {
    requireHoldMillis(next)
    this.#holdMillisOverride = next
  }

  /** Whether the button is drawn in the error container colours (default) or the tone's accent. */
  get destructive(): boolean {
    return this.getAttribute('destructive')?.trim().toLowerCase() !== 'false'
  }

  set destructive(next: boolean) {
    this.setAttribute('destructive', String(Boolean(next)))
  }

  /** Whether an Undo is offered while the state is `residue`. */
  get undoable(): boolean {
    return this.hasAttribute('undo')
  }

  set undoable(next: boolean) {
    this.toggleAttribute('undo', Boolean(next))
  }

  /** True while a hold is running. */
  get holding(): boolean {
    return this.#holding
  }

  protected get semanticsTarget(): HTMLElement {
    return this.#btn
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['warn', 'progress', 'confirm', 'interrupt', 'invite']
  }

  protected override describe(): string | null {
    return holdStatus(this.state, this.labels)
  }

  protected override publishSemantics(): void {
    super.publishSemantics()
    this.#btn.setAttribute('aria-label', holdActionName(this.labels))
  }

  protected override stateChanged(state: ConveyState, previous: ConveyState): void {
    this.#render()
    if (!this.#started || state === previous) return
    // A hold stops at once when the state no longer takes the act.
    if (this.#holding && !acceptsAct(state)) this.#stopHolding(false)
    const said = state === ConveyState.Yielding || state === ConveyState.Settled || state === ConveyState.Residue ? holdStatus(state, this.labels) : null
    if (said !== null) announce(this.#said, said)
  }

  protected override labelsChanged(): void {
    this.#render()
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['holdMillis', 'destructive', 'undoable'])
    this.#applyAttributes()
    // convey's lean for this element, unless the page set its own.
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    super.connectedCallback()
    this.#render()
    this.#applyPhase(false)
    this.#detachRing = attachFocusRing(this.#btn, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#started = true
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#stopHolding(false)
    this.#keyHeld = false
    window.removeEventListener('pointermove', this.#onMove)
    window.removeEventListener('pointerup', this.#onUp)
    window.removeEventListener('pointercancel', this.#onUp)
    this.#started = false
    this.#phase = undefined
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'hold-millis') this.#holdMillisOverride = undefined
    if (name === 'width' || name === 'destructive') this.#applyAttributes()
    if (name === 'undo') this.#applyPhase(true)
    this.#render()
  }

  /** Confirms without holding (what an assistive activation does). Does nothing unless the state takes the act. */
  confirm(): void {
    if (holdPressDecision(this.state) === 'begin') this.#confirm()
  }

  // -- Internals --------------------------------------------------------------------------------

  #applyAttributes(): void {
    this.style.setProperty('--cv-hold-w', this.getAttribute('width') ?? '220px')
    const destructive = this.destructive
    this.style.setProperty('--cv-hold-bg', destructive ? ConveyColorVar.ErrorContainer : ConveyColorVar.Primary)
    this.style.setProperty('--cv-hold-ink', destructive ? ConveyColorVar.OnErrorContainer : ConveyColorVar.OnPrimary)
  }

  /** The words and phase that follow the state. */
  #render(): void {
    const state = this.state
    this.#face.textContent = holdFaceLabel(state, this.labels)
    this.#undo.textContent = holdUndoLabel(this.labels)
    this.#applyPhase(this.#started)
  }

  /** Rest, settled (a check) or residue (collapsed, with an Undo): the one button morphs between them. */
  #applyPhase(animate: boolean): void {
    const state = this.state
    const phase = state === ConveyState.Residue ? 'residue' : state === ConveyState.Settled ? 'settled' : 'rest'
    const undoShown = state === ConveyState.Residue && this.undoable
    if (phase !== this.#phase) {
      const previous = this.#phase
      const mine = ++this.#phaseToken
      const btn = this.#btn
      if (phase !== 'residue') btn.hidden = false
      const morph = meaningTiming(this, previous === 'residue' || phase === 'residue' ? 'dismiss' : 'morph')
      this.#phase = phase
      const options = { ...meaningTiming(this, 'morph'), animate }
      animateTogether(
        [
          [btn, ['width', 'minWidth'], morph],
          [this.#face, ['opacity'], meaningTiming(this, 'dismiss')],
          [this.#check as unknown as HTMLElement, ['strokeDashoffset'], meaningTiming(this, 'confirm')],
        ],
        () => {
          btn.dataset.phase = phase
        },
        options,
      )
      if (phase === 'residue') {
        const finish = (): void => {
          if (mine === this.#phaseToken && this.#phase === 'residue') btn.hidden = true
        }
        const anims = btn.getAnimations?.() ?? []
        if (anims.length === 0) finish()
        else void Promise.all(anims.map((a) => a.finished)).then(finish, finish)
      }
    }
    const wasShown = this.#undo.hasAttribute('data-shown')
    if (undoShown !== wasShown) {
      const undo = this.#undo
      if (undoShown) undo.hidden = false
      animateChange(
        undo,
        ['maxWidth', 'opacity'],
        () => {
          undo.toggleAttribute('data-shown', undoShown)
          undo.style.maxWidth = undoShown ? `${undo.scrollWidth}px` : ''
        },
        { ...meaningTiming(this, 'reveal'), animate },
      )
      if (!undoShown) {
        const done = (): void => {
          if (!undo.hasAttribute('data-shown')) undo.hidden = true
        }
        const anims = undo.getAnimations?.() ?? []
        if (anims.length === 0) done()
        else void Promise.all(anims.map((a) => a.finished)).then(done, done)
      }
    }
  }

  #now(): number {
    return performance.now()
  }

  /** A press: begin a hold, refuse, or ignore, as the state says. */
  #press(): void {
    const decision = holdPressDecision(this.state)
    if (decision === 'refuse') {
      this.#refuseBlocked()
      return
    }
    if (decision !== 'begin' || this.#holding) return
    this.#holding = true
    this.setPressing(true)
    const timer = new ConveyHoldTimer(this.holdMillis)
    this.#timer = timer
    timer.start(this.#now())
    this.#setFill(0, false)
    const tick = (): void => {
      if (!this.#holding || this.#timer !== timer) return
      const now = this.#now()
      const outcome = timer.advance(now)
      this.#setFill(timer.progress(now), false)
      if (outcome === 'completed') {
        this.#complete()
        return
      }
      this.#frame = requestAnimationFrame(tick)
    }
    this.#frame = requestAnimationFrame(tick)
  }

  /** The pointer or key let go. */
  #release(): void {
    if (!this.#holding) return
    const timer = this.#timer
    const outcome = timer ? timer.release(this.#now()) : 'cancelled'
    if (outcome === 'completed') {
      this.#complete()
      return
    }
    this.#stopHolding(true)
    this.dispatchEvent(new CustomEvent('convey-cancel', { bubbles: true, composed: true }))
  }

  #stopHolding(retract: boolean): void {
    cancelAnimationFrame(this.#frame)
    this.#timer = undefined
    if (!this.#holding) return
    this.#holding = false
    this.setPressing(false)
    if (retract) this.#setFill(0, true)
    else this.#setFill(0, false)
  }

  #complete(): void {
    cancelAnimationFrame(this.#frame)
    this.#holding = false
    this.#timer = undefined
    this.setPressing(false)
    this.#confirm()
    this.#setFill(0, true)
  }

  #confirm(): void {
    this.dispatchEvent(new CustomEvent('convey-confirm', { bubbles: true, composed: true }))
  }

  #refuseBlocked(): void {
    const reason = this.reason
    this.dispatchEvent(new CustomEvent('convey-refuse', { detail: { reason }, bubbles: true, composed: true }))
    void this.refuse()
  }

  /** The fill's progress, 0 to 1; with `spring` it retracts from where it is on `confirm`. */
  #setFill(fraction: number, spring: boolean): void {
    const width = `${Math.min(1, Math.max(0, fraction)) * 100}%`
    if (!spring) {
      this.#progress.getAnimations?.().forEach((a) => a.cancel())
      this.#progress.style.width = width
      return
    }
    animateChange(this.#progress, ['width'], () => (this.#progress.style.width = width), meaningTiming(this, 'confirm'))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-hold')) {
  customElements.define('convey-hold', ConveyHoldElement)
}
