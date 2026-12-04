import { ConveyElementBase } from './base.js'
import { grammarOf, lookupProvided, whenContextReady } from './context.js'
import { computedOr, safeAnimate, toCss } from './tokens/motion.js'

/**
 * Conveyance clause `continuity.antecedent` — Continuity: "Nothing appears from nowhere and nothing goes nowhere" — the web port
 * of convey's `ConveyEnter`.
 *
 * If clicking a row opens a detail view, the row *becomes* the detail view. Cross-fades and
 * teleports destroy the mental map a person builds of a system they have never seen; a
 * destination cannot be declared without naming the element it grows out of.
 *
 * `<convey-origin key="...">` records where it was on screen; the `<convey-enter>` with a
 * matching `key` grows from that recorded position to fill its own space, instead of
 * appearing from nowhere.
 *
 * ```html
 * <!-- In the list: -->
 * <convey-origin key="message-41"><div class="row">...</div></convey-origin>
 *
 * <!-- In the destination, once navigated to: -->
 * <convey-enter key="message-41"><div class="detail">...</div></convey-enter>
 * ```
 *
 * This is a scale/translate approximation of a shared-element transition — the destination's
 * whole box grows from the origin element's last recorded bounds to its own, rather than a
 * true per-element content morph. The mechanics are verified in a real browser (the recorded
 * bounds are the child's, the transform starts at the origin's rectangle and settles on the
 * destination's own box); how the motion *feels* has not been judged on a real display, so try
 * it on a real target before trusting that.
 *
 * Bounds are captured at `connectedCallback` and re-captured on window `resize`/`scroll`
 * (one shared listener pair and one measurement pass per animation frame, however many
 * origins exist) — not continuously the way Compose's `onGloballyPositioned` fires on every
 * layout pass, since the DOM has no equivalent hook without a `ResizeObserver`/
 * `MutationObserver` pair watching every ancestor. Good enough for the common case (the
 * origin's position is stable between being seen and being clicked); call `recordBounds()` on
 * a `<convey-origin>` manually right before navigating away from it if your layout might have
 * shifted since the last capture.
 *
 * `<convey-origin>` is a `display: contents` wrapper and so has no box of its own: it records
 * the bounds of its first element child. With no element child it is an `inline-block` and
 * records its own.
 */

interface Bounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

function boundsOf(el: Element): Bounds {
  const rect = el.getBoundingClientRect()
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}

/** Tracks the last recorded on-screen bounds of every `<convey-origin>`-marked element. */
export class ConveyOriginRegistry {
  private readonly bounds = new Map<string, Bounds>()

  register(key: string, rect: Bounds): void {
    this.bounds.set(key, rect)
  }

  /** The last recorded bounds for `key`, or `undefined` if nothing marked with it has registered yet. */
  boundsFor(key: string): Bounds | undefined {
    return this.bounds.get(key)
  }
}

const registryOfElement = new WeakMap<Element, ConveyOriginRegistry>()

/** Associates `registry` with `root` so descendant origin/enter elements can find it. */
export function provideOriginRegistry(root: Element, registry: ConveyOriginRegistry): void {
  registryOfElement.set(root, registry)
}

/** The nearest ancestor `ConveyOriginRegistry` for `el`, walking up through shadow-DOM boundaries. */
export function nearestOriginRegistry(el: Element): ConveyOriginRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}

// One listener pair serves every live origin; a list of N rows would otherwise run N scroll
// listeners, each measuring on every frame of a scroll.
const liveOrigins = new Set<{ recordBounds(): void }>()
let framePending = false

function onWindowChange(): void {
  if (framePending) return
  framePending = true
  requestAnimationFrame(() => {
    framePending = false
    for (const origin of liveOrigins) origin.recordBounds()
  })
}

function trackOrigin(origin: { recordBounds(): void }): void {
  if (liveOrigins.size === 0) {
    window.addEventListener('resize', onWindowChange)
    window.addEventListener('scroll', onWindowChange, true)
  }
  liveOrigins.add(origin)
}

