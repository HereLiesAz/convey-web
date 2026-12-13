import { ConveyGrammar } from './grammar.js'
import { ConveyState, refuseMillis, yieldPeriodMillis } from './state.js'
import { ConveyMotion, ConveyMotionPolicy, animateChange, safeAnimate, toCss, type AnimationSpec } from './tokens/motion.js'

/**
 * The engine the nine states run on: the web port of convey's `conveyStateMotion`
 * (`foundation/ConveyStateMotion.kt`). Apply it to an element and the element moves the way its
 * state says, using only the grammar's declared meanings:
 *
 * | State | Motion | Meaning |
 * |---|---|---|
 * | `pressed` | squeezes to 96% | `confirm` |
 * | `blocked` | leans 10px toward its gate | `morph` |
 * | `yielding` | compresses to 97% and fills in place (`applyYieldFill`) | `yield` |
 * | `refused` | one shake, then rests | `refuse` |
 * | `settled` | one overshoot to 106%, then rests | `confirm` |
 *
 * `rest`, `selected`, `focused` and `residue` have no engine motion of their own: what they look
 * like (a fill, a ring, a collapse) belongs to the element, since only it knows what is being
 * filled, ringed or collapsed.
 *
 * Motion goes through the existing policy, exactly like `<convey-yield>` and the reversal code:
 * every animation is `safeAnimate`/`animateChange`, so under `prefers-reduced-motion` (the `rest`
 * level) nothing plays and every change still lands (a blocked element still leans, instantly; the
 * shake and the overshoot do not play at all; a yielding fill rests half-opaque instead of looping).
 *
 * The lean and the squeeze are written to the individual `translate` and `scale` properties, not
 * `transform`, so they never fight an element's own `transform`; the shake is additive over them.
 */

/** How far a blocked element leans toward its gate, in CSS pixels (convey: 10.dp). */
export const BLOCKED_LEAN_PX = 10

/** The refuse shake's amplitude, in CSS pixels (convey: `RefuseShakeAmplitude` = 6.dp). */
export const REFUSE_SHAKE_AMPLITUDE_PX = 6

/** The scale a pressed element squeezes to. */
export const PRESSED_SCALE = 0.96

/** The scale a settled element overshoots to before returning to 1. */
export const SETTLED_OVERSHOOT_SCALE = 1.06

/** The scale a yielding element compresses to (the same 0.97 `conveyYield` uses). */
export const YIELDING_SCALE = 0.97

/** Compose's `FastOutSlowInEasing`, which its default `tween(millis)` uses for each shake step. */
const SHAKE_STEP_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)'

/**
 * Splits `total` milliseconds by `percents` so the parts add up to exactly `total`: each step ends
 * at its cumulative share, rounded half up, so rounding never adds or loses time. A part may be 0
 * (a very short `refuse`), and that step is a snap. Convey's `refuseShakeDurations`.
 */
export function refuseShakeDurations(total: number, percents: readonly number[]): number[] {
  let cumulative = 0
  let spent = 0
  return percents.map((percent, i) => {
    cumulative += percent
    const end = i === percents.length - 1 ? total : Math.trunc((total * cumulative + 50) / 100)
    const part = end - spent
    spent = end
    return part
  })
}

/**
 * The Refuse shake's keyframes for `amplitude`: each target offset and its share (percent) of the
 * `refuse` duration: left, right, back past the centre, home, at 20/30/25/25 %. Convey's
 * `refuseShakeSteps`.
 */
export function refuseShakeSteps(amplitude: number): ReadonlyArray<readonly [offset: number, percent: number]> {
  return [
    [-amplitude, 20],
    [amplitude, 30],
    [-amplitude / 2, 25],
    [0, 25],
  ]
}

/**
 * The shake as Web Animations keyframes over `translate`, for a `totalMs` shake: offsets are the
 * cumulative `refuseShakeDurations`, so a zero-length step is a jump, and every step eases with
 * Compose's default tween easing. Empty when `totalMs` is not positive (a snap `refuse` plays nothing).
 */
