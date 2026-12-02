import { ConveyMotionPolicy } from '../tokens/motion.js'

/**
 * True when `el` should stand still: the person asked the system for reduced motion, the host
 * app fed `rest` into `ConveyMotionPolicy`, or the element opted out with `motion="off"`.
 * Every kinetic element asks this instead of reading media queries itself, so one policy
 * governs all of them.
 */
export function motionRested(el: Element): boolean {
  return el.getAttribute('motion') === 'off' || ConveyMotionPolicy.current === 'rest'
}

/** Calls `listener` whenever the global motion level changes. Returns the unsubscribe function. */
export function watchMotion(listener: () => void): () => void {
  return ConveyMotionPolicy.subscribe(() => listener())
}