function untrackOrigin(origin: { recordBounds(): void }): void {
  liveOrigins.delete(origin)
  if (liveOrigins.size === 0) {
    window.removeEventListener('resize', onWindowChange)
    window.removeEventListener('scroll', onWindowChange, true)
  }
}

/**
 * Marks this element as the place a `<convey-enter>` with a matching `key` grows out of.
 * Records this element's viewport-relative bounds on connect and on window `resize`/`scroll`.
 */
export class ConveyOriginElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['key']
  }

  #registry: ConveyOriginRegistry | undefined
  #cancelPending: (() => void) | undefined

  connectedCallback(): void {
    // `display: contents` has no box, so a child is measured instead; with no child there is
    // nothing to measure through, and the host takes a box of its own.
    this.style.display ||= this.firstElementChild ? 'contents' : 'inline-block'
    this.#cancelPending = whenContextReady(this, () => {
      this.#registry = nearestOriginRegistry(this)
      this.recordBounds()
    })
    trackOrigin(this)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    untrackOrigin(this)
    this.#registry = undefined
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.recordBounds()
  }

  /** Re-measures and re-records this element's current bounds immediately. */
  recordBounds(): void {
    const key = this.getAttribute('key')
    if (key === null || this.#registry === undefined) return
    this.#registry.register(key, boundsOf(this.firstElementChild ?? this))
  }
}

/**
 * Grows from the bounds recorded for `key` (via a `<convey-origin key="...">` elsewhere on
 * the surface) to its own layout position and size. No recorded origin (e.g. a deep link
 * straight to this destination) means nothing to grow from — it just appears, honestly,
 * rather than faking a grow-from-nowhere animation.
 *
 * It enters once per element: moving it in the DOM, or a framework re-inserting the same node,
 * does not replay the growth. Removed before its first frame, it does not enter at all; inserted
 * again, it enters then. To grow again, render a new `<convey-enter>`.
 */
export class ConveyEnterElement extends ConveyElementBase {
  /** Set once the entrance has been attempted: a move or re-insertion is not an arrival. */
  #entered = false
  #frame: number | undefined
  #cancelPending: (() => void) | undefined

  connectedCallback(): void {
    this.style.display ||= 'block'
    if (this.#entered) return
    // Wait a frame so this element has its own final layout bounds before measuring --
    // getBoundingClientRect() immediately in connectedCallback can still reflect a pre-layout
    // (often zero-sized) box.
    this.#frame = requestAnimationFrame(() => {
      this.#frame = undefined
      this.#cancelPending = whenContextReady(this, () => {
        this.#cancelPending = undefined
        this.#entered = true
        this.#animateIn()
      })
    })
  }

  disconnectedCallback(): void {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame)
    this.#frame = undefined
    this.#cancelPending?.()
    this.#cancelPending = undefined
  }

  #animateIn(): void {
    const key = this.getAttribute('key')
    const registry = nearestOriginRegistry(this)
    const origin = key === null ? undefined : registry?.boundsFor(key)
    const own = boundsOf(this)

    if (origin === undefined || own.width === 0 || own.height === 0) return // nothing to grow from

    const ownCenterX = own.x + own.width / 2
    const ownCenterY = own.y + own.height / 2
    const originCenterX = origin.x + origin.width / 2
    const originCenterY = origin.y + origin.height / 2

    const scaleX = origin.width / own.width
    const scaleY = origin.height / own.height
    const translateX = originCenterX - ownCenterX
    const translateY = originCenterY - ownCenterY

    const { durationMs, easing } = toCss(grammarOf(this).get('navigate'))
    // From the origin's rectangle to wherever the element's own style puts it.
    safeAnimate(
      this,
      [
        { transform: `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})` },
        { transform: computedOr(this, 'transform', 'none') },
      ],
      { duration: durationMs, easing },
    )
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-origin')) customElements.define('convey-origin', ConveyOriginElement)
  if (!customElements.get('convey-enter')) customElements.define('convey-enter', ConveyEnterElement)
}
