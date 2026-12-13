import { grammarOf, whenContextReady } from './context.js'
import { ConveyGrammar } from './grammar.js'
import { ConveyPracticeRegistry, decayed, nearestPracticeRegistry } from './practice.js'
import { ConveyMotionPolicy, safeAnimate, toCss, type AnimationSpec } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyState, type ConveyLabels } from './state.js'
import { ConveyStatefulElement } from './stateful.js'
import type { ConveyJob } from './employment.js'
import { upgradeProperty } from './upgrade.js'

/** The direction of the gesture a Tell teaches. "End" and "Start" follow the writing direction. */
export type ConveyTellGesture = 'swipe-end' | 'swipe-start' | 'swipe-down' | 'swipe-up'

/** Every gesture, in convey's declaration order. */
export const ConveyTellGestures: readonly ConveyTellGesture[] = Object.freeze(['swipe-end', 'swipe-start', 'swipe-down', 'swipe-up'])

/** The ghost finger's radius, in CSS pixels (convey: `TELL_DOT_RADIUS_DP`). */
export const TELL_DOT_RADIUS = 14

/** Gap between the content's edge and the ghost finger's start (convey: `TELL_DOT_INSET_DP`). */
export const TELL_DOT_INSET = 14

/** How far the content leans the way the gesture goes, at the peak of the pulse (convey: `TELL_NUDGE_DP`). */
export const TELL_NUDGE = 26

/** How long to wait after a real use before the tell plays again, in milliseconds. A pause, not an animation. */
export const TELL_REPLAY_DELAY_MS = 900

/** Fraction of the content's extent along the gesture that the ghost finger travels, at its farthest. */
export const TELL_TRAVEL_FRACTION = 0.667

const TELL_LANDS = 0.15
const TELL_PEAK = 0.7

/**
 * One instant of the pulse, for a progress in 0..1: `dotAlpha` the ghost finger's opacity,
 * `dotScale` its size relative to rest, `dotAdvance` how far along its path it is (0 at the start,
 * 1 at the end of the drag, a little past 1 while it fades out) and `nudge` how far the content
 * leans the gesture's way, 0 to 1.
 */
export interface TellFrame {
  readonly dotAlpha: number
  readonly dotScale: number
  readonly dotAdvance: number
  readonly nudge: number
}

/**
 * The pulse's keyframes, ported from the spec board as convey has them: the finger appears and
 * grows over the first 15%, drags until 70%, then fades out while drifting 10% farther; the content
 * leans in step with the drag and returns by the end. The shaping across the whole pulse is the
 * `tell` spec's own easing, applied to `progress` by whatever plays it.
 */
export function tellFrame(progress: number): TellFrame {
  const p = Math.min(1, Math.max(0, progress))
  if (p <= TELL_LANDS) {
    const t = p / TELL_LANDS
    return { dotAlpha: t, dotScale: 0.6 + 0.4 * t, dotAdvance: 0, nudge: 0 }
  }
  if (p <= TELL_PEAK) {
    const t = (p - TELL_LANDS) / (TELL_PEAK - TELL_LANDS)
    return { dotAlpha: 1, dotScale: 1, dotAdvance: t, nudge: t }
  }
  const t = (p - TELL_PEAK) / (1 - TELL_PEAK)
  return { dotAlpha: 1 - t, dotScale: 1, dotAdvance: 1 + 0.1 * t, nudge: 1 - t }
}

/**
 * The multiplier on the pulse's duration after `count` recorded uses: `rate^count`, so each use
 * makes the tell shorter, and `0` (never plays) once `count` reaches `silenceAfter`.
 * Throws unless `rate` is in (0, 1].
 */
export function tellDecay(count: number, rate = 0.75, silenceAfter = 3): number {
  if (!(rate > 0 && rate <= 1)) throw new RangeError(`tellDecay: rate must be in (0, 1], was ${rate}.`)
  return count >= silenceAfter ? 0 : Math.pow(rate, Math.max(0, count))
}

/**
 * Whether the pulse should play: only in a state that accepts the act and is not mid-press (rest,
 * focused, selected), while fewer than `silenceAfter` uses have been recorded, and not under a
 * snap (reduced motion), where a "pulse" would be a flash.
 */
