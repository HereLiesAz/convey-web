import { ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyGrammar } from './grammar.js'

/**
 * Interaction layer — the web port of convey's `ConveyInteraction`.
 *
 * The Manifesto says: "Physics/Motion: interaction feedback should demonstrate purpose and
 * train muscle memory." This is what that means in code.
 *
 * Every interaction here is designed to teach:
 *   - `conveyRipple` teaches WHERE the touch registered
 *   - `conveyPress` teaches THAT the element received the touch
 *   - `conveyLongPress`'s progress ring teaches HOW MUCH LONGER to hold
 *   - `conveySwipe`'s resistance teaches THAT there is content beyond the edge
 *
 * None of these are decorative. Each carries semantic cargo.
 *
 * Each function attaches Pointer Event listeners to an existing element (the web has no
 * Modifier chain to extend) and returns a handle whose `stop()` detaches them — call it on
 * unmount, the same lifecycle role `disconnectedCallback` plays for this package's custom
 * elements. Every one follows `ConveyMotionPolicy`: under `rest` the feedback motion is
 * skipped and the interaction itself still works.
 */

export interface ConveyInteractionHandle {
  stop(): void
}

// ── Ripple ────────────────────────────────────────────────────────────────────

/**
 * A bounded ripple that marks the exact point of contact. Unlike a generic ripple effect,
 * this one scales from the touch point outward, which teaches the user exactly where their
 * input was registered — information, not decoration.
 *
 * Sets `position: relative` on `el` if it's not already positioned (an absolutely-positioned
 * ripple overlay needs a positioned ancestor), and `overflow: hidden` when `bounded` (matching
 * the Kotlin original's clip-to-bounds default). `stop()` puts both back as they were.
 *
 * @param color Ripple color. Should be a light color at ~30% alpha for a dark surface.
 * @param bounded Whether the ripple is clipped to the element's bounds. Bounded = touch is
 *   received; unbounded = touch radiates outward (for icon buttons).
 * @param meaning Grammar meaning for the ripple expansion animation.
 */
export function conveyRipple(
  el: HTMLElement,
  options: { color?: string; bounded?: boolean; grammar?: ConveyGrammar; meaning?: string } = {},
): ConveyInteractionHandle {
  const color = options.color ?? 'rgba(255, 255, 255, 0.28)'
  const bounded = options.bounded ?? true
  const grammar = options.grammar ?? ConveyGrammar.Default
  const { durationMs, easing } = toCss(grammar.get(options.meaning ?? 'confirm'))

  const previousPosition = el.style.position
  const previousOverflow = el.style.overflow
  // jsdom's getComputedStyle returns '' (not the real default 'static') for an unset
  // position -- treat both as "needs to become relative".
  const currentPosition = getComputedStyle(el).position
  if (currentPosition === '' || currentPosition === 'static') el.style.position = 'relative'
  if (bounded) el.style.overflow = 'hidden'

  const onPointerDown = (e: PointerEvent) => {
    // A ripple is a transient flourish: under `rest` there is no end state to jump to.
    if (ConveyMotionPolicy.current === 'rest') return
    const rect = el.getBoundingClientRect()
    const centerX = bounded ? e.clientX - rect.left : rect.width / 2
    const centerY = bounded ? e.clientY - rect.top : rect.height / 2
    const radius = Math.min(rect.width, rect.height) * (bounded ? 0.9 : 1.4)

    const ripple = document.createElement('span')
    ripple.style.position = 'absolute'
    ripple.style.left = `${centerX}px`
    ripple.style.top = `${centerY}px`
    ripple.style.width = '0px'
    ripple.style.height = '0px'
    ripple.style.marginLeft = '0px'
    ripple.style.marginTop = '0px'
    ripple.style.borderRadius = '50%'
    ripple.style.backgroundColor = color
    ripple.style.pointerEvents = 'none'
    ripple.style.transform = 'translate(-50%, -50%)'
    el.appendChild(ripple)

    const anim = safeAnimate(
      ripple,
      [
        { width: '0px', height: '0px', opacity: '1' },
        { width: `${radius * 2}px`, height: `${radius * 2}px`, opacity: '0' },
      ],
      { duration: durationMs || 600, easing },
    )
    const cleanup = () => ripple.remove()
    if (anim) {
      anim.addEventListener('finish', cleanup)
      anim.addEventListener('cancel', cleanup)
    } else {
      cleanup() // no WAAPI: nothing to await
    }
  }

  el.addEventListener('pointerdown', onPointerDown)
  return {
    stop: () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.style.position = previousPosition
      el.style.overflow = previousOverflow
    },
  }
}