export function refuseShakeKeyframes(amplitude: number, totalMs: number): Keyframe[] {
  const total = Math.trunc(totalMs)
  if (total <= 0) return []
  const steps = refuseShakeSteps(amplitude)
  const durations = refuseShakeDurations(total, steps.map(([, percent]) => percent))
  const frames: Keyframe[] = [{ translate: '0px 0px', offset: 0, easing: SHAKE_STEP_EASING }]
  let elapsed = 0
  steps.forEach(([offset], i) => {
    elapsed += durations[i]!
    frames.push({ translate: `${offset}px 0px`, offset: elapsed / total, easing: SHAKE_STEP_EASING })
  })
  return frames
}

/** The scale an element at `state` rests at (settled's overshoot is a move, not a resting scale). */
export function stateScale(state: ConveyState): number {
  if (state === ConveyState.Pressed) return PRESSED_SCALE
  if (state === ConveyState.Yielding) return YIELDING_SCALE
  return 1
}

/** The lean (signed px along x) of an element at `state`: `lean * sign` while blocked, else 0. */
export function stateLean(state: ConveyState, lean: number = BLOCKED_LEAN_PX, sign: 1 | -1 = 1): number {
  return state === ConveyState.Blocked ? lean * sign : 0
}

/** `grammar`'s spec for any meaning it has, else the default grammar's (a library meaning must never throw). */
function meaning(grammar: ConveyGrammar, name: string): AnimationSpec {
  return grammar.has(name) ? grammar.get(name) : ConveyGrammar.Default.get(name)
}

type GrammarSource = ConveyGrammar | (() => ConveyGrammar)

/** `spec` as Web Animations timing options. */
function timingOf(spec: AnimationSpec): { duration: number; easing: string } {
  const { durationMs, easing } = toCss(spec)
  return { duration: durationMs, easing }
}

const read = (source: GrammarSource | undefined): ConveyGrammar =>
  typeof source === 'function' ? source() : (source ?? ConveyGrammar.Default)

export interface ConveyStateMotionOptions {
  /** How far a blocked element leans, in px. Default 10. */
  lean?: number | undefined
  /**
   * Which way "toward the gate" is. `end` (default) leans toward the inline end (right in a
   * left-to-right page, left in a right-to-left one); `start` the other way.
   */
  leanToward?: 'start' | 'end'
  /**
   * The element that fills in place while yielding (see `applyYieldFill`). It must sit inside a box
   * that clips to the element's shape. Absent: the element compresses but nothing fills.
   */
  fill?: HTMLElement | null
  /** The fill colour (any CSS colour). Default: the content colour at a quarter strength. */
  fillColor?: string
  /** The grammar to read, or a function returning it (so a `<convey-system>` change is seen). */
  grammar?: GrammarSource
}

export interface ConveyStateMotionHandle {
  /** Moves the element to `state`'s look and motion. The same state twice is a no-op. */
  update(state: ConveyState): void
  /** Resolves when the shake or overshoot now in flight has finished (at once when none is). */
  finished(): Promise<void>
  /** Stops everything and clears the inline `translate`/`scale` this wrote. */
  destroy(): void
}

/**
 * Applies the state engine to `el` and returns its handle. `update(state)` is the one call: it
 * leans, squeezes, shakes, overshoots and fills as `state` says.
 */
