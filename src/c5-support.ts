import { whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyMotionPolicy, safeAnimate, toCss } from './tokens/motion.js'
import { librarySpec } from './grammar.js'
import type { ConveyGrammar } from './grammar.js'

/*
 * Private helpers for the interaction elements of parity group C5 (chemistry, sieve, tug, prose,
 * attention grid, topographical layout). Not exported from `index.ts`; the pieces of convey's
 * `ConveyInventionSupport.kt` these elements need live here, in their own file.
 */

/** Kotlin `Float` arithmetic: every intermediate is rounded to 32 bits, so the numbers match. */
export const f32 = Math.fround

/** Kotlin `Float.roundToInt()` (ties toward positive infinity, as `Math.round`). */
export const roundToInt = (n: number): number => Math.round(n) || 0

/** `color` at `percent` % opacity (Compose `color.copy(alpha = percent / 100)`). */
export function alpha(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

/** Registers `jobs` for `el` with the nearest `<convey-system>`'s employment registry; returns the release. */
export function employ(el: Element, jobs: readonly ConveyJob[]): () => void {
  let registry: ReturnType<typeof nearestEmploymentRegistry>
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

/** Visually hidden but announced. */
export const SR_ONLY =
  'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;'

/**
 * The Refuse shake as a horizontal offset in px at progress `t` (0 to 1) of the grammar's `refuse`
 * meaning: three decaying swings of `amplitudePx`, ending at rest (convey's `conveyRefuseShakeOffset`).
 */
export function refuseShakeOffset(t: number, amplitudePx: number): number {
  const p = f32(Math.min(1, Math.max(0, t)))
  return f32(f32(f32(Math.sin(f32(f32(p * 3) * 2) * Math.PI)) * amplitudePx) * f32(1 - p))
}

/** The shake sampled into `samples` evenly spaced WAAPI keyframes (the first and last at rest). */
export function refuseShakeKeyframes(amplitudePx: number, samples = 24): Keyframe[] {
  const frames: Keyframe[] = []
  for (let i = 0; i <= samples; i++) {
    const offset = refuseShakeOffset(i / samples, amplitudePx)
    frames.push({ offset: i / samples, transform: `translateX(${Math.abs(offset) < 1e-6 ? 0 : offset}px)` })
  }
  return frames
}

/**
 * Plays one Refuse shake on `el`, timed by `grammar`'s `refuse` meaning, as convey's
 * `Animatable.playRefuseShake`. Nothing plays at the `rest` motion level (convey checks the
 * policy before calling it), and the promise resolves when the shake ends.
 */
export async function playRefuse(el: Element, grammar: ConveyGrammar, amplitudePx: number): Promise<void> {
  if (ConveyMotionPolicy.current === 'rest') return
  const { durationMs, easing } = toCss(librarySpec(grammar, 'refuse'))
  const shake = safeAnimate(el, refuseShakeKeyframes(amplitudePx), { duration: durationMs, easing })
  await shake?.finished.catch(() => undefined)
}
