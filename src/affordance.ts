import { ConveyElementBase } from './base.js'
import { ConveyMotionPolicy, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyGrammar, librarySpec } from './grammar.js'
import { grammarOf } from './context.js'

/**
 * Self-revealing interactivity — the web port of convey's `ConveyAffordance`.
 *
 * An affordance is a property of an object that reveals how it can be used. A door handle
 * affords pulling. A button affords pressing. In UI, we cannot rely on physical form — we
 * must signal affordance through behavior.
 *
 * The Manifesto says: "Design should teach users what to do simply by being used."
 * `applyConveyAffordance` makes elements teach their own interactivity, once, without help
 * text, without onboarding overlays, without tooltips that appear on hover.
 *
 * The element moves. The movement demonstrates what happens when you interact. Then it
 * stops, because the user has learned. It does not repeat the lesson.
 *
 * ```ts
 * applyConveyAffordance(fabElement, { kind: 'press-hint', delay: 800 })
 * ```
 * ```html
 * <convey-affordance kind="press-hint" delay="800">
 *   <button>+</button>
 * </convey-affordance>
 * ```
 */
export type ConveyAffordanceKind =
  | { readonly kind: 'none' }
  | { readonly kind: 'press-hint'; readonly scale?: number; readonly delay?: number; readonly meaning?: string }
  | { readonly kind: 'swipe-hint'; readonly directionPx?: number; readonly horizontal?: boolean; readonly delay?: number }
  | { readonly kind: 'drag-hint'; readonly amplitudePx?: number }
  | { readonly kind: 'expand-hint'; readonly scale?: number; readonly delay?: number }

export const ConveyAffordance = {
  None: { kind: 'none' } as const,
  PressHint: (opts: Omit<Extract<ConveyAffordanceKind, { kind: 'press-hint' }>, 'kind'> = {}): ConveyAffordanceKind => ({
    kind: 'press-hint',
    ...opts,
  }),
  SwipeHint: (opts: Omit<Extract<ConveyAffordanceKind, { kind: 'swipe-hint' }>, 'kind'> = {}): ConveyAffordanceKind => ({
    kind: 'swipe-hint',
    ...opts,
  }),
  DragHint: (opts: Omit<Extract<ConveyAffordanceKind, { kind: 'drag-hint' }>, 'kind'> = {}): ConveyAffordanceKind => ({
    kind: 'drag-hint',
    ...opts,
  }),
  ExpandHint: (opts: Omit<Extract<ConveyAffordanceKind, { kind: 'expand-hint' }>, 'kind'> = {}): ConveyAffordanceKind => ({
    kind: 'expand-hint',
    ...opts,
  }),
} as const

/** Cancels a pending or running affordance. */
export interface ConveyAffordanceHandle {
  stop(): void
  /** True once the hint has actually been shown (its delay elapsed). A hint that never ran has taught nothing. */
  readonly played: boolean
}

/**
 * Applies `affordance` to `el`. Returns a handle whose `stop()` cancels any pending timer or
 * running animation — call it when `el` unmounts, or whenever you'd re-run this with a new
 * `key` (see the Kotlin original's `key` parameter: there is no automatic re-run here, since
 * there's no composition lifecycle to hook a key comparison into — call
 * `applyConveyAffordance` again yourself when the element's role changes and should teach
 * itself again).
 *
 * The hint is motion, so it follows `ConveyMotionPolicy`: under `rest` nothing moves (the
 * lesson is simply not taught this way), and `drag-hint`, the only looping hint, stops after
 * the cycle in flight once the level leaves `full`. A `meaning` the grammar lacks throws here,
 * at the call site, not later from inside a timer.
 *
 * Timing comes from `grammar`, never from the call site: `press-hint` from its `meaning`
 * (default `confirm`), `drag-hint`'s cycle is one `tell`, and `swipe-hint`/`expand-hint` each
 * take a fixed share of `tell` (500 ms at the default 1400 ms). A grammar that omits `tell` uses
 * the default grammar's; a snap `tell` teaches nothing through these three hints.
 * `<convey-affordance>` passes its nearest `<convey-system>`'s grammar.
 */
