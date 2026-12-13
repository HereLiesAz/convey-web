import { grammarOf } from './context.js'
import { ConveyGrammar } from './grammar.js'
import { ConveyState, acceptsAct } from './state.js'
import { ConveyMotionPolicy, safeAnimate, toCss, type AnimationSpec } from './tokens/motion.js'

/**
 * What the overlay elements (notice, sheet, menu, disclosure) share: convey's `conveyPressedMotionState`
 * and `conveyStaggerProgress` (the "shared by ConveySheet and ConveyMenu" block of
 * `ConveyDisclosure.kt`), and the progress property they animate on.
 */

/** A press squeezes an element that would accept it; every other state is rendered as given. */
export function conveyPressedMotionState(state: ConveyState, pressed: boolean): ConveyState {
  return pressed && acceptsAct(state) && state !== ConveyState.Pressed ? ConveyState.Pressed : state
}

/**
 * Maps one overall progress onto the progress of item `index` of `count`, so items arrive one after
 * another on a single animation instead of on timers (and so the stagger follows the grammar's speed
 * and collapses under reduced motion for free). The first item starts at once, the last starts
 * `share` of the way in, and everyone is done when the overall progress is. A spring's overshoot
 * (overall above 1) is passed on to every item; below 0 is clamped. Convey's `conveyStaggerProgress`.
 */
export function conveyStaggerProgress(overall: number, index: number, count: number, share = 0.45): number {
  if (count <= 1) return Math.max(overall, 0)
  const s = Math.min(Math.max(share, 0), 0.9)
  const start = (s * Math.min(Math.max(index, 0), count - 1)) / (count - 1)
  const t = (overall - start) / (1 - s)
  return t <= 1 ? Math.max(t, 0) : 1 + Math.max(overall - 1, 0)
}

/**
 * The two numbers `conveyStaggerProgress` is made of, for CSS to compute it from one animated
 * progress (`staggerCss`): where item `index` starts and how much of the overall progress it spans.
 */
export function conveyStaggerTerms(index: number, count: number, share = 0.45): { start: number; span: number } {
  if (count <= 1) return { start: 0, span: 1 }
  const s = Math.min(Math.max(share, 0), 0.9)
  return { start: (s * Math.min(Math.max(index, 0), count - 1)) / (count - 1), span: 1 - s }
}

/**
 * `conveyStaggerProgress` as a CSS `calc()` over the custom properties `progress`, `start` and `span`
 * (all unitless numbers): `clamp(0, (p - start) / span, 1) + max(0, p - 1)`. It is the same function:
 * for `p <= 1` the second term is 0, and for `p > 1` the first is already clamped to 1.
 */
export function staggerCss(progress: string, start: string, span: string): string {
  return `calc(clamp(0, (var(${progress}) - var(${start}, 0)) / var(${span}, 1), 1) + max(0, var(${progress}) - 1))`
}

// ---------------------------------------------------------------------------------------------
// Progress properties
// ---------------------------------------------------------------------------------------------

const registered = new Set<string>()

/** Registers `name` as an inheriting `<number>` custom property, so a Web Animation can interpolate it. */
export function registerProgress(...names: string[]): void {
  if (typeof CSS === 'undefined' || typeof CSS.registerProperty !== 'function') return
  for (const name of names) {
    if (registered.has(name)) continue
    registered.add(name)
    try {
      CSS.registerProperty({ name, syntax: '<number>', inherits: true, initialValue: '0' })
    } catch {
      // Already registered by another copy of the library.
    }
  }
}

const running = new WeakMap<Element, Map<string, Animation>>()

/** The value of progress property `name` on `el` as drawn right now (mid-animation included), or `undefined`. */
export function readProgress(el: Element, name: string): number | undefined {
  const n = Number.parseFloat(getComputedStyle(el).getPropertyValue(name))
  return Number.isFinite(n) ? n : undefined
}

/**
 * Moves progress property `name` on `el` to `target`: the inline value is the destination at once (so
 * the DOM is always truthful, and reduced motion lands there), and a Web Animation carries it there
 * from where it is drawn now on `spec`'s duration and curve. The grammar's springs overshoot, and
 * the property is a plain number, so the overshoot reaches whatever reads it. Returns the animation,
 * if one played; nothing plays under `rest`, without Web Animations, when `animate` is false or when
 * the value does not change.
 */
export function animateProgress(
  el: HTMLElement,
  name: string,
  target: number,
  spec: AnimationSpec,
  animate = true,
): Animation | undefined {
  registerProgress(name)
  const map = running.get(el) ?? new Map<string, Animation>()
  running.set(el, map)
  const from = readProgress(el, name)
  map.get(name)?.cancel()
  map.delete(name)
  el.style.setProperty(name, String(target))
  if (!animate || ConveyMotionPolicy.current === 'rest' || from === undefined || from === target) return undefined
  const { durationMs, easing } = toCss(spec)
  const anim = safeAnimate(el, [{ [name]: String(from) }, { [name]: String(target) }], { duration: durationMs, easing })
  if (anim) map.set(name, anim)
  return anim
}

/** Stops the animations `animateProgress` started on `el` (their inline destinations stay). */
export function cancelProgress(el: Element): void {
  for (const anim of running.get(el)?.values() ?? []) anim.cancel()
  running.delete(el)
}

/**
 * Reports the natural height of `content` to `target` as `--cv-natural` (px), so a box can show a
 * fraction of it (`height: calc(var(--cv-natural) * var(--room))`) without ever being measured by the
 * page: convey's `conveyRevealHeight`. Returns the function that stops it; without `ResizeObserver`
 * (jsdom) it reports `auto` once and `target` is left to size itself.
 */
export function observeNaturalHeight(content: HTMLElement, target: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') {
    target.setAttribute('data-natural', 'auto')
    return () => {}
  }
  target.removeAttribute('data-natural')
  const report = (): void => {
    target.style.setProperty('--cv-natural', `${content.offsetHeight}px`)
  }
  report()
  const observer = new ResizeObserver(report)
  observer.observe(content)
  return () => observer.disconnect()
}

/** The control height (px) convey's density gives: `Compact` 44, `Comfortable` 52, `Spacious` 64. */
export const ConveyDensityHeights = Object.freeze({ compact: 44, comfortable: 52, spacious: 64 })

/** The 48dp touch floor, in px. */
export const MIN_TOUCH_TARGET_PX = 48

/** The CSS for a control's drawn height: `--convey-control-height` (default 52px), never under 48px. */
export const CONTROL_HEIGHT_CSS = 'max(var(--convey-control-height, 52px), 48px)'

/** The nearest grammar's spec for `meaning`, else the default grammar's (a library meaning must never throw). */
export function meaningSpec(el: Element, meaning: string): AnimationSpec {
  const grammar = grammarOf(el)
  return grammar.has(meaning) ? grammar.get(meaning) : ConveyGrammar.Default.get(meaning)
}

