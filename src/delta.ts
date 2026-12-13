import { ConveyElementBase } from './base.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, alpha, employ, f32 } from './invention-support.js'

/**
 * ConveyDelta: baseline-relative reading for exploration and comparison UIs. The web port of
 * convey's `ConveyDelta`.
 *
 * Setting any item as the anchor re-expresses every other item's numbers relative to it ("-$40",
 * "+12 min", "Same"), so differences read at a glance without a comparison table.
 *
 * ```html
 * <convey-delta candidate="160" baseline="200" prefix="$"></convey-delta>   <!-- -$40, favourable -->
 * <convey-delta candidate="42" baseline="30" suffix=" min"></convey-delta>  <!-- +12 min, unfavourable -->
 * <convey-delta candidate="42" suffix=" min"></convey-delta>                <!-- 42 min: no anchor, raw -->
 * ```
 *
 * Attributes: `candidate` (number; the element is empty without a finite one), `baseline` (number;
 * absent or not a number means no anchor, so the raw value shows), `prefix`, `suffix`,
 * `higher-is-better` (presence; convey's `lowerIsBetter = false`, since an absent boolean cannot
 * default to true). A change is favourable when it is on the better side of the baseline by at
 * least 0.005: primary colour; "Same" is the content colour at 70 %; anything else is the error
 * colour. The text cross-fades with the grammar's `morph` meaning when it changes (not under
 * reduced motion). The text is the element's accessible name, as in convey.
 */

/** Everything a delta readout does (`employment.jobs`). */
export const ConveyDeltaJobs: readonly ConveyJob[] = ['report', 'confirm', 'warn', 'identify']

/** Differences smaller than this are "Same" (convey's `0.005f`). */
export const DELTA_SAME_THRESHOLD = f32(0.005)

/** Kotlin `Float.roundToInt()`: nearest, ties toward positive infinity; NaN throws. */
function roundToInt(n: number): number {
  if (Number.isNaN(n)) throw new RangeError('Cannot round NaN to an integer')
  return Math.round(n)
}

/**
 * Pure formatting of `candidate` relative to `baseline`: "Same" within 0.005, else a sign, the
 * `prefix`, the rounded magnitude and the `suffix` ("-$40", "+12 min"). Convey's `conveyDeltaText`,
 * in 32-bit float arithmetic. The magnitude is rounded, so a difference of 0.4 reads "+0".
 */
export function conveyDeltaText(candidate: number, baseline: number, prefix = '', suffix = ''): string {
  const diff = f32(f32(candidate) - f32(baseline))
  if (Math.abs(diff) < DELTA_SAME_THRESHOLD) return 'Same'
  const sign = diff > 0 ? '+' : '-'
  return `${sign}${prefix}${roundToInt(Math.abs(diff))}${suffix}`
}

/** What a readout says: the raw value with no baseline, else the delta (convey's `ConveyDeltaReadout`). */
export function conveyDeltaReading(
  candidate: number,
  baseline: number | null,
  prefix = '',
  suffix = '',
): string {
  return baseline === null ? `${prefix}${roundToInt(f32(candidate))}${suffix}` : conveyDeltaText(candidate, baseline, prefix, suffix)
}

/** Whether `candidate` is on the better side of `baseline` by at least the threshold. */
export function conveyDeltaFavorable(candidate: number, baseline: number | null, lowerIsBetter = true): boolean {
  if (baseline === null) return false
  const c = f32(candidate)
  const b = f32(baseline)
  return lowerIsBetter ? c < f32(b - DELTA_SAME_THRESHOLD) : c > f32(b + DELTA_SAME_THRESHOLD)
}

/** State holder tracking the current comparison anchor item (identity is `Object.is`). */
export class ConveyDeltaState<Item = unknown> extends Emitter {
  #anchor: Item | null = null

  get anchor(): Item | null {
    return this.#anchor
  }
  selectAnchor(item: Item | null): void {
    this.#anchor = item
    this.notify()
  }
  toggleAnchor(item: Item): void {
    this.#anchor = Object.is(this.#anchor, item) ? null : item
    this.notify()
  }
}

const number = (value: string | null): number | null => {
  if (value === null || value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export class ConveyDeltaElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['candidate', 'baseline', 'prefix', 'suffix', 'higher-is-better']
  }

  #text!: HTMLElement
  #box!: HTMLElement
  #release: (() => void) | undefined
  #shown: string | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        :host([hidden]) { display: none; }
        .box {
          display: inline-block; font-size: 0.75rem; font-weight: 500; padding: 0.125rem 0.375rem;
          border: 1px solid var(--delta-border, transparent);
          color: var(--delta-color, inherit);
          ${followShape('control', '0.375rem')}
        }
      </style>
      <span class="box" part="readout"><span class="text"></span></span>
    `
    this.#box = shadow.querySelector('.box')!
    this.#text = shadow.querySelector('.text')!
  }

  get candidate(): number | null {
    return number(this.getAttribute('candidate'))
  }
  set candidate(value: number | null) {
    if (value === null) this.removeAttribute('candidate')
    else this.setAttribute('candidate', String(value))
  }
  get baseline(): number | null {
    return number(this.getAttribute('baseline'))
  }
  set baseline(value: number | null) {
    if (value === null) this.removeAttribute('baseline')
    else this.setAttribute('baseline', String(value))
  }

  connectedCallback(): void {
    this.#release = employ(this, ConveyDeltaJobs)
    this.#render(false)
  }
  disconnectedCallback(): void {
    this.#release?.()
  }
  attributeChangedCallback(): void {
    if (this.isConnected) this.#render(true)
  }

  #render(animate: boolean): void {
    const candidate = this.candidate
    const baseline = this.baseline
    const prefix = this.getAttribute('prefix') ?? ''
    const suffix = this.getAttribute('suffix') ?? ''
    if (candidate === null) {
      this.#text.textContent = ''
      this.#shown = undefined
      return
    }
    const text = conveyDeltaReading(candidate, baseline, prefix, suffix)
    const favorable = conveyDeltaFavorable(candidate, baseline, !this.hasAttribute('higher-is-better'))
    const color =
      baseline === null
        ? 'currentColor'
        : favorable
          ? ConveyColorVar.Primary
          : text === 'Same'
            ? alpha('currentColor', 70)
            : ConveyColorVar.Error
    this.#box.style.setProperty('--delta-color', color)
    this.#box.style.setProperty('--delta-border', alpha(color, 35))
    this.setAttribute('data-tone', baseline === null ? 'raw' : favorable ? 'favorable' : text === 'Same' ? 'same' : 'unfavorable')
    if (text === this.#shown) return
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    const fresh = this.#shown !== undefined
    this.#text.textContent = text
    // The new text enters from transparent; `safeAnimate` plays nothing under reduced motion.
    if (animate && fresh) safeAnimate(this.#text, [{ opacity: 0 }, { opacity: 1 }], { duration: durationMs, easing })
    this.#shown = text
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-delta')) {
  customElements.define('convey-delta', ConveyDeltaElement)
}