export function applyStateMotion(
  el: HTMLElement,
  initial: ConveyState,
  options: ConveyStateMotionOptions = {},
): ConveyStateMotionHandle {
  let state: ConveyState | undefined
  let shake: Animation | undefined
  let move: Promise<void> = Promise.resolve()
  let token = 0
  let destroyed = false

  const lean = options.lean ?? BLOCKED_LEAN_PX
  const sign = (): 1 | -1 => {
    const rtl = typeof getComputedStyle === 'function' && getComputedStyle(el).direction === 'rtl'
    return (options.leanToward ?? 'end') === 'end' ? (rtl ? -1 : 1) : rtl ? 1 : -1
  }
  const timing = (name: string) => timingOf(meaning(read(options.grammar), name))

  const settleOvershoot = async (mine: number): Promise<void> => {
    // Two confirm springs: up to the overshoot, then home. Under `rest` nothing plays and it lands at 1.
    const up = animateChange(el, ['scale'], () => (el.style.scale = String(SETTLED_OVERSHOOT_SCALE)), timing('confirm'))
    await up?.finished.catch(() => undefined)
    if (mine !== token || destroyed) return
    const down = animateChange(el, ['scale'], () => (el.style.scale = ''), timing('confirm'))
    await down?.finished.catch(() => undefined)
  }

  const update = (next: ConveyState): void => {
    if (destroyed || next === state) return
    const previous = state
    state = next
    const mine = ++token

    if (previous === ConveyState.Refused || next !== ConveyState.Refused) {
      shake?.cancel()
      shake = undefined
    }

    // Lean: toward the gate while blocked, home otherwise, on `morph`.
    const x = stateLean(next, lean, sign())
    animateChange(el, ['translate'], () => (el.style.translate = x === 0 ? '' : `${x}px 0px`), timing('morph'))

    // Squeeze, overshoot or compress, on `confirm` (the compress on `yield`'s own 150 ms, as conveyYield does).
    if (next === ConveyState.Settled) {
      // Under `rest` nothing plays, so there is no overshoot to make: it lands at 1 directly.
      if (ConveyMotionPolicy.current === 'rest') el.style.scale = ''
      else move = settleOvershoot(mine)
    } else {
      const scale = stateScale(next)
      const t = next === ConveyState.Yielding ? { duration: 150, easing: 'ease-out' } : timing('confirm')
      animateChange(el, ['scale'], () => (el.style.scale = scale === 1 ? '' : String(scale)), t)
    }

    if (next === ConveyState.Refused) {
      const frames = refuseShakeKeyframes(REFUSE_SHAKE_AMPLITUDE_PX, refuseMillis(read(options.grammar)))
      if (frames.length > 0) {
        shake = safeAnimate(el, frames, { duration: refuseMillis(read(options.grammar)), composite: 'add' })
        if (shake) move = shake.finished.then(() => undefined, () => undefined)
      }
    }

    if (options.fill) applyYieldFill(options.fill, next === ConveyState.Yielding, read(options.grammar), options.fillColor)
  }

  const unsubscribe = ConveyMotionPolicy.subscribe(() => {
    if (options.fill && state === ConveyState.Yielding) applyYieldFill(options.fill, true, read(options.grammar), options.fillColor)
  })

  update(initial)

  return {
    update,
    finished: () => move,
    destroy() {
      if (destroyed) return
      destroyed = true
      token++
      unsubscribe()
      shake?.cancel()
      el.style.translate = ''
      el.style.scale = ''
      if (options.fill) applyYieldFill(options.fill, false, read(options.grammar), undefined, false)
    },
  }
}

// ---------------------------------------------------------------------------------------------
// The yield fill and the in-place pulse
// ---------------------------------------------------------------------------------------------

/** The fill when none is given: the content colour at a quarter strength (as `<convey-yield>`). */
const YIELD_WASH = 'color-mix(in srgb, currentColor 25%, transparent)'

/** What a yield fill rests at where it may not loop: half opacity, full width, a "working" tint. */
const YIELD_REST_OPACITY = '0.5'

const yieldLoops = new WeakMap<HTMLElement, Animation>()

/**
 * Fills `fill` in place while `active` (the `yield` motion): anchored at the trailing edge, its
 * width loops 0 to 100 % and back every `yield` period, on that meaning's easing. Where the policy
 * lets nothing loop (`rest`, or after the single pass `economy` allows) it rests full-width at half
 * opacity, a tint that claims no fraction done. Inactive, it recedes to nothing. `fill` must be an
 * absolutely positioned child of a box that clips to the element's shape; this sets only `width`,
 * `opacity` and `background-color` on it.
 */
export function applyYieldFill(
  fill: HTMLElement,
  active: boolean,
  grammar: ConveyGrammar,
  color?: string,
  animate = true,
): void {
  yieldLoops.get(fill)?.cancel()
  yieldLoops.delete(fill)

  if (!active) {
    fill.style.opacity = ''
    animateChange(fill, ['width'], () => (fill.style.width = '0px'), { duration: 200, easing: 'ease-out', animate })
    return
  }

  fill.style.backgroundColor = color ?? YIELD_WASH
  const rest = (): void => {
    fill.style.width = '100%'
    fill.style.opacity = YIELD_REST_OPACITY
  }
  fill.style.opacity = ''
  fill.style.width = '0px'
  const spec = meaning(grammar, 'yield')
  const easing = spec.kind === 'snap' ? ConveyMotion.Easing.Standard : toCss(spec).easing
  const half = Math.max(1, Math.floor(yieldPeriodMillis(grammar) / 2))
  const loop = safeAnimate(fill, [{ width: '0%' }, { width: '100%' }], {
    duration: half,
    easing,
    iterations: Infinity,
    direction: 'alternate',
  })
  if (loop === undefined) {
    rest()
    return
  }
  yieldLoops.set(fill, loop)
  loop.addEventListener('finish', () => {
    if (yieldLoops.get(fill) === loop) rest()
  })
}

