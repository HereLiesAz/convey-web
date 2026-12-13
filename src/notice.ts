import { ConveyStatefulElement } from './stateful.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyState, labelForState, type ConveyLabels } from './state.js'
import { animateChange } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import { meaningTiming } from './input-support.js'
import { animateProgress, meaningSpec, observeNaturalHeight, registerProgress } from './overlay-support.js'
import type { ConveyJob } from './employment.js'

/** What a notice looks like for a state (and whether it has escalated). Convey's `ConveyNoticeLook`. */
export type ConveyNoticeLook = 'closed' | 'pending' | 'escalated' | 'busy' | 'settled' | 'refused' | 'residue'

/** The action a notice offers. Convey's `ConveyNoticeAction`. */
export type ConveyNoticeAction = 'primary' | 'undo'

/** Every look, in convey's declaration order (`ConveyNoticeLook.entries`). */
export const ConveyNoticeLooks: readonly ConveyNoticeLook[] = Object.freeze([
  'closed', 'pending', 'escalated', 'busy', 'settled', 'refused', 'residue',
] as const)

/** The look for a state (convey's `noticeLook`). Only a `blocked` notice can be `escalated`; a stale flag recolours nothing. */
export function noticeLook(state: ConveyState, escalated: boolean): ConveyNoticeLook {
  switch (state) {
    case ConveyState.Rest:
    case ConveyState.Pressed:
    case ConveyState.Focused:
    case ConveyState.Selected:
      return 'closed'
    case ConveyState.Blocked:
      return escalated ? 'escalated' : 'pending'
    case ConveyState.Yielding:
      return 'busy'
    case ConveyState.Settled:
      return 'settled'
    case ConveyState.Refused:
      return 'refused'
    case ConveyState.Residue:
      return 'residue'
  }
}

/**
 * The words to show, or null when closed. An escalated notice prefers `escalatedLabel`, then falls
 * back to the `blocked` words; every other state reads the label for it (convey's `noticeText`).
 */
export function noticeText(
  labels: ConveyLabels,
  state: ConveyState,
  escalated: boolean,
  escalatedLabel: string | null | undefined,
): string | null {
  const look = noticeLook(state, escalated)
  if (look === 'closed') return null
  if (look === 'escalated') return escalatedLabel ?? labelForState(labels, ConveyState.Blocked)
  return labelForState(labels, state)
}

/**
 * How long to wait before escalating: only a `blocked` notice with a non-negative `escalateAfterMillis`
 * ever escalates; null otherwise (convey's `noticeEscalationDelay`).
 */
export function noticeEscalationDelay(state: ConveyState, escalateAfterMillis: number | null | undefined): number | null {
  return state === ConveyState.Blocked && escalateAfterMillis != null && escalateAfterMillis >= 0 ? escalateAfterMillis : null
}

/** The state the motion engine is handed: only the looks that have an engine motion of their own (convey's `noticeMotionState`). */
export function noticeMotionState(look: ConveyNoticeLook): ConveyState {
  switch (look) {
    case 'settled':
      return ConveyState.Settled
    case 'refused':
      return ConveyState.Refused
    case 'busy':
      return ConveyState.Yielding
    default:
      return ConveyState.Rest
  }
}

/** Whether a change to this look must interrupt a screen reader (a refusal or an ignored notice) rather than wait its turn. */
export function noticeAssertive(look: ConveyNoticeLook): boolean {
  return look === 'refused' || look === 'escalated'
}

/** A stable, English state description token for an open notice; null when closed (convey's `noticeStateDescription`). */
export function noticeStateDescription(look: ConveyNoticeLook): string | null {
  switch (look) {
    case 'closed':
      return null
    case 'pending':
      return 'needs attention'
    case 'escalated':
      return 'urgent'
    case 'busy':
      return 'working'
    case 'settled':
      return 'done'
    case 'refused':
      return 'refused'
    case 'residue':
      return 'removed'
  }
}

/**
 * Which action to offer. A residue offers undo when undo exists; pending, escalated and refused offer
 * the primary action when it is fully specified; busy, settled and closed offer none.
 */
