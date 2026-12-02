import { animateChange, computedOr, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyGrammar } from './grammar.js'
import { conveyPress } from './interaction.js'

/**
 * Transform functions — the physical language of interaction — the web port of convey's
 * `ConveyTransform`.
 *
 * These are not animations for their own sake. Each transform communicates something:
 *
 * Scale on press → "I received your input"
 * Lift on hover  → "I can be interacted with"
 * Rotate hint    → "I have an orientation or direction"
 * Scale/slide in → "I am new here — notice me, then I'll be quiet"
 *
 * The Manifesto says: "Shape/Morphing: use varied forms to direct focus without literal
 * arrows." Transform is how shape becomes dynamic. Static shape is vocabulary. Transform is
 * syntax.
 *
 * Each function attaches Pointer Event listeners (or runs once immediately, for the two
 * entrance transforms) to an existing element and returns a handle whose `stop()` detaches
 * them, the same shape as `interaction.ts`'s functions — there is no Modifier chain here to
 * compose several of these onto one element the way `Modifier.conveyTransform { }`'s DSL
 * does. Each function writes the element's inline `transform` and animates from where the
 * element is drawn, so two of them on one element hand off to each other without a jump, but
 * they do not layer: the most recent transform wins until it is released. To combine motions,
 * put them on nested elements.
 */

export interface ConveyTransformHandle {
  stop(): void
}

/**
 * Scale down on press, recover with spring on release. The recovery overshoot from the
 * grammar's `recoveryMeaning` spring tells the user their touch was received — the spring
 * does not just restore scale, it confirms.
 *
 * Identical to `interaction.ts`'s `conveyPress` minus the `onClick` callback — kept as a
 * separate export to mirror `ConveyTransformScope.scaleOnPress`'s own identity in the Kotlin
 * source, for callers porting Compose code who are looking for this exact name. It is that
 * function: a release the element never saw a press for (a bare `pointerleave`) does nothing.
 */
export function conveyScaleOnPress(
  el: HTMLElement,
  options: { pressedScale?: number; recoveryMeaning?: string; grammar?: ConveyGrammar } = {},
): ConveyTransformHandle {
  const pressOptions: { scale?: number; meaning?: string; grammar?: ConveyGrammar } = {}
  if (options.pressedScale !== undefined) pressOptions.scale = options.pressedScale
  if (options.recoveryMeaning !== undefined) pressOptions.meaning = options.recoveryMeaning
  if (options.grammar !== undefined) pressOptions.grammar = options.grammar
  return conveyPress(el, pressOptions)
}

/**
 * Translate upward and scale up on pointer hover. Physical lift communicates that the
 * element is above the surface and can be engaged — the digital equivalent of a card rising
 * from a table.
 *
 * Uses `pointerenter`/`pointerleave` rather than the Kotlin original's manual
 * `awaitPointerEventScope` polling loop with an `isOutOfBounds` check — the browser's own
 * hover-boundary tracking already does exactly this.
 *
 * @param elevationPx How many px to translate upward at peak hover.
 * @param scaleUp How much to scale up at peak hover.
 */
export function conveyLiftOnHover(
  el: HTMLElement,
  options: { elevationPx?: number; scaleUp?: number; meaning?: string; grammar?: ConveyGrammar } = {},
): ConveyTransformHandle {
  const elevationPx = options.elevationPx ?? 8
  const scaleUp = options.scaleUp ?? 1.03
  const grammar = options.grammar ?? ConveyGrammar.Default
  const { durationMs, easing } = toCss(grammar.get(options.meaning ?? 'reveal'))

  let lifted = false
  let restoreTo = ''
  const animateTo = (transform: string) =>
    animateChange(
      el,
      ['transform'],
      () => {
        el.style.transform = transform
      },
      { duration: durationMs, easing },
    )
  const onEnter = () => {
    if (lifted) return
    lifted = true
    restoreTo = el.style.transform
    animateTo(`translateY(${-elevationPx}px) scale(${scaleUp})`)
  }
  const onLeave = () => {
    if (!lifted) return
    lifted = false
    animateTo(restoreTo)
  }

  el.addEventListener('pointerenter', onEnter)
  el.addEventListener('pointerleave', onLeave)

  return {
    stop: () => {
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
      if (lifted) {
        lifted = false
        el.style.transform = restoreTo
      }
    },
  }
}

