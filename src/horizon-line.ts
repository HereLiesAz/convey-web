import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, employ } from './invention-support.js'

/**
 * ConveyHorizonLine: draggable cut-off bar for ranked catalogs. The web port of convey's
 * `ConveyHorizonLine`.
 *
 * It replaces pagination ("1 2 3 ... 47") and scrolling past 200 irrelevant items: the items above
 * the horizon stay full-size and live, everything below folds into one calm bar ("42 below your
 * bar · Show more") that unfolds `step` more candidates in place when pressed.
 *
 * ```html
 * <convey-horizon-line id="h" below-count="42" step="5"></convey-horizon-line>
 * <script>
 *   const h = document.getElementById('h')
 *   h.addEventListener('convey-horizon-expand', () => render(h.partition(items)))
 * </script>
 * ```
 *
 * The bar is one button (native Enter and Space), a polite live region, named by its label. It
 * folds away (grows and shrinks vertically, with the grammar's `reveal` and `dismiss` meanings)
 * when nothing is below; under reduced motion it just appears and goes.
 *
 * Attributes: `below-count` (how many candidates sit below the bar; the element is hidden at 0),
 * `cutoff` (the initial count above the bar, default 5), `step` (default 5; at least 1). Pressing
 * the bar calls `state.expand()` and fires `convey-horizon-expand` (`detail.cutoff`,
 * `detail.step`); the caller recomputes `below-count`, as in convey. `partition(items)` splits a
 * list at the current cutoff. `state` is a `ConveyHorizonLineState`, shareable.
 *
 * convey's "draggable" is its kdoc's phrase; its composable is the press-to-expand bar only, and
 * so is this.
 */

/** Everything a horizon cut-off bar does (`employment.jobs`). */
export const ConveyHorizonLineJobs: readonly ConveyJob[] = ['separate', 'report', 'group', 'invite']

/** Pure partition of `items` into `[aboveBar, belowBar]` at `cutoff` (clamped into 0..length). */
export function conveyHorizonPartition<T>(items: readonly T[], cutoff: number): [T[], T[]] {
  const c = Math.min(Math.max(Math.trunc(cutoff), 0), items.length)
  return [items.slice(0, c), items.slice(c)]
}

/** The bar's label (convey's): "42 below your bar · Show more". */
export function horizonLabel(belowCount: number): string {
  return `${belowCount} below your bar · Show more`
}

/** State holder for `<convey-horizon-line>`. */
export class ConveyHorizonLineState extends Emitter {
  #cutoff: number
  readonly step: number

  constructor(initialCutoff = 5, step = 5) {
    super()
    if (!(initialCutoff >= 0)) throw new RangeError(`initialCutoff must be non-negative, was ${initialCutoff}`)
    if (!(step >= 1)) throw new RangeError(`step must be at least 1, was ${step}`)
    this.#cutoff = Math.trunc(initialCutoff)
    this.step = Math.trunc(step)
  }

  get cutoff(): number {
    return this.#cutoff
  }
  moveTo(count: number): void {
    this.#cutoff = Math.max(Math.trunc(count), 0)
    this.notify()
  }
  expand(by: number = this.step): void {
    this.#cutoff = Math.max(this.#cutoff + Math.trunc(by), 0)
    this.notify()
  }
  collapse(by: number = this.step): void {
    this.#cutoff = Math.max(this.#cutoff - Math.trunc(by), 0)
    this.notify()
  }
}

export interface ConveyHorizonExpandDetail {
  cutoff: number
  step: number
}

export class ConveyHorizonLineElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['below-count', 'cutoff', 'step']
  }

  #wrap!: HTMLElement
  #button!: HTMLButtonElement
  #state: ConveyHorizonLineState | undefined
  #unsubscribe: (() => void) | undefined
  #release: (() => void) | undefined
  #visible = false
  #started = false
  #animation: Animation | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .wrap { overflow: hidden; }
        .wrap[hidden] { display: none; }
        button {
          display: flex; width: 100%; box-sizing: border-box; justify-content: center; align-items: center;
          font: inherit; font-size: 0.75rem; color: inherit; cursor: pointer; border: 0;
          padding: 0.5rem 0.875rem; background: ${ConveyColorVar.SurfaceContainerLow};
          ${followShape('control', '0.625rem')}
        }
      </style>
      <div class="wrap" hidden><button type="button" part="bar" aria-live="polite"></button></div>
    `
    this.#wrap = shadow.querySelector('.wrap')!
    this.#button = shadow.querySelector('button')!
    this.#button.addEventListener('click', () => {
      const state = this.state
      state.expand()
      this.dispatchEvent(
        new CustomEvent<ConveyHorizonExpandDetail>('convey-horizon-expand', {
          detail: { cutoff: state.cutoff, step: state.step },
          bubbles: true,
        }),
      )
    })
  }

  get state(): ConveyHorizonLineState {
    if (!this.#state) this.state = new ConveyHorizonLineState(this.#int('cutoff', 5, 0), this.#int('step', 5, 1))
    return this.#state!
  }
  set state(value: ConveyHorizonLineState) {
    this.#unsubscribe?.()
    this.#state = value
    this.#unsubscribe = value.onChange(() => {})
  }

  get belowCount(): number {
    return this.#int('below-count', 0, 0)
  }
  set belowCount(value: number) {
    this.setAttribute('below-count', String(Math.max(Math.trunc(value), 0)))
  }

  /** Splits `items` at the current cutoff into the live part and the folded tail. */
  partition<T>(items: readonly T[]): [T[], T[]] {
    return conveyHorizonPartition(items, this.state.cutoff)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'belowCount'])
    this.#release = employ(this, ConveyHorizonLineJobs)
    this.#sync(false)
    this.#started = true
  }
  disconnectedCallback(): void {
    this.#release?.()
    this.#animation?.cancel()
  }
  attributeChangedCallback(name: string): void {
    if (name === 'below-count' && this.isConnected) this.#sync(this.#started)
  }

  #int(attribute: string, fallback: number, min: number): number {
    const raw = this.getAttribute(attribute)
    const n = raw === null || raw.trim() === '' ? NaN : Number(raw)
    return Number.isFinite(n) && n >= min ? Math.trunc(n) : fallback
  }

  #sync(animate: boolean): void {
    const count = this.belowCount
    this.#button.textContent = horizonLabel(count)
    const visible = count > 0
    if (visible === this.#visible && this.#started) return
    this.#visible = visible
    this.#animation?.cancel()
    this.#animation = undefined
    const wrap = this.#wrap
    if (visible) {
      wrap.hidden = false
      if (!animate) return
      const { durationMs, easing } = toCss(grammarOf(this).get('reveal'))
      const height = wrap.offsetHeight
      this.#animation = safeAnimate(wrap, [{ height: '0px' }, { height: `${height}px` }], { duration: durationMs, easing })
    } else {
      if (!animate || wrap.hidden) {
        wrap.hidden = true
        return
      }
      const { durationMs, easing } = toCss(grammarOf(this).get('dismiss'))
      const height = wrap.offsetHeight
      const anim = safeAnimate(wrap, [{ height: `${height}px` }, { height: '0px' }], { duration: durationMs, easing })
      if (!anim) {
        wrap.hidden = true
        return
      }
      this.#animation = anim
      anim.addEventListener('finish', () => {
        if (!this.#visible) wrap.hidden = true
      })
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-horizon-line')) {
  customElements.define('convey-horizon-line', ConveyHorizonLineElement)
}