/** The lowest opacity the in-place pulse reaches (convey's `rememberInputYieldPulse`). */
export const INPUT_PULSE_LOW = 0.45

const pulses = new WeakMap<Element, Animation>()

/**
 * A pulse between 1 and `INPUT_PULSE_LOW` opacity while `active`, for the part of an element that
 * shows it is working in place (a field's bar, a slider's locked span). Its period is the grammar's
 * `yield` period and it uses that meaning's easing; inactive it rests at 1, and under reduced
 * motion (or a snap `yield`) it never pulses. Convey's `rememberInputYieldPulse`.
 */
export function applyInputYieldPulse(el: HTMLElement, active: boolean, grammar: ConveyGrammar): void {
  pulses.get(el)?.cancel()
  pulses.delete(el)
  el.style.opacity = ''
  const spec = meaning(grammar, 'yield')
  if (!active || spec.kind === 'snap') return
  const half = Math.max(1, Math.trunc(yieldPeriodMillis(grammar) / 2))
  const easing = spec.kind === 'tween' ? toCss(spec).easing : SHAKE_STEP_EASING
  const pulse = safeAnimate(el, [{ opacity: 1 }, { opacity: INPUT_PULSE_LOW }], {
    duration: half,
    easing,
    iterations: Infinity,
    direction: 'alternate',
  })
  if (pulse) pulses.set(el, pulse)
}

// ---------------------------------------------------------------------------------------------
// The focus ring
// ---------------------------------------------------------------------------------------------

/**
 * Whether the focus that `event` reports should show a ring: the host itself is `:focus-visible`,
 * or the element that really took focus (the first of the event's composed path, so one inside the
 * host's shadow root or among its children) is. A host whose only focus is an inner `<input>`,
 * `<button>` or spinbutton is `:focus` but never `:focus-visible` itself, so the host's own answer
 * alone would hide the ring for exactly the elements that need it.
 */
export function focusShowsRing(host: Element, event: Event): boolean {
  try {
    if (host.matches(':focus-visible')) return true
    const inner = event.composedPath()[0]
    return inner instanceof Element && inner !== host && inner.matches(':focus-visible')
  } catch {
    // No :focus-visible (an old engine): any focus counts.
    return true
  }
}

/**
 * Shows `ring` (an absolutely positioned, `inset: 0`, bordered, pointer-transparent child of
 * `host`, drawn inside its bounds so a parent's clip cannot cut it) while `host`, or anything
 * inside it (an inner control in its shadow root, or a child), has keyboard or switch focus
 * (`:focus-visible`), fading with `morph`: convey's `conveyFocusRing`. It listens to `focusin` and
 * `focusout`, so it follows focus into the shadow root, and keeps the ring while focus only moves
 * between two controls inside `host`. Returns the function that detaches it.
 */
export function attachFocusRing(host: HTMLElement, ring: HTMLElement, grammar?: GrammarSource): () => void {
  const show = (visible: boolean): void => {
    animateChange(ring, ['opacity'], () => (ring.style.opacity = visible ? '1' : '0'), timingOf(meaning(read(grammar), 'morph')))
  }
  const onFocus = (e: Event): void => show(focusShowsRing(host, e))
  const onBlur = (e: FocusEvent): void => {
    const next = e.relatedTarget
    // Focus moving between two controls inside the host keeps the ring: the next focusin decides.
    if (next instanceof Node && host.contains(next)) return
    show(false)
  }
  ring.style.opacity = '0'
  host.addEventListener('focusin', onFocus)
  host.addEventListener('focusout', onBlur)
  return () => {
    host.removeEventListener('focusin', onFocus)
    host.removeEventListener('focusout', onBlur)
  }
}