export function tellShouldTeach(state: ConveyState, count: number, silenceAfter: number, snapped: boolean): boolean {
  return (
    !snapped &&
    count < silenceAfter &&
    (state === ConveyState.Rest || state === ConveyState.Focused || state === ConveyState.Selected)
  )
}

/** The unit direction (x, y) of `gesture` in screen space; "end" and "start" flip in right-to-left layouts. */
export function tellDirection(gesture: ConveyTellGesture, rtl: boolean): readonly [x: number, y: number] {
  const end = rtl ? -1 : 1
  switch (gesture) {
    case 'swipe-end':
      return [end, 0]
    case 'swipe-start':
      return [-end, 0]
    case 'swipe-down':
      return [0, 1]
    case 'swipe-up':
      return [0, -1]
  }
}

/**
 * Where the ghost finger's centre is, in the content's own pixels. It starts `inset` from the edge
 * the gesture leaves from, centred across the other axis, and has travelled
 * `advance * TELL_TRAVEL_FRACTION` of the extent along the gesture's axis.
 */
export function tellDotPosition(
  width: number,
  height: number,
  dirX: number,
  dirY: number,
  advance: number,
  inset: number,
): readonly [x: number, y: number] {
  const horizontal = dirX !== 0
  const extent = horizontal ? width : height
  const dir = horizontal ? dirX : dirY
  const start = dir > 0 ? inset : extent - inset
  const along = start + dir * advance * TELL_TRAVEL_FRACTION * extent
  return horizontal ? [along, height / 2] : [width / 2, along]
}

/**
 * The text published for `state`: the hint while teaching, the reason when blocked or refused
 * (refused prefers its own words), otherwise null.
 */
export function tellDescription(state: ConveyState, teaching: boolean, labels: ConveyLabels): string | null {
  switch (state) {
    case ConveyState.Blocked:
      return labels.blocked ?? null
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? null
    case ConveyState.Rest:
    case ConveyState.Focused:
    case ConveyState.Selected:
      return teaching ? (labels.rest ?? null) : null
    default:
      return null
  }
}

/** The jobs a Tell does (`employment.jobs`): Invite, Locate (derived), Confirm and Report (declared). */
export const ConveyTellJobs: readonly ConveyJob[] = Object.freeze(['invite', 'locate', 'confirm', 'report'])

/**
 * Teaches a gesture, then stops: the web port of convey's `ConveyTell`. This is the `tell` meaning
 * (*you can do this*) as a wrapper: a ghost finger drags across the content in the gesture's
 * direction while the content itself leans a little the same way, once, then once more. Each time
 * the gesture is genuinely used the tell is shorter, and after `silence-after` uses it never plays
 * again. It replaces the coach mark, the "swipe to archive" hint text that is there forever, and the
 * onboarding overlay.
 *
 * ```html
 * <convey-tell practice-key="inbox.swipeToArchive" gesture="swipe-end" labels='{"rest":"Swipe to archive"}'>
 *   <div class="row">Groceries</div>
 * </convey-tell>
 * <script>
 *   // Wherever the real gesture handler is, record one genuine use:
 *   tell.used()
 * </script>
 * ```
 *
 * It builds on the practice machinery rather than keeping its own count: the `ConveyPracticeRegistry`
 * (the nearest `<convey-system>`'s, else its own, or the `registry` property) remembers how often
 * `practice-key` was used, and the pulse is the grammar's `tell` spec shortened by `decayed`, the
 * same transform practice-decay uses elsewhere. The wrapper does not detect the gesture, because
 * its content owns it: call `used()` (or dispatch a bubbling `convey-tell-used` event from inside)
 * from the real handler, not from a render.
 *
 * Attributes: `practice-key` (default: this element; two with the same key share one count),
 * `gesture` (`swipe-end` default, `swipe-start`, `swipe-down`, `swipe-up`), `repeat-count` (how many
 * times the pulse plays each time it is due, default 2), `decay-rate` (each recorded use multiplies
 * the pulse's duration by this, default 0.75 so 1.0, 0.75, 0.56 of the full `tell` duration; in
 * (0, 1], else it throws), `silence-after` (the uses after which it never plays; 0 means never;
 * default 3), plus `state`, `labels` and `lean` from `ConveyStatefulElement`.
 *
 * The tell plays only while `state` is `rest`, `focused` or `selected` (the states that accept the
 * act), the practice count is below `silence-after`, and motion is not at the `rest` level (reduced
 * motion: nothing plays at all). A `blocked` gesture is not taught (it cannot be done yet): the
 * wrapper leans and, with `refused`, shakes, and `settled` gives the one overshoot that says the
 * gesture landed.
 *
 * Semantics: the tell is purely visual, so it publishes only text. While teaching, the wrapper's
 * `aria-description` is `labels.rest` (the hint, if any); while `blocked` or `refused` it is the
 * reason (`labels.blocked`, and for `refused` `labels.refused` first) and a refusal is announced in
 * the polite live region. Otherwise it adds nothing and the content keeps whatever semantics it
 * has; offer a non-gesture route to the act (a button) inside the content.
 */
