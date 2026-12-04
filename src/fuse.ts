import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { composedClosest, grammarOf, whenContextReady } from './context.js'
import { ConveyMotionPolicy, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyAct, defaultReversalWindows, type ConveyActVerb, type ConveyReversalWindows } from './act.js'
import { ConveyViolationError } from './weight.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for confirm-before-send dialogs and "undo" snackbars, for an Act
 * that cannot be taken back once it reaches the world but whose real commit can be held for a
 * moment: a send, a post, an account deletion, a submission. Invented in this library; `convey`
 * ports it as `ConveyFuse`.
 *
 * `<convey-reversal>` (the Ghost) needs an inverse, and an irreversible act has none
 * (`reversibility.irreversible-opt-out`). Canon then lets a product "reach for whatever friction
 * it judges honest" (`reversibility.inverse`). A dialog before the fact is the friction the
 * framework refuses to make the default (`benefit.principle`, `absent.vocabulary`), and a snackbar
 * is a report about elsewhere. The fuse is the honest friction: the act settles on screen at once
 * (`one-element.identity`) — the message is in the thread, the account panel reads as deleted —
 * while the external commit is held back and a fuse burns along the element's own edge, the
 * remaining time drawn on the thing it is about (`one-element.per-element`), never as a separate
 * progress bar (`behavior.yield`).
 *
 * - Touch it while it burns (pointer, Enter, Space or Escape) and it reverts: no commit happens,
 *   `convey-fuse-revert` fires so the caller sends the consequence back, and the unburnt length
 *   of the fuse travels back to whole before it goes (the `navigate` meaning, which this library
 *   gives the `return` verb, `ConveyActMeanings`).
 * - Let it burn out and the commit fires at the true commit, not at the tap: `convey-commit` is
 *   the caller's signal to perform the real work (the fuse never does it). A short
 *   `navigator.vibrate` is the commit voice (`haptics.voices`), only where the API exists and the
 *   motion policy is not `rest`. The edge then seals into one closed hairline (drawn closing by
 *   the `confirm` meaning) and the element is honestly dead (`gate.gated-vs-dead`): it stops
 *   being a control (no role, no tab stop, touches and keys do nothing) but nothing about its
 *   colour or opacity changes, because dead is not greyed (`channels.opacity-transition`), and
 *   its content stays readable to everyone. It does not set `inert` on the content: `inert`
 *   removes a subtree from the accessibility tree, which would hide the sent thing itself from a
 *   screen reader (`access.semantic-layer`).
 *
 * The fuse's length is the residue-window table, by the act's scope (`behavior.ghost-window`,
 * core's `Reversal.Windows`): 4 s for a detail, 10 s for an item, 30 s for a collection, 60 s
 * for everything — see `fuseLengthMillis`. `reversalWindowMillis` itself returns 0 for an act with
 * no inverse ("nothing to hold open"), which is true of a residue and false of a fuse: what the
 * fuse holds open is the commit, and the stakes scale with scope the same way. The table is
 * judgement, as canon says of it; `length-ms` overrides it per instance.
 *
 * A reversible destruction (`ConveyAct.destroy`, always with an inverse) is refused: it belongs in
 * `<convey-reversal>`, which holds the subject, not the commit (`behavior.ghost`). Any other act
 * is accepted, `destroyIrreversibly` and `send` being the expected ones.
 *
 * ### How the burn is drawn
 *
 * One SVG `<rect>` overlays the wrapped element's own border box (its corner radius is read from
 * the first slotted element), with `pathLength="1"` and `stroke-dasharray: 1 1`, so
 * `stroke-dashoffset: -p` leaves exactly the unburnt part `[p, 1]` of the perimeter drawn,
 * starting at the top-left corner and running clockwise. The burn point is the stroke's leading
 * end, and it travels the edge as `p` goes from 0 to 1. The stroke is `currentColor`; no colour
 * carries meaning.
 *
 * - `full` motion: one linear WAAPI animation of `stroke-dashoffset` over the remaining time,
 *   through `safeAnimate`. Linear because it is a clock, not a gesture: its duration is the act's,
 *   not a grammar meaning's, and it is not ceremony that `practice.decay` may shorten.
 * - `economy` and `rest`: the edge is stepped instead, set once per whole second with no
 *   interpolation. Under `rest` nothing may animate, and the burn still has to say how much time
 *   is left (`grammar.reduced`: remove traversal, never meaning), so it states it statically and
 *   changes only when a second passes. Under `economy` `safeAnimate` halves every duration, which
 *   would make the edge reach its end at half time and lie about the commit; stepping once a
 *   second is the cheap, truthful form.
 *
 * Either way the frame's accessible name carries the whole seconds left ("Cancel sending
 * message, 7 seconds left"), refreshed each second, and a polite live region announces the
 * start ("Sending message in 10 seconds"), the revert ("Message not sent") and the commit
 * ("Message sent"), so no part of the fuse depends on seeing it.
 *
 * A timer the person did not choose does not run out under their hand: while the burning frame
 * holds focus the burn pauses, and it resumes when focus leaves (as `<convey-reversal>`'s window
 * does). Disconnecting a burning fuse commits it (after a microtask, so a move is not a
 * departure): the consequence already settled, and leaving is not taking it back.
 *
 * ```html
 * <convey-fuse label="Message"><p class="bubble">See you at six</p></convey-fuse>
 * <script>
 *   const fuse = document.querySelector('convey-fuse')
 *   fuse.addEventListener('convey-commit', () => api.send(draft))
 *   fuse.addEventListener('convey-fuse-revert', () => returnToComposer(draft))
 *   fuse.start(ConveyAct.send({ id: 'message.send', subject: 'message.42', to: 'thread' }))
 * </script>
 * ```
 *
 * With `<convey-offer act>`: an offer inside a `<convey-fuse>` carries it as
 * `convey-invoke`'s `detail.fuse`, the way it carries an enclosing reversal, so the listener calls
 * `detail.fuse.start(detail.act)`. The offer does not start it: the caller owns the work.
 *
 * Attributes: `length-ms` (overrides the derived length), `label` (what the act is about, default
 * none: "Sending in 10 seconds"; with `label="Message"`, "Sending message in 10 seconds"), and the
 * reflected, read-only `state`.
 *
 * Properties: `act` (a `ConveyAct`, or `null`), `state`, `lengthMillis`, `remainingMillis`.
 * Methods: `start(act?)`, `revert()`. Events: `convey-fuse-start`, `convey-fuse-revert`,
 * `convey-commit`, each with a `ConveyFuseEventDetail`.
 *
 * Jobs (`employment.jobs`): Progress (the burn), Interrupt (touch to revert), Warn (the commit is
 * coming), Confirm (the seal), Report (time left). Registered into the nearest
 * `ConveyEmploymentRegistry` a `<convey-system>` provides, if there is one.
 */

