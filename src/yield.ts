import { ConveyElementBase } from './base.js'
import { grammarOf } from './context.js'
import { librarySpec } from './grammar.js'
import { ConveyMotion, ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'

/**
 * The framework's replacement for spinners, progress bars, loading skeletons, and "please
 * wait" — the web port of convey's `ConveyYield`.
 *
 * The engaged element deforms under load, in place, instead of a separate progress object
 * appearing beside it. A separate object severs the link between what a person touched and
 * what is happening — precisely the link they are trying to learn. `<convey-yield>` keeps
 * that link by having the same pixels the person touched fill and compress as the work
 * proceeds.
 *
 * `state="determinate"` deforms proportionally to `progress`. `state="indeterminate"`
 * deforms rhythmically, looping every `period` ms until `state` changes away from it — there
 * is no separate "how long is this" question for the person to ask, because the element
 * visibly keeps working until it stops.
 *
 * ```html
 * <convey-yield state="idle">
 *   <button>Submit</button>
 * </convey-yield>
 * <script>
 *   const y = document.querySelector('convey-yield')
 *   y.setAttribute('state', 'indeterminate')
 *   await submit()
 *   y.setAttribute('state', 'idle')
 * </script>
 * ```
 *
 * Attributes:
 * - `state` — `idle` (default) / `determinate` / `indeterminate`.
 * - `progress` — `0`–`1`, used when `state="determinate"`. Coerced into range.
 * - `period` — loop period in ms when `state="indeterminate"`. Absent, the period and its easing
 *   are the nearest `<convey-system>` grammar's `yield` meaning (1100 ms in the default grammar;
 *   a grammar that omits `yield` uses the default's, and a snap `yield` keeps the 1100 ms loop,
 *   as Kotlin's `yieldPeriodMillis` does, since reduced motion stops the loop anyway).
 * - `fill-color` — the deformation's fill color, any CSS color. Defaults to the content
 *   colour (`currentColor`) at 25%, as convey's `ConveyYield` does, so it reads against
 *   whatever surface the element sits on without callers needing to match their own palette.
 *
 * The fill is anchored at the trailing edge (right in a left-to-right page) and its width is
 * the fraction done, so it grows toward the leading edge, as convey's `drawYieldFill` draws it:
 * a fill growing from the leading edge reads as a download.
 * - `label` — the accessible name of the progress indication (default `Progress`).
 *
 * While not idle the host carries `aria-busy="true"` and the fill is exposed as a
 * `progressbar` (with `aria-valuenow` as a percentage when determinate, none when
 * indeterminate), so the deformation is also stated, not only drawn. Each change animates from
 * where the fill and compression are drawn right now, so a progress tick extends the bar rather
 * than re-sweeping it from zero.
 *
 * The indeterminate loop follows `ConveyMotionPolicy`: where it may not loop (`rest`, or after
 * the single pass `economy` allows) the fill rests full-width at half opacity, a "working"
 * tint that claims no fraction done.
 */
export class ConveyYieldElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['state', 'progress', 'period', 'fill-color', 'label']
  }

  #wrapper!: HTMLElement
  #fill!: HTMLElement
  #loop: Animation | undefined
  #unsubscribePolicy: (() => void) | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        .wrapper { position: relative; overflow: hidden; }
        /* Anchored at the trailing edge, receding toward the leading edge as the work completes:
           a fill growing from the leading edge reads as a download (convey's drawYieldFill). */
        .fill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; pointer-events: none; }
      </style>
      <div class="wrapper" part="wrapper">
        <slot></slot>
        <div class="fill" part="fill"></div>
      </div>
    `
    this.#wrapper = shadow.querySelector('.wrapper')!
    this.#fill = shadow.querySelector('.fill')!
  }

  connectedCallback(): void {
    this.#fill.style.backgroundColor = this.getAttribute('fill-color') ?? YIELD_DEFAULT_FILL
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => this.#apply(false))
    this.#apply(false)
  }

  disconnectedCallback(): void {
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    this.#stopLoop()
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'fill-color') {
      this.#fill.style.backgroundColor = this.getAttribute('fill-color') ?? YIELD_DEFAULT_FILL
      return
    }
    if (name === 'label') {
      this.#fill.setAttribute('aria-label', this.getAttribute('label') ?? 'Progress')
      return
    }
    this.#apply(true)
  }

  #state(): 'idle' | 'determinate' | 'indeterminate' {
    const raw = this.getAttribute('state')
    return raw === 'determinate' || raw === 'indeterminate' ? raw : 'idle'
  }

  #progress(): number {
    const raw = this.getAttribute('progress')
    const n = raw === null ? NaN : Number.parseFloat(raw)
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
  }

  /** The loop period and easing: the `period` attribute when valid, else the grammar's `yield`. */
  #period(): { durationMs: number; easing: string } {
    const spec = librarySpec(grammarOf(this), 'yield')
    const fromGrammar =
      spec.kind === 'snap' ? { durationMs: YIELD_SNAP_PERIOD_MS, easing: ConveyMotion.Easing.Standard } : toCss(spec)
    const raw = this.getAttribute('period')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? { durationMs: n, easing: fromGrammar.easing } : fromGrammar
  }

  #stopLoop(): void {
    this.#loop?.cancel()
    this.#loop = undefined
  }

  #expose(state: 'idle' | 'determinate' | 'indeterminate'): void {
    if (state === 'idle') {
      this.removeAttribute('aria-busy')
      for (const a of ['role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow']) this.#fill.removeAttribute(a)
      return
    }
    this.setAttribute('aria-busy', 'true')
    this.#fill.setAttribute('role', 'progressbar')
    this.#fill.setAttribute('aria-label', this.getAttribute('label') ?? 'Progress')
    this.#fill.setAttribute('aria-valuemin', '0')
    this.#fill.setAttribute('aria-valuemax', '100')
    if (state === 'determinate') this.#fill.setAttribute('aria-valuenow', String(Math.round(this.#progress() * 100)))
    else this.#fill.removeAttribute('aria-valuenow')
  }

  /** `animate` is false for a re-apply that is not a change of state (connect, policy change). */
  #apply(animate: boolean): void {
    this.#stopLoop()
    const state = this.#state()
    this.#expose(state)

    const move = { duration: 200, easing: 'ease-out', animate }
    animateChange(
      this.#wrapper,
      ['transform'],
      () => {
        this.#wrapper.style.transform = state === 'idle' ? '' : 'scale(0.97)'
      },
      { ...move, duration: 150 },
    )

    if (state === 'idle') {
      this.#fill.style.opacity = ''
      animateChange(this.#fill, ['width'], () => (this.#fill.style.width = '0px'), move)
      return
    }

    if (state === 'determinate') {
      this.#fill.style.opacity = ''
      animateChange(this.#fill, ['width'], () => (this.#fill.style.width = `${this.#progress() * 100}%`), move)
      return
    }

    // Indeterminate: one WAAPI keyframe loop (0% -> 100% -> 0%, alternating) does the rhythmic
    // fill/unfill. Where the policy lets nothing loop, rest on the "working" tint instead.
    const rest = () => {
      this.#fill.style.width = '100%'
      this.#fill.style.opacity = '0.5'
    }
    this.#fill.style.opacity = ''
    this.#fill.style.width = '0px'
    const period = this.#period()
    const halfPeriod = Math.max(1, Math.floor(period.durationMs / 2))
    const loop = safeAnimate(this.#fill, [{ width: '0%' }, { width: '100%' }], {
      duration: halfPeriod,
      easing: period.easing,
      iterations: Infinity,
      direction: 'alternate',
    })
    if (loop === undefined) {
      rest()
      return
    }
    this.#loop = loop
    loop.addEventListener('finish', () => {
      if (this.#loop === loop) rest()
    })
  }
}

/**
 * The fill when none is given: the content colour at a quarter strength, as convey's
 * `yieldFillColor`. The fixed 12% black wash it replaces was invisible on a dark surface.
 */
const YIELD_DEFAULT_FILL = 'color-mix(in srgb, currentColor 25%, transparent)'

/** The loop period when the grammar's `yield` is a snap: Kotlin's `yieldPeriodMillis` fallback. */
const YIELD_SNAP_PERIOD_MS = 1100

if (typeof customElements !== 'undefined' && !customElements.get('convey-yield')) {
  customElements.define('convey-yield', ConveyYieldElement)
}
