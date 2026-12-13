/*
 * Shared helpers for the invention elements (parity tranche C: ledger, checkpoint, staging, seal,
 * receipt, sweep, pleat, bench, return-pin, baton, thread, lens, shortlist, tradeoff, delta,
 * horizon-line, strata, margin, fidelity, scope, graft, nucleation, burn, chemistry, sieve, tug,
 * prose, attention grid, topographical layout). This is the web counterpart of convey's
 * `foundation/ConveyInventionSupport.kt`: the helpers those elements share. Not exported from
 * `index.ts`.
 */
import { whenContextReady, grammarOf } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { toCss, safeAnimate, ConveyMotionPolicy } from './tokens/motion.js'
import { librarySpec } from './grammar.js'
import type { ConveyGrammar } from './grammar.js'

/** Kotlin `Float` arithmetic: every intermediate is rounded to 32 bits, so the numbers match. */
export const f32 = Math.fround

/** Kotlin `Float.roundToInt()` (ties toward positive infinity, as `Math.round`). */
export const roundToInt = (n: number): number => Math.round(n) || 0

/** `color` at `percent` % opacity (Compose `color.copy(alpha = percent / 100)`). */
export function alpha(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

/**
 * Registers `jobs` for `el` with the nearest `<convey-system>`'s employment registry once its
 * context is ready; returns the release (cancels a pending registration and unregisters).
 */
export function employ(el: Element, jobs: readonly ConveyJob[]): () => void {
  let registry: ConveyEmploymentRegistry | undefined
  const cancel = whenContextReady(el, () => {
    registry = nearestEmploymentRegistry(el)
    registry?.register(el, new Set(jobs))
  })
  return () => {
    cancel()
    registry?.unregister(el)
    registry = undefined
  }
}

/** A tiny subscribable: `onChange(listener)` returns the unsubscribe function. */
export class Emitter {
  #listeners = new Set<() => void>()
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  protected notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

/** Visually hidden but announced, as an inline `style` string (the c3/c5 elements' variant). */
export const SR_ONLY =
  'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;'

/**
 * Visually hidden but announced, as stylesheet declarations (`clip-path` variant: the live-region
 * rule of the C1/C2/C4 elements). Kept apart from {@link SR_ONLY}, whose inline string also resets
 * margin, border and padding and clips with `clip`.
 */
export const VISUALLY_HIDDEN_CSS =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'

/** A grammar meaning as WAAPI timing for the nearest `<convey-system>`. */
export function meaningTiming(el: Element, meaning: string): { duration: number; easing: string } {
  const { durationMs, easing } = toCss(grammarOf(el).get(meaning))
  return { duration: durationMs, easing }
}

/**
 * Compose's `AnimatedVisibility(expandVertically / shrinkVertically)` for a block that toggles
 * `hidden`: opens by growing from 0 to its height, closes by shrinking back and then hiding.
 * Under `rest` (or no WAAPI) it just toggles. Returns the running animation, if any.
 */
export function setExpanded(
  el: HTMLElement,
  open: boolean,
  timing: { duration: number; easing: string },
  previous?: Animation,
): Animation | undefined {
  previous?.cancel()
  if (open) {
    el.hidden = false
    const height = el.scrollHeight
    const anim = safeAnimate(el, [{ height: '0px', overflow: 'hidden' }, { height: `${height}px`, overflow: 'hidden' }], timing)
    return anim
  }
  if (el.hidden) return undefined
  const height = el.getBoundingClientRect().height
  const anim = safeAnimate(el, [{ height: `${height}px`, overflow: 'hidden' }, { height: '0px', overflow: 'hidden' }], timing)
  if (anim === undefined) {
    el.hidden = true
    return undefined
  }
  const done = () => {
    if (anim.playState === 'finished') el.hidden = true
  }
  anim.addEventListener('finish', done)
  return anim
}

/**
 * The swing Refuse shake as a horizontal offset in px at progress `t` (0 to 1) of the grammar's
 * `refuse` meaning: three decaying swings of `amplitudePx`, ending at rest (convey's
 * `conveyRefuseShakeOffset`). Used by the interaction elements (sieve, prose, chemistry); the
 * state engine's `refuseShakeSteps` is the 20/30/25/25 step shake.
 */
export function refuseShakeOffset(t: number, amplitudePx: number): number {
  const p = f32(Math.min(1, Math.max(0, t)))
  return f32(f32(f32(Math.sin(f32(f32(p * 3) * 2) * Math.PI)) * amplitudePx) * f32(1 - p))
}

/** The swing shake sampled into `samples` evenly spaced WAAPI keyframes (the first and last at rest). */
export function refuseShakeKeyframes(amplitudePx: number, samples = 24): Keyframe[] {
  const frames: Keyframe[] = []
  for (let i = 0; i <= samples; i++) {
    const offset = refuseShakeOffset(i / samples, amplitudePx)
    frames.push({ offset: i / samples, transform: `translateX(${Math.abs(offset) < 1e-6 ? 0 : offset}px)` })
  }
  return frames
}

/**
 * Plays one swing Refuse shake on `el`, timed by `grammar`'s `refuse` meaning, as convey's
 * `Animatable.playRefuseShake`. Nothing plays at the `rest` motion level (convey checks the
 * policy before calling it), and the promise resolves when the shake ends.
 */
export async function playRefuse(el: Element, grammar: ConveyGrammar, amplitudePx: number): Promise<void> {
  if (ConveyMotionPolicy.current === 'rest') return
  const { durationMs, easing } = toCss(librarySpec(grammar, 'refuse'))
  const shake = safeAnimate(el, refuseShakeKeyframes(amplitudePx), { duration: durationMs, easing })
  await shake?.finished.catch(() => undefined)
}