export function noticeAction(look: ConveyNoticeLook, hasPrimary: boolean, hasUndo: boolean): ConveyNoticeAction | null {
  switch (look) {
    case 'residue':
      return hasUndo ? 'undo' : null
    case 'pending':
    case 'escalated':
    case 'refused':
      return hasPrimary ? 'primary' : null
    default:
      return null
  }
}

/** Whether the reopen dot should be showing: a closed notice that can be reopened. */
export function noticeDotVisible(look: ConveyNoticeLook, hasReopen: boolean): boolean {
  return look === 'closed' && hasReopen
}

/** The reopen dot's accessible name: the label, plus the count when there is one. */
export function noticeDotDescription(reopenLabel: string, dotLabel: string | null | undefined): string {
  return dotLabel == null || dotLabel.trim() === '' ? reopenLabel : `${reopenLabel}, ${dotLabel}`
}

const PROGRESS_SLOT = '--cv-notice-slot'
const PROGRESS_DOT = '--cv-notice-dot'

/**
 * A status message that lives inside the thing it is about: the web port of convey's `ConveyNotice`.
 * It replaces the toast and the snackbar: nothing floats over the surface, nothing steals the bottom
 * of the screen and leaves, and nothing demands a dismiss. The notice occupies a slot in the layout,
 * so the content around it makes room (`reveal`) and takes the room back when it closes (`dismiss`).
 *
 * ```html
 * <convey-notice state="blocked" action-label="Fix" escalate-after="10000" reopenable dot-label="1"
 *   escalated-label="Backup has been off for days. Turn it on."
 *   labels='{"blocked":"Backup is off. Turn it on to keep your files.","yielding":"Turning backup on",
 *            "settled":"Backup is on","refused":"Backup could not start. Check your connection."}'></convey-notice>
 * ```
 *
 * It renders the state it is handed and does not own it:
 *
 * | State | Looks like |
 * |---|---|
 * | `rest` (also `pressed`, `focused`, `selected`) | Closed: the slot is collapsed. With `reopenable`, a dot stays behind. |
 * | `blocked` | The unresolved message with its action. Unattended for `escalate-after` ms it escalates: the fill morphs to the error container and `escalated-label` replaces the words. |
 * | `yielding` | The message works in place: it compresses and fills. No spinner. |
 * | `settled` | Done. The fill morphs to the tone and the notice overshoots once. |
 * | `refused` | It failed. The fill morphs to the error container, the notice shakes once and says why. |
 * | `residue` | Something was removed. A flat, recoverable trace with an Undo in it (`undoable`). |
 *
 * Resolving is a change back to `rest`: the slot closes and, with `reopenable`, collapses to a dot
 * (`dot-label` is its count or marker) that fires `convey-reopen`.
 *
 * Attributes: `action-label` (offers the action while blocked, refused or escalated), `undo-label`
 * ("Undo"), `undoable` (offers it in a residue), `escalate-after` (ms; absent never escalates; restarts
 * when the state changes), `escalated-label`, `dot-label`, `reopen-label` ("Reopen notice"),
 * `reopenable`, plus the base's `state`, `labels` and `lean` (default 0). Events: `convey-action`,
 * `convey-undo`, `convey-reopen`, `convey-escalate` (once, so the page can record that it was ignored).
 *
 * Semantics: while open the message is a live region, `role="status"` (polite) or `role="alert"`
 * (assertive when refused or escalated), so a change of words or state is announced without moving
 * focus; its `aria-description` is a stable token (`needs attention`, `urgent`, `working`, `done`,
 * `refused`, `removed`). The words are the reason, so a refused or escalated notice always says why;
 * the base's own live region is turned off so they are spoken once. While closed the message is
 * `aria-hidden` and `inert`. The action, undo and dot are real buttons at least 48px square. Shape:
 * the message follows `surface`, the buttons and the dot `control`.
 */
