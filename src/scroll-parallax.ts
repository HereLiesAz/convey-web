import { ConveyMotionPolicy } from './tokens/motion.js'

/**
 * The scroll-linked-animation infrastructure the Conveyance clause `body.scroll-entrance`
 * (reference-binding, typography scope; "The Body Block") calls for — neither the DOM's `scroll` event model nor any part of this
 * library had a ready-made way to continuously map scroll position to a transform (CSS's own
 * `scroll-timeline`/`animation-timeline` covers similar ground in the newest browsers, but this
 * is a from-scratch, broadly-compatible implementation rather than a wrapper over that still-new
 * API). This is genuinely new infrastructure, not a port of something that already existed.
 */
export type ConveyParallaxDirection = 'horizontal' | 'vertical'

interface ConveyScrollParallaxApi {
  readonly DEFAULT_ENTRANCE_ZONE_FRACTION: number
  entranceProgress(itemTopInViewport: number, viewportHeight: number, entranceZoneFraction?: number): number
  translation(progress: number, distance: number): number
}

/**
 * Pure, dependency-free math for `body.scroll-entrance`'s scroll-linked entrance — identical in shape to
 * `convey`'s own `ConveyScrollParallax.kt`, so the two platforms agree on what "entrance
 * progress" means even though their rendering mechanics differ.
 */
export const ConveyScrollParallax: ConveyScrollParallaxApi = {
  /** How much of the viewport's own height counts as the "entering" zone, measured up from its bottom edge. */
  DEFAULT_ENTRANCE_ZONE_FRACTION: 0.5,

  /**
   * 0 when `itemTopInViewport` sits at or below the bottom of the entrance zone (not yet
   * entered), 1 once it has crossed entirely into the settled zone above it, linear in
   * between. Linear, not eased — matches the rest of the framework's preference for a legible,
   * literal relationship between the input (scroll position) and the output (progress) over a
   * stylized curve.
   */
  entranceProgress(itemTopInViewport: number, viewportHeight: number, entranceZoneFraction = ConveyScrollParallax.DEFAULT_ENTRANCE_ZONE_FRACTION): number {
    if (viewportHeight <= 0) return 1
    const zoneHeight = viewportHeight * entranceZoneFraction
    const zoneBottom = viewportHeight
    const zoneTop = viewportHeight - zoneHeight
    if (itemTopInViewport <= zoneTop) return 1
    if (itemTopInViewport >= zoneBottom) return 0
    return (zoneBottom - itemTopInViewport) / zoneHeight
  },

  /** The entrance transform's magnitude at `progress` -- `distance` at progress 0, 0 at progress 1. */
  translation(progress: number, distance: number): number {
    const clamped = Math.min(1, Math.max(0, progress))
    return distance * (1 - clamped)
  },
}

export interface ConveyScrollParallaxItem {
  element: HTMLElement
  direction: ConveyParallaxDirection
  distancePx: number
}

/**
 * Owns one scrolling container's `body.scroll-entrance` entrance effect for every registered item: a single
 * `scroll` listener (rAF-throttled, so a fast scroll doesn't queue more than one recompute per
 * frame) reads each item's live `getBoundingClientRect()` against the container's own and writes
 * `transform`/`opacity` directly — the same "read position, write a transform, skip
 * recomposition/re-render" discipline `convey`'s own `Modifier.conveyScrollParallax` uses via
 * `graphicsLayer`.
 *
 * Layout changes recompute too: a `ResizeObserver` on the container and on every item, so an
 * item that is laid out hidden (or resized) is revealed without waiting for a scroll event.
 * Under `ConveyMotionPolicy` `rest` there is no entrance to perform, so items sit at their
 * settled state (opacity and transform cleared) — present, not parked off-screen.
 *
 * `unregister()` and `destroy()` give each item back the inline `opacity`/`transform` it had
 * when it was registered; a destroyed controller never leaves a line stuck at `opacity: 0`.
 */
export class ConveyScrollParallaxController {
  #container: HTMLElement
  #entranceZoneFraction: number
  #items: ConveyScrollParallaxItem[] = []
  #originals = new Map<ConveyScrollParallaxItem, { opacity: string; transform: string }>()
  #rafHandle: number | null = null
  #resizeObserver: ResizeObserver | undefined
  #unsubscribePolicy: (() => void) | undefined
  #scheduleUpdate = (): void => {
    if (this.#rafHandle !== null) return
    this.#rafHandle = requestAnimationFrame(() => {
      this.#rafHandle = null
      this.#update()
    })
  }

  constructor(container: HTMLElement, entranceZoneFraction: number = ConveyScrollParallax.DEFAULT_ENTRANCE_ZONE_FRACTION) {
    this.#container = container
    this.#entranceZoneFraction = entranceZoneFraction
    container.addEventListener('scroll', this.#scheduleUpdate, { passive: true })
    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(this.#scheduleUpdate)
      this.#resizeObserver.observe(container)
    }
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(this.#scheduleUpdate)
  }

  /** Registers `item` for the entrance effect. Returns an unregister function. */
  register(item: ConveyScrollParallaxItem): () => void {
    this.#items.push(item)
    this.#originals.set(item, { opacity: item.element.style.opacity, transform: item.element.style.transform })
    this.#resizeObserver?.observe(item.element)
    this.#scheduleUpdate()
    return () => this.#release(item)
  }

  #release(item: ConveyScrollParallaxItem): void {
    if (!this.#items.includes(item)) return
    this.#items = this.#items.filter((existing) => existing !== item)
    this.#resizeObserver?.unobserve(item.element)
    const original = this.#originals.get(item)
    this.#originals.delete(item)
    if (original) {
      item.element.style.opacity = original.opacity
      item.element.style.transform = original.transform
    }
  }

  #update(): void {
    const rest = ConveyMotionPolicy.current === 'rest'
    const viewportRect = this.#container.getBoundingClientRect()
    for (const item of this.#items) {
      if (rest) {
        const original = this.#originals.get(item)
        item.element.style.opacity = original?.opacity ?? ''
        item.element.style.transform = original?.transform ?? ''
        continue
      }
      const itemRect = item.element.getBoundingClientRect()
      const itemTopInViewport = itemRect.top - viewportRect.top
      const progress = ConveyScrollParallax.entranceProgress(itemTopInViewport, viewportRect.height, this.#entranceZoneFraction)
      const offset = ConveyScrollParallax.translation(progress, item.distancePx)
      const clampedProgress = Math.min(1, Math.max(0, progress))
      item.element.style.opacity = String(clampedProgress)
      item.element.style.transform = item.direction === 'horizontal' ? `translateX(${offset}px)` : `translateY(${offset}px)`
    }
  }

  /** Forces an immediate recompute (e.g. right after registering new items whose layout just settled). */
  recompute(): void {
    this.#update()
  }

  destroy(): void {
    this.#container.removeEventListener('scroll', this.#scheduleUpdate)
    this.#resizeObserver?.disconnect()
    this.#unsubscribePolicy?.()
    if (this.#rafHandle !== null) {
      cancelAnimationFrame(this.#rafHandle)
      this.#rafHandle = null
    }
    for (const item of [...this.#items]) this.#release(item)
  }
}