/** `idle` before `start`, `burning` while the commit is held, then `committed` or `reverted`. */
export type ConveyFuseState = 'idle' | 'burning' | 'committed' | 'reverted'

/** The jobs a fuse does (`employment.jobs`). */
export const ConveyFuseJobs: readonly ConveyJob[] = Object.freeze(['progress', 'interrupt', 'warn', 'confirm', 'report'])

/** `detail` of `convey-fuse-start`, `convey-fuse-revert` and `convey-commit`. */
export interface ConveyFuseEventDetail {
  /** The act the fuse holds, or `null` for a fuse started without one. */
  readonly act: ConveyAct | null
  /** The fuse's whole length, in milliseconds. */
  readonly lengthMs: number
  /** What was left when the event fired: the whole length at start, 0 at commit. */
  readonly remainingMs: number
}

/**
 * How long a fuse burns for `act`: the residue-window table (`behavior.ghost-window`), by the
 * act's scope, whether or not the act has an inverse. Throws `ConveyViolationError` for a
 * reversible destruction, which belongs in `<convey-reversal>`, and for `windows` that are not
 * positive and strictly increasing with scope (the same check as `reversalWindowMillis`).
 */
export function fuseLengthMillis(act: ConveyAct, windows: ConveyReversalWindows = defaultReversalWindows): number {
  if (!ConveyAct.isAct(act)) throw new ConveyViolationError('fuseLengthMillis takes a ConveyAct.')
  rejectReversibleDestroy(act)
  const { detail, item, collection, everything } = windows
  if (!(detail > 0 && detail < item && item < collection && collection < everything)) {
    throw new ConveyViolationError(
      `Fuse lengths come from the reversal windows, which must be positive and longer for a larger scope: ${JSON.stringify(windows)}.`,
    )
  }
  return windows[act.scope]
}

function rejectReversibleDestroy(act: ConveyAct): void {
  if (act.consequence.kind === 'destroy' && act.inverse !== null) {
    throw new ConveyViolationError(
      `"${act.id}" is a reversible destruction: it leaves a residue in <convey-reversal> (behavior.ghost) and needs no fuse. ` +
        'A fuse holds back the commit of an act the world cannot take back (ConveyAct.destroyIrreversibly, send, ...).',
    )
  }
}

