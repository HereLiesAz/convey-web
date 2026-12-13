/**
 * Private helpers for the tranche C4 authoring elements (margin, fidelity, scope, graft,
 * nucleation, burn). They stand in for the few `ConveyInventionSupport.kt` helpers those
 * elements need; another change consolidates the shared ones, so nothing here is exported from
 * `index.ts`.
 */
import { whenContextReady, grammarOf } from './context.js'
import { toCss, safeAnimate } from './tokens/motion.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/** `color` at `percent` strength over transparent (Compose's `color.copy(alpha = ...)`). */
export function mix(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`
}

/** Registers `el` into the nearest employment registry once its context is ready; returns the undo. */
export function registerJobs(el: Element, jobs: readonly ConveyJob[]): () => void {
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

/** The visually-hidden live region every element here announces through. */
export const visuallyHiddenCss =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'