export class ConveyTellElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'practice-key', 'gesture', 'repeat-count', 'decay-rate', 'silence-after']
  }

  static get bodyTemplate(): string {
    return '<div class="lean" part="lean"><slot></slot></div><div class="dot" part="dot" aria-hidden="true"></div>'
  }

  static get stylesheet(): string {
    return `
      .lean { display: block; }
      .dot {
        position: absolute; top: 0; left: 0; pointer-events: none; opacity: 0;
        width: ${TELL_DOT_RADIUS * 2}px; height: ${TELL_DOT_RADIUS * 2}px; border-radius: 50%;
        background: ${ConveyColorVar.Primary};
      }
    `
  }

  protected get jobs(): readonly ConveyJob[] {
    return ConveyTellJobs
  }

  #registry: ConveyPracticeRegistry | undefined
  #own = new ConveyPracticeRegistry()
  #started = false
  #teaching = false
  #run = 0
  #animations: Animation[] = []
  #unsubscribePolicy: (() => void) | undefined
  #cancelPending: (() => void) | undefined
  #onUsed = (): void => this.used()

  connectedCallback(): void {
    super.connectedCallback()
    upgradeProperty(this, 'registry')
    this.#started = true
    this.#validate()
    this.addEventListener('convey-tell-used', this.#onUsed)
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => this.refresh())
    this.#cancelPending = whenContextReady(this, () => this.refresh())
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#started = false
    this.removeEventListener('convey-tell-used', this.#onUsed)
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    this.#cancelPending?.()
    this.#cancelPending = undefined
    this.#stop()
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'decay-rate') this.#validate()
    if (name !== 'lean') this.refresh()
  }

  protected describe(): string | null {
    return tellDescription(this.state, this.#teaching, this.labels)
  }

  /** The registry uses are counted in: the property, else the nearest `<convey-system>`'s, else this element's own. */
  get registry(): ConveyPracticeRegistry {
    return this.#registry ?? nearestPracticeRegistry(this) ?? this.#own
  }

  set registry(value: ConveyPracticeRegistry) {
    this.#registry = value
    if (this.#started) this.refresh()
  }

  /** The key this gesture is counted under: `practice-key`, else this element. */
  get practiceKey(): unknown {
    return this.getAttribute('practice-key') ?? this
  }

  /** The uses recorded for this key so far. */
  get count(): number {
    return this.registry.operationCount(this.practiceKey)
  }

  /** Whether the tell is due to play (or playing) now. */
  get teaching(): boolean {
    return this.#teaching
  }

  get gesture(): ConveyTellGesture {
    const raw = this.getAttribute('gesture')
    return (ConveyTellGestures as readonly string[]).includes(raw ?? '') ? (raw as ConveyTellGesture) : 'swipe-end'
  }

  set gesture(value: ConveyTellGesture) {
    this.setAttribute('gesture', value)
  }

  get repeatCount(): number {
    return this.#int('repeat-count', 2)
  }

  get decayRate(): number {
    const raw = this.getAttribute('decay-rate')
    return raw === null ? 0.75 : Number.parseFloat(raw)
  }

  get silenceAfter(): number {
    return this.#int('silence-after', 3)
  }

  /** Records one genuine use of the gesture (call it from the real handler) and re-evaluates the tell. */
  used(): void {
    this.registry.recordOperation(this.practiceKey)
    if (this.#started) this.refresh()
  }

  #int(name: string, fallback: number): number {
    const raw = this.getAttribute(name)
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : fallback
  }

  #validate(): void {
    const rate = this.decayRate
    if (!(rate > 0 && rate <= 1)) throw new RangeError(`<convey-tell>: decay-rate must be in (0, 1], was ${this.getAttribute('decay-rate')}.`)
  }

  #spec(): AnimationSpec {
    const grammar = grammarOf(this)
    return grammar.has('tell') ? grammar.get('tell') : ConveyGrammar.Default.get('tell')
  }

  #stop(): void {
    this.#run++
    for (const a of this.#animations) a.cancel()
    this.#animations = []
  }

  /**
   * Decides again whether the tell is due, republishes the description and (re)starts the pulse.
   * Called for you on every change this element can see; call it after changing the registry's
   * count yourself (`registry.seed(...)`).
   */
  refresh(): void {
    if (!this.#started) return
    this.#stop()
    const mine = this.#run
    const spec = this.#spec()
    const count = this.count
    const snapped = ConveyMotionPolicy.current === 'rest' || spec.kind === 'snap'
    const teaching = tellShouldTeach(this.state, count, this.silenceAfter, snapped)
    this.#teaching = teaching
    this.publishSemantics()
    if (!teaching) return
    void this.#teach(mine, count, spec)
  }

  async #teach(mine: number, count: number, spec: AnimationSpec): Promise<void> {
    // After a real use, give the result a moment to be seen before teaching again.
    if (count > 0) await new Promise<void>((resolve) => setTimeout(resolve, TELL_REPLAY_DELAY_MS))
    if (mine !== this.#run) return
    const decay = tellDecay(count, this.decayRate, this.silenceAfter)
    const { durationMs, easing } = toCss(decayed(spec, decay))
    for (let i = 0; i < Math.max(0, this.repeatCount); i++) {
      if (mine !== this.#run || !this.isConnected) return
      const played = this.#pulse(durationMs, easing)
      await Promise.all(played.map((a) => a.finished.catch(() => undefined)))
    }
  }

  /** Plays one pulse: the ghost finger and the lean, on the same easing. */
  #pulse(duration: number, easing: string): Animation[] {
    const dot = this.shadowRoot!.querySelector('.dot') as HTMLElement
    const lean = this.shadowRoot!.querySelector('.lean') as HTMLElement
    const rtl = getComputedStyle(this).direction === 'rtl'
    const [dirX, dirY] = tellDirection(this.gesture, rtl)
    const box = this.getBoundingClientRect()
    const inset = TELL_DOT_INSET + TELL_DOT_RADIUS
    const at = (offset: number): { dot: Keyframe; lean: Keyframe } => {
      const frame = tellFrame(offset)
      const [cx, cy] = tellDotPosition(box.width, box.height, dirX, dirY, frame.dotAdvance, inset)
      return {
        dot: {
          offset,
          opacity: frame.dotAlpha,
          transform: `translate(${cx - TELL_DOT_RADIUS}px, ${cy - TELL_DOT_RADIUS}px) scale(${frame.dotScale})`,
        },
        lean: { offset, translate: `${frame.nudge * TELL_NUDGE * dirX}px ${frame.nudge * TELL_NUDGE * dirY}px` },
      }
    }
    // The pulse is piecewise linear in progress, so its four breakpoints are exact keyframes.
    const frames = [0, TELL_LANDS, TELL_PEAK, 1].map(at)
    const played = [
      safeAnimate(dot, frames.map((f) => f.dot), { duration, easing }),
      safeAnimate(lean, frames.map((f) => f.lean), { duration, easing }),
    ].filter((a): a is Animation => a !== undefined)
    this.#animations.push(...played)
    return played
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-tell')) {
  customElements.define('convey-tell', ConveyTellElement)
}