// ── Press scale ───────────────────────────────────────────────────────────────

/**
 * Physical press feedback via scale. The element shrinks when pressed and recovers with a
 * spring when released. The recovery overshoot (controlled by the grammar's `meaning` spring)
 * teaches that the press was accepted — the spring says "got it."
 *
 * The press-down is always fast (`tween(80ms)`, matching the Kotlin original exactly) — it
 * must feel immediate, since latency here breaks trust. The recovery uses the grammar's
 * declared spec, which gives the product its personality.
 *
 * The scale is written to the element's inline `transform` while pressed and the prior inline
 * value is restored on release, so a press that is interrupted (pointer leaves, a second press
 * lands mid-recovery) retargets from where the element is drawn instead of snapping.
 *
 * `onClick` fires on the element's `click` event, so it runs for keyboard activation (Enter,
 * Space on a button) as well as a pointer release over the element.
 *
 * @param scale How small the element becomes at peak press. `0.94` is convey standard.
 * @param meaning Grammar entry for the recovery animation. `"confirm"` by default.
 */
export function conveyPress(
  el: HTMLElement,
  options: { scale?: number; grammar?: ConveyGrammar; meaning?: string; onClick?: () => void } = {},
): ConveyInteractionHandle {
  const scale = options.scale ?? 0.94
  const grammar = options.grammar ?? ConveyGrammar.Default
  const recovery = toCss(grammar.get(options.meaning ?? 'confirm'))

  let pressed = false
  let restoreTo = ''

  const onPointerDown = () => {
    if (pressed) return
    pressed = true
    restoreTo = el.style.transform
    animateChange(
      el,
      ['transform'],
      () => {
        el.style.transform = `scale(${scale})`
      },
      { duration: 80, easing: 'cubic-bezier(0.4, 0, 1, 1)' }, // FastOutLinearInEasing
    )
  }
  const release = () => {
    if (!pressed) return
    pressed = false
    animateChange(
      el,
      ['transform'],
      () => {
        el.style.transform = restoreTo
      },
      { duration: recovery.durationMs, easing: recovery.easing },
    )
  }
  const onClick = () => options.onClick?.()

  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('pointerup', release)
  el.addEventListener('pointercancel', release)
  el.addEventListener('pointerleave', release)
  el.addEventListener('click', onClick)

  return {
    stop: () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointerup', release)
      el.removeEventListener('pointercancel', release)
      el.removeEventListener('pointerleave', release)
      el.removeEventListener('click', onClick)
      if (pressed) {
        pressed = false
        el.style.transform = restoreTo
      }
    },
  }
}

// ── Long press ────────────────────────────────────────────────────────────────

/**
 * Long press with progressive disclosure. A well-placed indicator does more than a text
 * label: the progress ring on a long-press element tells the user exactly how much longer
 * to hold — no tooltip, no label, no text.
 *
 * `onLongPress` fires `durationMs` after the pointer goes down, on a timer of its own, so it
 * fires whether or not animation is available or allowed. The ring appears only after
 * `initiationDelay` — the first few milliseconds feel like a normal tap, so accidental
 * long-presses don't trigger the affordance — and fills over the rest of the hold, so it
 * completes the instant the press does. Drawn as an SVG overlay (an absolutely-positioned
 * `<svg>` circle) animated via a single WAAPI `stroke-dashoffset` keyframe, rather than the
 * Kotlin original's manual 16ms-step coroutine loop. Under `rest` the hold works and the ring
 * is not drawn: a static ring would claim a progress it cannot show.
 *
 * @param durationMs How long the user must hold before `onLongPress` fires.
 * @param initiationDelay How long before the progress ring appears. Prevents flicker on taps.
 * @param progressColor Color of the progress ring's stroke.
 */
