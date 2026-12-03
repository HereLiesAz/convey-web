import { ConveyElementBase } from './base.js'
import { ConveyMotionPolicy, animateChange, safeAnimate } from './tokens/motion.js'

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
 * - `period` — loop period in ms when `state="indeterminate"` (default `1100`).
 * - `fill-color` — the deformation's fill color, any CSS color. Defaults to a low-alpha
 *   overlay so it reads against any content color without callers needing to match their
 *   own palette.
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
        .fill { position: absolute; inset: 0 auto 0 0; width: 0; pointer-events: none; }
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
    this.#fill.style.backgroundColor = this.getAttribute('fill-color') ?? 'rgba(0, 0, 0, 0.12)'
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
      this.#fill.style.backgroundColor = this.getAttribute('fill-color') ?? 'rgba(0, 0, 0, 0.12)'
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

  #period(): number {
    const raw = this.getAttribute('period')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? n : 1100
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
    const halfPeriod = Math.max(1, Math.floor(this.#period() / 2))
    const loop = safeAnimate(this.#fill, [{ width: '0%' }, { width: '100%' }], {
      duration: halfPeriod,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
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

if (typeof customElements !== 'undefined' && !customElements.get('convey-yield')) {
  customElements.define('convey-yield', ConveyYieldElement)
}
