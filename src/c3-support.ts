import { whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyJob } from './employment.js'

/*
 * Private helpers for the exploration/authoring elements (lens, shortlist, tradeoff, delta,
 * horizon-line, strata). Not exported from `index.ts`.
 */

/** Kotlin `Float` arithmetic: every intermediate is rounded to 32 bits, so the numbers match. */
export const f32 = Math.fround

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