export function applyConveyAffordance(
  el: HTMLElement,
  affordance: ConveyAffordanceKind,
  grammar: ConveyGrammar = ConveyGrammar.Default,
): ConveyAffordanceHandle {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let played = false
  let cleanupListener: (() => void) | undefined
  let running: Animation | undefined

  const stop = () => {
    stopped = true
    if (timer !== undefined) clearTimeout(timer)
    cleanupListener?.()
    running?.cancel()
    running = undefined
  }
  const handle: ConveyAffordanceHandle = {
    stop,
    get played() {
      return played
    },
  }

  const later = (delay: number, play: () => void) => {
    timer = setTimeout(() => {
      if (stopped) return
      played = true
      play()
    }, delay)
  }

  switch (affordance.kind) {
    case 'none':
      break

    case 'press-hint': {
      const scaleTarget = affordance.scale ?? 0.92
      const delay = affordance.delay ?? 400
      const { durationMs, easing } = toCss(grammar.get(affordance.meaning ?? 'confirm'))
      later(delay, () => {
        running = safeAnimate(el, [{ transform: 'scale(1)' }, { transform: `scale(${scaleTarget})` }, { transform: 'scale(1)' }], {
          duration: Math.max(1, durationMs) * 2,
          easing,
        })
      })
      break
    }

    case 'expand-hint': {
      const scaleTarget = affordance.scale ?? 1.06
      const delay = affordance.delay ?? 500
      const duration = shortTellMs(grammar)
      if (duration === 0) break
      later(delay, () => {
        running = safeAnimate(el, [{ transform: 'scale(1)' }, { transform: `scale(${scaleTarget})` }, { transform: 'scale(1)' }], {
          duration,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
        })
      })
      break
    }

    case 'swipe-hint': {
      const distance = affordance.directionPx ?? 20
      const horizontal = affordance.horizontal ?? true
      const delay = affordance.delay ?? 600
      const axis = horizontal ? 'X' : 'Y'
      const duration = shortTellMs(grammar)
      if (duration === 0) break
      later(delay, () => {
        running = safeAnimate(
          el,
          [
            { transform: `translate${axis}(0px)` },
            { transform: `translate${axis}(${distance}px)` },
            { transform: `translate${axis}(0px)` },
          ],
          { duration, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
        )
      })
      break
    }

    case 'drag-hint': {
      const amplitude = affordance.amplitudePx ?? 4
      const tell = toCss(librarySpec(grammar, 'tell'))
      // A snap Tell (a reduced grammar) has no cycle to loop; looping zero-length cycles would spin.
      if (tell.durationMs <= 0) break
      let touched = false
      const onInteract = () => {
        touched = true
        running?.cancel()
      }
      el.addEventListener('pointerdown', onInteract, { once: true })
      cleanupListener = () => el.removeEventListener('pointerdown', onInteract)

      const loop = () => {
        if (stopped || touched || ConveyMotionPolicy.current !== 'full') return
        played = true
        running = safeAnimate(
          el,
          [
            { transform: 'translateY(0px)' },
            { transform: `translateY(${amplitude}px)` },
            { transform: `translateY(${-amplitude}px)` },
            { transform: 'translateY(0px)' },
          ],
          { duration: tell.durationMs, easing: tell.easing },
        )
        // Nothing playing (no WAAPI, or the policy rested) means nothing to wait on: stop.
        running?.addEventListener('finish', loop)
      }
      loop()
      break
    }
  }

  return handle
}

/**
 * The swipe and expand hints are quick nudges, shorter than a full Tell: each cycle is this share
 * of the grammar's `tell` duration (500 ms of the default 1400 ms), so the grammar times them
 * while their own curves (the expand overshoot, the swipe's settle) stay theirs.
 */
const SHORT_TELL_SHARE = 500 / 1400

/** The swipe/expand cycle length from `grammar`'s `tell`, or 0 when `tell` is a snap. */
function shortTellMs(grammar: ConveyGrammar): number {
  const { durationMs } = toCss(librarySpec(grammar, 'tell'))
  return durationMs <= 0 ? 0 : Math.max(1, Math.round(durationMs * SHORT_TELL_SHARE))
}

/**
 * Framework-free HTML usage of `applyConveyAffordance`:
 * ```html
 * <convey-affordance kind="press-hint" delay="800">
 *   <button>+</button>
 * </convey-affordance>
 * ```
 * Attributes: `kind` (`press-hint`/`swipe-hint`/`drag-hint`/`expand-hint`; absent or `none`
 * applies nothing), `scale`, `delay`, `meaning` (press-hint), `direction-px`, `horizontal`
 * (swipe-hint, presence = true), `amplitude-px` (drag-hint). Re-applies (restarting the hint)
 * whenever `kind` or its parameters change while connected — the DOM-attribute analog of the
 * Kotlin original's `key` parameter.
 *
 * The hint animates the first element child (the wrapper is `display: contents`, which has no
 * box to move). With no element child the wrapper itself is an `inline-block` and moves. A hint
 * that has played is not replayed when the element is moved and reconnected; teaching once is
 * the point.
 */
export class ConveyAffordanceElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['kind', 'scale', 'delay', 'meaning', 'direction-px', 'horizontal', 'amplitude-px']
  }

  #handle: ConveyAffordanceHandle | undefined
  #taught = false

  connectedCallback(): void {
    this.style.display ||= this.firstElementChild ? 'contents' : 'inline-block'
    // Upgrading an element that already has attributes runs attributeChangedCallback (already
    // connected) first, which has applied the hint; applying again would restart it.
    if (!this.#taught && !this.#handle) this.#reapply()
  }

  disconnectedCallback(): void {
    if (this.#handle?.played) this.#taught = true
    this.#handle?.stop()
    this.#handle = undefined
  }

  attributeChangedCallback(): void {
    this.#taught = false
    if (this.isConnected) this.#reapply()
  }

  #reapply(): void {
    this.#handle?.stop()
    this.#handle = applyConveyAffordance((this.firstElementChild as HTMLElement | null) ?? this, this.#affordance(), grammarOf(this))
  }

  #floatAttr(name: string): number | undefined {
    const raw = this.getAttribute(name)
    if (raw === null) return undefined
    const n = Number.parseFloat(raw)
    return Number.isFinite(n) ? n : undefined
  }

  #affordance(): ConveyAffordanceKind {
    switch (this.getAttribute('kind')) {
      case 'press-hint':
        return ConveyAffordance.PressHint(
          omitUndefined({ scale: this.#floatAttr('scale'), delay: this.#floatAttr('delay'), meaning: this.getAttribute('meaning') ?? undefined }),
        )
      case 'expand-hint':
        return ConveyAffordance.ExpandHint(omitUndefined({ scale: this.#floatAttr('scale'), delay: this.#floatAttr('delay') }))
      case 'swipe-hint':
        return ConveyAffordance.SwipeHint(
          omitUndefined({
            directionPx: this.#floatAttr('direction-px'),
            horizontal: this.hasAttribute('horizontal') || undefined,
            delay: this.#floatAttr('delay'),
          }),
        )
      case 'drag-hint':
        return ConveyAffordance.DragHint(omitUndefined({ amplitudePx: this.#floatAttr('amplitude-px') }))
      default:
        return { kind: 'none' }
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-affordance')) {
  customElements.define('convey-affordance', ConveyAffordanceElement)
}

function omitUndefined<T extends object>(obj: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  const result = {} as Record<string, unknown>
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) result[k] = v
  }
  return result as { [K in keyof T]: Exclude<T[K], undefined> }
}

/**
 * Declares that an element has no interactive affordance on purpose: "I know this element does
 * nothing, and that is intentional." Not a no-op: it sets `data-convey-inert` (with `reason` as
 * its value, if given) so an audit tool can tell "declared inert" from "affordance unknown", the
 * way `Modifier.conveyInert` does. In the weight outline an inert element rests at `supporting`.
 */
export function conveyInert(el: HTMLElement, reason = ''): void {
  el.dataset.conveyInert = reason
}