/** What the live region says, by verb. `label` is inserted lower-cased after the gerund. */
const PHRASES: Record<ConveyActVerb, { readonly doing: string; readonly done: string; readonly undone: string }> = {
  send: { doing: 'Sending', done: 'sent', undone: 'not sent' },
  destroy: { doing: 'Deleting', done: 'deleted', undone: 'not deleted' },
  create: { doing: 'Creating', done: 'created', undone: 'not created' },
  alter: { doing: 'Changing', done: 'changed', undone: 'not changed' },
  reveal: { doing: 'Showing', done: 'shown', undone: 'not shown' },
  enter: { doing: 'Opening', done: 'opened', undone: 'not opened' },
  return: { doing: 'Returning', done: 'returned', undone: 'not returned' },
  refuse: { doing: 'Refusing', done: 'refused', undone: 'not refused' },
  yield: { doing: 'Working', done: 'done', undone: 'cancelled' },
}

const GENERIC = { doing: 'Committing', done: 'done', undone: 'cancelled' }

function seconds(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${s} ${s === 1 ? 'second' : 'seconds'}`
}

/** The commit voice (`haptics.voices`): one short pulse. */
const COMMIT_PULSE_MS = 20

export class ConveyFuseElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['length-ms', 'label']
  }

  #shadow: ShadowRoot
  #frame: HTMLElement
  #rect: SVGRectElement
  #slot: HTMLSlotElement
  #status: HTMLElement
  #act: ConveyAct | null = null
  #state: ConveyFuseState = 'idle'
  #lengthMs = 0
  /** Burnt time banked before the current run (the burn pauses while focused). */
  #burnt = 0
  /** `Date.now()` when the current run started, or `undefined` while paused or not burning. */
  #runStart: number | undefined
  #commitTimer: ReturnType<typeof setTimeout> | undefined
  #tick: ReturnType<typeof setInterval> | undefined
  #burn: Animation | undefined
  #held = false
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #unsubscribePolicy: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: inline-block; position: relative; }
        :host([hidden]) { display: none; }
        .frame { position: relative; display: block; border-radius: inherit; }
        .frame:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
        .edge { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
        .edge rect { fill: none; stroke: currentColor; stroke-width: 2px; stroke-linecap: round; stroke-dasharray: 1 1; display: none; }
        :host([state="committed"]) .edge rect { stroke-width: 1px; stroke-linecap: butt; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="frame" part="frame">
        <slot></slot>
        <svg class="edge" part="edge" aria-hidden="true" focusable="false"><rect pathLength="1" x="0" y="0" width="100%" height="100%"></rect></svg>
      </div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#frame = this.#shadow.querySelector('.frame')!
    this.#rect = this.#shadow.querySelector('rect')!
    this.#slot = this.#shadow.querySelector('slot')!
    this.#status = this.#shadow.querySelector('.status')!

    // Capture phase on the host: a touch on anything inside the burning element reverts, and does
    // not also reach a control inside it. Once committed the element is dead: nothing inside it
    // that the fuse owns answers, and the content's own controls are the caller's to keep or drop.
    this.addEventListener(
      'click',
      (e) => {
        if (this.#state !== 'burning') return
        e.preventDefault()
        e.stopImmediatePropagation()
        this.revert()
      },
      true,
    )
    this.#frame.addEventListener('keydown', (e) => {
      if (this.#state !== 'burning' || e.target !== this.#frame) return
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault()
        this.revert()
      }
    })
    this.#frame.addEventListener('focusin', () => {
      this.#held = true
      this.#pause()
    })
    this.#frame.addEventListener('focusout', () => {
      this.#held = false
      this.#resume()
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['act'])
    this.#reflectState()
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyFuseJobs))
    })
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => {
      if (this.#state === 'burning' && this.#runStart !== undefined) this.#drawBurn()
    })
    if (this.#state === 'burning') this.#resume()
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    if (this.#state !== 'burning') return
    this.#pause()
    queueMicrotask(() => {
      if (this.isConnected || this.#state !== 'burning') return
      this.#commit()
    })
  }

  attributeChangedCallback(name: string): void {
    if (name === 'label' && this.#state === 'burning') this.#nameFrame()
  }

  /**
   * The act whose commit this fuse holds, or `null`. A reversible destruction throws
   * `ConveyViolationError` (it belongs in `<convey-reversal>`), as does anything that is not a
   * `ConveyAct`. Changing it does not restart a burning fuse.
   */
  get act(): ConveyAct | null {
    return this.#act
  }

  set act(value: ConveyAct | null) {
    if (value !== null && value !== undefined) {
      if (!ConveyAct.isAct(value)) {
        throw new ConveyViolationError('<convey-fuse>.act must be a ConveyAct made by one of its factories, or null.')
      }
      rejectReversibleDestroy(value)
    }
    this.#act = value ?? null
  }

  get state(): ConveyFuseState {
    return this.#state
  }

  /**
   * The fuse's length: `length-ms` when it is a positive number, otherwise `fuseLengthMillis(act)`,
   * otherwise the item window (10 s) for a fuse with no act.
   */
  get lengthMillis(): number {
    const raw = this.getAttribute('length-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    if (Number.isFinite(n) && n > 0) return n
    return this.#act !== null ? fuseLengthMillis(this.#act) : defaultReversalWindows.item
  }

  /** What is left of the burn, in milliseconds: the whole length before it starts, 0 once it ends. */
  get remainingMillis(): number {
    if (this.#state === 'idle' || this.#state === 'reverted') return this.lengthMillis
    if (this.#state === 'committed') return 0
    const running = this.#runStart === undefined ? 0 : Date.now() - this.#runStart
    return Math.max(0, this.#lengthMs - this.#burnt - running)
  }

  /**
   * Lights the fuse: the act has settled on screen (the caller has drawn it) and its commit is
   * held for `lengthMillis`. `act`, when given, becomes the fuse's act first. Starting a fuse
   * that is already burning or has committed does nothing; a reverted fuse can be lit again.
   */
  start(act?: ConveyAct | null): void {
    if (act !== undefined) this.act = act
    if (this.#state === 'burning' || this.#state === 'committed') return
    this.#lengthMs = this.lengthMillis
    this.#burnt = 0
    this.#state = 'burning'
    this.#reflectState()
    this.#frame.tabIndex = 0
    this.#frame.setAttribute('role', 'button')
    this.#rect.style.display = 'block'
    this.#rect.style.opacity = ''
    this.#rect.style.strokeDashoffset = '0'
    this.#fitRadius()
    this.#nameFrame()
    const phrase = this.#phrase()
    this.#status.textContent = `${phrase.doing}${this.#labelText()} in ${seconds(this.#lengthMs)}`
    this.#emit('convey-fuse-start', this.#lengthMs)
    if (this.isConnected && !this.#held) this.#resume()
  }

  /**
   * Puts the fire out: no commit will happen. Fires `convey-fuse-revert` so the caller sends the
   * consequence back. Does nothing unless the fuse is burning.
   */
  revert(): void {
    if (this.#state !== 'burning') return
    this.#pause()
    const remaining = this.#lengthMs - this.#burnt
    const burntFraction = this.#burntFraction()
    this.#state = 'reverted'
    this.#reflectState()
    this.#release()
    const phrase = this.#phrase()
    this.#status.textContent = `${this.#subject()} ${phrase.undone}`
    // The unburnt length travels back to whole (the return verb's meaning), then the edge goes.
    const back = safeAnimate(
      this.#rect,
      [{ strokeDashoffset: String(-burntFraction) }, { strokeDashoffset: '0' }],
      { ...this.#timing('navigate'), fill: 'forwards' },
    )
    const hide = () => {
      if (this.#state === 'reverted') this.#rect.style.display = 'none'
    }
    if (back === undefined) hide()
    else back.finished.then(hide, hide)
    this.#emit('convey-fuse-revert', remaining)
  }

  #commit(): void {
    if (this.#state !== 'burning') return
    this.#pause()
    this.#state = 'committed'
    this.#reflectState()
    this.#release()
    const phrase = this.#phrase()
    this.#status.textContent = `${this.#subject()} ${phrase.done}`
    // The seal: one closed hairline, drawn closing.
    this.#rect.style.display = 'block'
    safeAnimate(this.#rect, [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
      ...this.#timing('confirm'),
      fill: 'forwards',
    })
    if (ConveyMotionPolicy.current !== 'rest' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(COMMIT_PULSE_MS)
      } catch {
        // No hardware, or not allowed without a gesture: the commit stands without its voice.
      }
    }
    this.#emit('convey-commit', 0)
  }

  /** The element stops being a control: no role, no tab stop, no name. */
  #release(): void {
    if (this.#shadow.activeElement === this.#frame) this.#frame.blur()
    this.#frame.removeAttribute('tabindex')
    this.#frame.removeAttribute('role')
    this.#frame.removeAttribute('aria-label')
  }

  #pause(): void {
    if (this.#runStart !== undefined) this.#burnt += Date.now() - this.#runStart
    this.#runStart = undefined
    if (this.#commitTimer !== undefined) clearTimeout(this.#commitTimer)
    if (this.#tick !== undefined) clearInterval(this.#tick)
    this.#commitTimer = undefined
    this.#tick = undefined
    this.#burn?.cancel()
    this.#burn = undefined
    if (this.#state === 'burning') this.#rect.style.strokeDashoffset = String(-this.#burntFraction())
  }

  #resume(): void {
    if (this.#state !== 'burning' || this.#held || this.#runStart !== undefined || !this.isConnected) return
    this.#runStart = Date.now()
    const remaining = Math.max(0, this.#lengthMs - this.#burnt)
    this.#commitTimer = setTimeout(() => this.#commit(), remaining)
    this.#tick = setInterval(() => this.#onSecond(), 1000)
    this.#drawBurn()
  }

  /** Draws the burn from where it is now: continuous under `full`, stepped otherwise. */
  #drawBurn(): void {
    this.#burn?.cancel()
    this.#burn = undefined
    const from = this.#burntFraction()
    this.#rect.style.strokeDashoffset = String(-this.#steppedFraction())
    if (ConveyMotionPolicy.current !== 'full') return
    const remaining = this.remainingMillis
    if (remaining <= 0) return
    this.#burn = safeAnimate(this.#rect, [{ strokeDashoffset: String(-from) }, { strokeDashoffset: '-1' }], {
      duration: remaining,
      easing: 'linear',
    })
  }

  #onSecond(): void {
    this.#nameFrame()
    if (this.#burn === undefined) this.#rect.style.strokeDashoffset = String(-this.#steppedFraction())
  }

  /** The burnt fraction of the length, 0 to 1, now. */
  #burntFraction(): number {
    if (this.#lengthMs <= 0) return 0
    return Math.min(1, Math.max(0, (this.#lengthMs - this.remainingMillis) / this.#lengthMs))
  }

  /** The burnt fraction at the last whole second: what a stepped edge shows. */
  #steppedFraction(): number {
    if (this.#lengthMs <= 0) return 0
    const remaining = Math.ceil(this.remainingMillis / 1000) * 1000
    return Math.min(1, Math.max(0, (this.#lengthMs - Math.min(this.#lengthMs, remaining)) / this.#lengthMs))
  }

  #timing(meaning: 'navigate' | 'confirm'): { duration: number; easing: string } {
    const { durationMs, easing } = toCss(grammarOf(this).get(meaning))
    return { duration: durationMs, easing }
  }

  #fitRadius(): void {
    const first = this.#slot.assignedElements({ flatten: true })[0]
    if (first === undefined || typeof getComputedStyle !== 'function') return
    const radius = Number.parseFloat(getComputedStyle(first).borderTopLeftRadius)
    this.#rect.setAttribute('rx', String(Number.isFinite(radius) ? radius : 0))
  }

  #phrase(): { doing: string; done: string; undone: string } {
    return this.#act === null ? GENERIC : PHRASES[this.#act.verb]
  }

  #labelText(): string {
    const label = this.getAttribute('label')
    return label === null || label.trim() === '' ? '' : ` ${label.trim().toLowerCase()}`
  }

  /** "Message" for a labelled fuse, else the gerund's object-less form ("Sending" -> "Send"). */
  #subject(): string {
    const label = this.getAttribute('label')
    if (label !== null && label.trim() !== '') {
      const l = label.trim()
      return l[0]!.toUpperCase() + l.slice(1)
    }
    return 'Action'
  }

  #nameFrame(): void {
    if (this.#state !== 'burning') return
    const doing = this.#phrase().doing.toLowerCase()
    this.#frame.setAttribute('aria-label', `Cancel ${doing}${this.#labelText()}, ${seconds(this.remainingMillis)} left`)
  }

  #reflectState(): void {
    if (this.getAttribute('state') !== this.#state) this.setAttribute('state', this.#state)
  }

  #emit(type: string, remainingMs: number): void {
    const detail: ConveyFuseEventDetail = { act: this.#act, lengthMs: this.#lengthMs, remainingMs }
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }
}

/** The nearest enclosing `<convey-fuse>` of `el`, crossing shadow roots, or `null`. */
export function nearestFuse(el: Element): ConveyFuseElement | null {
  return composedClosest(el, 'convey-fuse') as ConveyFuseElement | null
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-fuse')) {
  customElements.define('convey-fuse', ConveyFuseElement)
}