export function conveyLongPress(
  el: HTMLElement,
  options: {
    durationMs?: number
    initiationDelay?: number
    progressColor?: string
    onLongPress: () => void
  },
): ConveyInteractionHandle {
  const durationMs = options.durationMs ?? 600
  const initiationDelay = Math.min(options.initiationDelay ?? 120, durationMs)
  const progressColor = options.progressColor ?? 'rgba(255, 255, 255, 0.7)'

  const previousPosition = el.style.position
  // jsdom's getComputedStyle returns '' (not the real default 'static') for an unset
  // position -- treat both as "needs to become relative".
  const currentPosition = getComputedStyle(el).position
  if (currentPosition === '' || currentPosition === 'static') el.style.position = 'relative'

  let showTimer: ReturnType<typeof setTimeout> | undefined
  let fireTimer: ReturnType<typeof setTimeout> | undefined
  let ring: SVGSVGElement | undefined
  let anim: Animation | undefined

  const clearRing = () => {
    if (showTimer !== undefined) clearTimeout(showTimer)
    showTimer = undefined
    anim?.cancel()
    anim = undefined
    ring?.remove()
    ring = undefined
  }
  const cancel = () => {
    if (fireTimer !== undefined) clearTimeout(fireTimer)
    fireTimer = undefined
    clearRing()
  }

  const showRing = () => {
    const size = 24
    const radius = size / 2 - 2
    const circumference = 2 * Math.PI * radius
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('width', String(size))
    svg.setAttribute('height', String(size))
    svg.style.position = 'absolute'
    svg.style.top = '50%'
    svg.style.left = '50%'
    svg.style.transform = 'translate(-50%, -50%) rotate(-90deg)'
    svg.style.pointerEvents = 'none'
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    circle.setAttribute('cx', String(size / 2))
    circle.setAttribute('cy', String(size / 2))
    circle.setAttribute('r', String(radius))
    circle.setAttribute('fill', 'none')
    circle.setAttribute('stroke', progressColor)
    circle.setAttribute('stroke-width', '3')
    circle.setAttribute('stroke-linecap', 'round')
    circle.setAttribute('stroke-dasharray', String(circumference))
    circle.setAttribute('stroke-dashoffset', String(circumference))
    svg.appendChild(circle)
    el.appendChild(svg)
    ring = svg

    // The ring is a transient indicator: no fill, and none to jump to without WAAPI or under rest.
    anim = safeAnimate(circle, [{ strokeDashoffset: String(circumference) }, { strokeDashoffset: '0' }], {
      duration: Math.max(1, durationMs - initiationDelay),
      easing: 'linear',
    })
    if (anim === undefined) {
      svg.remove()
      ring = undefined
    }
  }

  const onPointerDown = () => {
    cancel()
    showTimer = setTimeout(showRing, initiationDelay)
    fireTimer = setTimeout(() => {
      fireTimer = undefined
      clearRing()
      options.onLongPress()
    }, durationMs)
  }

  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('pointerup', cancel)
  el.addEventListener('pointercancel', cancel)
  el.addEventListener('pointerleave', cancel)

  return {
    stop: () => {
      cancel()
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointerup', cancel)
      el.removeEventListener('pointercancel', cancel)
      el.removeEventListener('pointerleave', cancel)
      el.style.position = previousPosition
    },
  }
}

// ── Swipe resistance ──────────────────────────────────────────────────────────

export type ConveySwipeDirection = 'horizontal' | 'vertical' | 'left' | 'right' | 'up' | 'down'

/**
 * Drag with resistance — the element follows the pointer but pushes back. Resistance
 * teaches the user that the element CAN be dragged but does not want to be moved freely:
 * "drag here is meaningful, not free-form."
 *
 * Used for dismissible items, reorderable lists, and swipe-to-action rows. The visual offset is
 * a saturating function of how far the pointer has travelled from where the drag began
 * (`maxDragPx · tanh(resistance · distance / maxDragPx)`): near the start it follows at
 * `resistance` times the pointer, and it flattens toward `maxDragPx`. A function of distance, so
 * the same drag gives the same offset however many pointer events it was delivered in — the
 * Kotlin original's per-event update made the offset depend on the event rate instead.
 * `resistance >= 1` follows the pointer one-to-one up to `maxDragPx`.
 *
 * `direction` picks both the axis and which way is allowed: `horizontal`/`vertical` allow
 * either way along that axis; `left`/`right`/`up`/`down` allow only that way, so a `left`
 * swipe can only ever report `left`. A cancelled gesture (`pointercancel`, e.g. the browser
 * took over for scrolling) springs back and never reports a swipe. `touch-action` is set so the
 * browser does not claim the drag axis for scrolling; `stop()` restores it.
 *
 * @param resistance How much the element resists. `1` = no resistance, `0.3` = very resistant.
 * @param threshold Fraction of `maxDragPx` at which `onSwipe` fires.
 * @param maxDragPx Maximum drag distance before clamping.
 */