export class ConveyNoticeElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [
      ...ConveyStatefulElement.observedAttributes,
      'action-label', 'undo-label', 'undoable', 'escalate-after', 'escalated-label', 'dot-label', 'reopen-label', 'reopenable',
    ]
  }

  static get bodyTemplate(): string {
    return `
      <div class="stage" part="stage">
        <div class="slot" part="slot">
          <div class="msg" part="message" data-look="closed" aria-hidden="true" inert>
            <span class="text" part="text"></span>
            <button class="act" part="action" type="button" hidden></button>
          </div>
        </div>
        <button class="dot" part="dot" type="button" hidden inert aria-hidden="true"><span class="dotlabel" aria-hidden="true"></span></button>
      </div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: block; width: 100%; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]) { display: none; }
      .ring { display: none; }
      .stage { position: relative; display: grid; }
      .slot, .dot { grid-area: 1 / 1; }
      .slot {
        height: calc(var(--cv-natural, 0px) * clamp(0, var(${PROGRESS_SLOT}), 1)); overflow: clip;
        opacity: clamp(0, var(${PROGRESS_SLOT}), 1);
      }
      .slot[data-full] { height: auto; overflow: visible; }
      .stage[data-no-natural] .slot { height: auto; }
      .msg {
        position: relative; display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%;
        padding: 8px 8px 8px 16px; overflow: hidden;
        ${followShape('surface', ConveyShape.ExtraLarge.borderRadius!)}
        font-size: 14px; line-height: 20px; font-weight: 500;
        background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
      }
      .msg:not([data-action]) { padding-inline-end: 16px; }
      .msg[data-look="settled"] { background: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary}; }
      .msg[data-look="escalated"], .msg[data-look="refused"] { background: ${ConveyColorVar.ErrorContainer}; color: ${ConveyColorVar.OnErrorContainer}; }
      .msg[data-look="residue"] { background: ${ConveyColorVar.SurfaceContainerLow}; color: ${ConveyColorVar.OnSurfaceVariant}; }
      .text { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
      button {
        font: inherit; margin: 0; border: 0; cursor: pointer; -webkit-tap-highlight-color: transparent;
        display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
        min-width: 48px; min-height: 48px; ${followShape('control', '999px')}
      }
      .act { flex: none; padding: 0 16px; background: transparent; color: inherit; font-size: 14px; font-weight: 700; letter-spacing: 0.04em; }
      .act[hidden] { display: none; }
      .dot {
        justify-self: end; align-self: center; width: 48px; height: 48px; padding: 0;
        background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface}; font-size: 14px; font-weight: 700;
        transform: scale(clamp(0, var(${PROGRESS_DOT}), 1.2)); opacity: clamp(0, var(${PROGRESS_DOT}), 1);
      }
      .dot[hidden] { display: none; }
      .act:focus-visible, .dot:focus-visible { outline: 3px solid currentColor; outline-offset: -3px; }
      .fillbox { inset: 0; }
      .fill { background-color: color-mix(in srgb, ${ConveyColorVar.Primary} 30%, transparent) !important; }
    `
  }

  #stage: HTMLElement
  #slot: HTMLElement
  #msg: HTMLElement
  #text: HTMLElement
  #act: HTMLButtonElement
  #dot: HTMLButtonElement
  #dotLabel: HTMLElement
  #escalated = false
  #lastText = ''
  #timer: ReturnType<typeof setTimeout> | undefined
  #stopObserving: (() => void) | undefined
  #open: boolean | undefined
  #dotWanted: boolean | undefined
  #started = false
  #slotToken = 0
  #dotToken = 0

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#stage = root.querySelector('.stage')!
    this.#slot = root.querySelector('.slot')!
    this.#msg = root.querySelector('.msg')!
    this.#text = root.querySelector('.text')!
    this.#act = root.querySelector('.act')!
    this.#dot = root.querySelector('.dot')!
    this.#dotLabel = root.querySelector('.dotlabel')!
    // The engine's yield fill covers the message, not the dot's room beside it.
    this.#msg.append(root.querySelector('.fillbox')!)
    registerProgress(PROGRESS_SLOT, PROGRESS_DOT)
    this.#act.addEventListener('click', () => {
      const action = this.#currentAction()
      if (action === 'undo') this.dispatchEvent(new CustomEvent('convey-undo', { bubbles: true, composed: true }))
      else if (action === 'primary') this.dispatchEvent(new CustomEvent('convey-action', { bubbles: true, composed: true }))
    })
    this.#dot.addEventListener('click', () => this.dispatchEvent(new CustomEvent('convey-reopen', { bubbles: true, composed: true })))
  }

  /** The action's label (`action-label`): present, the action is offered while blocked, refused or escalated. */
  get actionLabel(): string | null {
    return this.getAttribute('action-label')
  }

  set actionLabel(value: string | null) {
    if (value === null) this.removeAttribute('action-label')
    else this.setAttribute('action-label', value)
  }

  /** The undo control's label. Default "Undo". */
  get undoLabel(): string {
    return this.getAttribute('undo-label') ?? 'Undo'
  }

  set undoLabel(value: string) {
    this.setAttribute('undo-label', value)
  }

  /** Whether a residue offers an undo control. */
  get undoable(): boolean {
    return this.hasAttribute('undoable')
  }

  set undoable(on: boolean) {
    this.toggleAttribute('undoable', Boolean(on))
  }

  /** Whether a closed notice leaves a dot that reopens it. */
  get reopenable(): boolean {
    return this.hasAttribute('reopenable')
  }

  set reopenable(on: boolean) {
    this.toggleAttribute('reopenable', Boolean(on))
  }

  /** How long a blocked notice may go unattended before it escalates (ms), or null (never). */
  get escalateAfter(): number | null {
    const raw = this.getAttribute('escalate-after')
    const n = raw === null ? Number.NaN : Number.parseFloat(raw)
    return Number.isFinite(n) ? n : null
  }

  set escalateAfter(value: number | null) {
    if (value === null) this.removeAttribute('escalate-after')
    else this.setAttribute('escalate-after', String(value))
  }

  /** The words once escalated (falls back to the blocked words). */
  get escalatedLabel(): string | null {
    return this.getAttribute('escalated-label')
  }

  set escalatedLabel(value: string | null) {
    if (value === null) this.removeAttribute('escalated-label')
    else this.setAttribute('escalated-label', value)
  }

  /** Short text on the reopen dot (a count). */
  get dotLabel(): string | null {
    return this.getAttribute('dot-label')
  }

  set dotLabel(value: string | null) {
    if (value === null) this.removeAttribute('dot-label')
    else this.setAttribute('dot-label', value)
  }

  /** The reopen dot's accessible name. Default "Reopen notice". */
  get reopenLabel(): string {
    return this.getAttribute('reopen-label') ?? 'Reopen notice'
  }

  set reopenLabel(value: string) {
    this.setAttribute('reopen-label', value)
  }

  /** Whether the notice has escalated (a blocked notice left unattended). */
  get escalated(): boolean {
    return this.#escalated
  }

  /** The look now. */
  get look(): ConveyNoticeLook {
    return noticeLook(this.state, this.#escalated)
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#msg
  }

  protected override get announcesReason(): boolean {
    return false
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['report', 'warn', 'confirm', 'invite']
  }

  protected override describe(): string | null {
    return noticeStateDescription(this.look)
  }

  /** A notice is not pressable: it never squeezes. */
  protected override setPressing(_on: boolean): void {}

  protected override stateChanged(_state: ConveyState, previous: ConveyState): void {
    if (this.state !== previous || !this.#started) {
      this.#escalated = false
      this.#arm()
    }
    this.#render(this.#started)
    this.publishSemantics()
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render(false)
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['actionLabel', 'undoLabel', 'undoable', 'reopenable', 'escalateAfter', 'escalatedLabel', 'dotLabel', 'reopenLabel'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '0')
    super.connectedCallback()
    this.#stopObserving = observeNaturalHeight(this.#msg, this.#slot)
    this.#stage.toggleAttribute('data-no-natural', this.#slot.getAttribute('data-natural') === 'auto')
    this.#started = true
    this.#open = undefined
    this.#dotWanted = undefined
    this.#render(false)
    this.#arm()
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#stopObserving?.()
    this.#stopObserving = undefined
    clearTimeout(this.#timer)
    this.#timer = undefined
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started || name === 'state' || name === 'labels' || name === 'lean') return
    if (name === 'escalate-after') this.#arm()
    this.#render(false)
    this.publishSemantics()
  }

  #arm(): void {
    clearTimeout(this.#timer)
    this.#timer = undefined
    const delay = noticeEscalationDelay(this.state, this.escalateAfter)
    if (delay === null || this.#escalated || !this.isConnected) return
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      this.#escalated = true
      this.#render(true)
      this.publishSemantics()
      this.dispatchEvent(new CustomEvent('convey-escalate', { bubbles: true, composed: true }))
    }, delay)
  }

  #currentAction(): ConveyNoticeAction | null {
    return noticeAction(this.look, this.actionLabel !== null, this.undoable)
  }

  #render(animate: boolean): void {
    const look = this.look
    const open = look !== 'closed'
    const text = noticeText(this.labels, this.state, this.#escalated, this.escalatedLabel)
    if (text !== null) this.#lastText = text
    const assertive = noticeAssertive(look)
    const msg = this.#msg
    const morph = meaningTiming(this, 'morph')

    // Words and live region: the role is set before the words, so the change is announced as what it is.
    const role = assertive ? 'alert' : 'status'
    if (open) {
      msg.setAttribute('role', role)
      msg.setAttribute('aria-live', assertive ? 'assertive' : 'polite')
      msg.setAttribute('aria-atomic', 'true')
    } else {
      msg.removeAttribute('role')
      msg.removeAttribute('aria-live')
    }
    this.#text.textContent = text ?? this.#lastText

    // The action.
    const action = this.#currentAction()
    const actionText = action === 'undo' ? this.undoLabel : this.actionLabel
    this.#act.hidden = action === null || actionText === null
    this.#act.textContent = actionText ?? ''
    msg.toggleAttribute('data-action', !this.#act.hidden)

    // The fill's colours, on `morph`.
    animateChange(msg, ['backgroundColor', 'color'], () => msg.setAttribute('data-look', look), { ...morph, animate })

    // The slot: `reveal` opening, `dismiss` closing.
    if (this.#open !== open) {
      this.#open = open
      const token = ++this.#slotToken
      this.#slot.removeAttribute('data-full')
      const anim = animateProgress(this.#stage, PROGRESS_SLOT, open ? 1 : 0, meaningSpec(this, open ? 'reveal' : 'dismiss'), animate)
      const done = (): void => {
        if (token === this.#slotToken && this.#open) this.#slot.setAttribute('data-full', '')
      }
      if (anim) anim.finished.then(done, () => undefined)
      else done()
    }
    msg.toggleAttribute('inert', !open)
    if (open) msg.removeAttribute('aria-hidden')
    else msg.setAttribute('aria-hidden', 'true')

    // The dot: it appears once the notice has closed, if it can be reopened.
    const dotWanted = noticeDotVisible(look, this.reopenable)
    this.#dotLabel.textContent = this.dotLabel ?? ''
    this.#dot.setAttribute('aria-label', noticeDotDescription(this.reopenLabel, this.dotLabel))
    if (this.#dotWanted !== dotWanted) {
      this.#dotWanted = dotWanted
      const token = ++this.#dotToken
      if (dotWanted) this.#dot.hidden = false
      this.#dot.toggleAttribute('inert', !dotWanted)
      if (dotWanted) this.#dot.removeAttribute('aria-hidden')
      else this.#dot.setAttribute('aria-hidden', 'true')
      const anim = animateProgress(this.#stage, PROGRESS_DOT, dotWanted ? 1 : 0, meaningSpec(this, 'morph'), animate)
      const done = (): void => {
        if (token === this.#dotToken && !this.#dotWanted) this.#dot.hidden = true
      }
      if (anim) anim.finished.then(done, () => undefined)
      else done()
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-notice')) {
  customElements.define('convey-notice', ConveyNoticeElement)
}