/**
 * Rotate by `degrees` when the pointer enters. Useful for icon buttons, directional
 * indicators, and decorative accents that should respond to proximity — the rotation implies
 * directionality or liveliness.
 *
 * @param degrees Rotation at peak hover. Positive = clockwise.
 */
export function conveyRotateOnHover(
  el: HTMLElement,
  options: { degrees?: number; meaning?: string; grammar?: ConveyGrammar } = {},
): ConveyTransformHandle {
  const degrees = options.degrees ?? 8
  const grammar = options.grammar ?? ConveyGrammar.Default
  const { durationMs, easing } = toCss(grammar.get(options.meaning ?? 'reveal'))

  let rotated = false
  let restoreTo = ''
  const animateTo = (transform: string) =>
    animateChange(
      el,
      ['transform'],
      () => {
        el.style.transform = transform
      },
      { duration: durationMs, easing },
    )
  const onEnter = () => {
    if (rotated) return
    rotated = true
    restoreTo = el.style.transform
    animateTo(`rotate(${degrees}deg)`)
  }
  const onLeave = () => {
    if (!rotated) return
    rotated = false
    animateTo(restoreTo)
  }

  el.addEventListener('pointerenter', onEnter)
  el.addEventListener('pointerleave', onLeave)

  return {
    stop: () => {
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
      if (rotated) {
        rotated = false
        el.style.transform = restoreTo
      }
    },
  }
}

/**
 * Scale and fade in from `initialScale`/`initialAlpha` to `1`/`1`, once, immediately. New
 * elements should announce their presence, then become quiet. This animates once — call it
 * right after adding `el` to the DOM (the web has no "on first composition" hook to run it
 * automatically). It does not repeat. It does not pulse. It introduces, then trusts that the
 * user noticed.
 *
 * @param initialScale Starting scale. `0.85` gives a "grow in" feel.
 * @param initialAlpha Starting opacity.
 */
export function conveyScaleIn(
  el: HTMLElement,
  options: { initialScale?: number; initialAlpha?: number; meaning?: string; grammar?: ConveyGrammar } = {},
): void {
  const initialScale = options.initialScale ?? 0.85
  const initialAlpha = options.initialAlpha ?? 0
  const grammar = options.grammar ?? ConveyGrammar.Default
  const { durationMs, easing } = toCss(grammar.get(options.meaning ?? 'reveal'))

  // From the entrance pose to where the element's own style puts it.
  safeAnimate(
    el,
    [
      { transform: `scale(${initialScale})`, opacity: String(initialAlpha) },
      { transform: computedOr(el, 'transform', 'none'), opacity: computedOr(el, 'opacity', '1') },
    ],
    { duration: durationMs, easing },
  )
}

/**
 * Translate in from `offsetPx` on the specified axis, once, immediately. Content that slides
 * in carries spatial information: it came from somewhere. "Navigate" transitions use this —
 * the new screen slides in from the direction of the navigation hierarchy.
 *
 * @param offsetPx Starting translation. Positive = from right (horizontal) or bottom
 *   (vertical).
 * @param horizontal If true, translates along X. If false, along Y.
 * @param meaning Grammar entry. Should be `"navigate"` for navigation transitions.
 */
export function conveySlideIn(
  el: HTMLElement,
  options: { offsetPx?: number; horizontal?: boolean; meaning?: string; grammar?: ConveyGrammar } = {},
): void {
  const offsetPx = options.offsetPx ?? 32
  const horizontal = options.horizontal ?? false
  const grammar = options.grammar ?? ConveyGrammar.Default
  const { durationMs, easing } = toCss(grammar.get(options.meaning ?? 'navigate'))
  const axis = horizontal ? 'X' : 'Y'

  safeAnimate(el, [{ transform: `translate${axis}(${offsetPx}px)` }, { transform: computedOr(el, 'transform', 'none') }], {
    duration: durationMs,
    easing,
  })
}