export function conveySwipe(
  el: HTMLElement,
  options: {
    direction?: ConveySwipeDirection
    resistance?: number
    threshold?: number
    maxDragPx?: number
    grammar?: ConveyGrammar
    onSwipe: (direction: ConveySwipeDirection) => void
  },
): ConveyInteractionHandle {
  const resistance = options.resistance ?? 0.4
  const threshold = options.threshold ?? 0.5
  const maxDragPx = options.maxDragPx ?? 120
  const grammar = options.grammar ?? ConveyGrammar.Default
  const direction = options.direction ?? 'horizontal'
  const horizontal = direction === 'horizontal' || direction === 'left' || direction === 'right'
  // Which signs of travel are allowed: +1 right/down, -1 left/up.
  const allowsPositive = direction !== 'left' && direction !== 'up'
  const allowsNegative = direction !== 'right' && direction !== 'down'

  const previousTouchAction = el.style.touchAction
  el.style.touchAction = horizontal ? 'pan-y' : 'pan-x'

  let dragging = false
  let origin = 0
  let offset = 0

  const resisted = (distance: number): number => {
    if (distance > 0 && !allowsPositive) return 0
    if (distance < 0 && !allowsNegative) return 0
    const magnitude = Math.abs(distance)
    const shown = resistance >= 1 ? Math.min(maxDragPx, magnitude) : maxDragPx * Math.tanh((resistance * magnitude) / maxDragPx)
    return Math.sign(distance) * shown
  }

  const springBack = () => {
    const { durationMs, easing } = toCss(grammar.get('dismiss'))
    offset = 0
    animateChange(
      el,
      ['transform'],
      () => {
        el.style.transform = ''
      },
      { duration: durationMs, easing },
    )
  }

  const onPointerDown = (e: PointerEvent) => {
    dragging = true
    origin = horizontal ? e.clientX : e.clientY
    offset = 0
    // A spring-back still in flight would draw over the new drag; end it where it stands.
    animateChange(el, ['transform'], () => {}, { animate: false })
    // Capture keeps the drag alive outside the element. jsdom has no pointer capture, and a real
    // engine refuses it for a pointer that is not active (a synthetic event from a consumer's
    // test); the drag works without it either way.
    try {
      el.setPointerCapture?.(e.pointerId)
    } catch {
      // Not an active pointer.
    }
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return
    offset = resisted((horizontal ? e.clientX : e.clientY) - origin)
    el.style.transform = horizontal ? `translateX(${offset}px)` : `translateY(${offset}px)`
  }
  const endDrag = (e: PointerEvent): boolean => {
    if (!dragging) return false
    dragging = false
    if (typeof el.hasPointerCapture === 'function' && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    return true
  }
  const onPointerUp = (e: PointerEvent) => {
    if (!endDrag(e)) return
    const swiped = Math.abs(offset) > maxDragPx * threshold
    const dir: ConveySwipeDirection = horizontal ? (offset > 0 ? 'right' : 'left') : offset > 0 ? 'down' : 'up'
    springBack()
    if (swiped) options.onSwipe(dir)
  }
  const onPointerCancel = (e: PointerEvent) => {
    if (endDrag(e)) springBack()
  }

  el.addEventListener('pointerdown', onPointerDown)
  el.addEventListener('pointermove', onPointerMove)
  el.addEventListener('pointerup', onPointerUp)
  el.addEventListener('pointercancel', onPointerCancel)

  return {
    stop: () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerCancel)
      el.style.touchAction = previousTouchAction
      if (dragging) {
        dragging = false
        el.style.transform = ''
      }
    },
  }
}
