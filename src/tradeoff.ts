import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { animateChange, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, alpha, employ, f32 } from './invention-support.js'

/**
 * ConveyTradeoff: multi-axis live ranking for exploration and comparison UIs. The web port of
 * convey's `ConveyTradeoff`.
 *
 * It replaces the single-column "Sort by" dropdown: lean on any combination of declared axes and
 * the catalog re-ranks in place, naming each item's strongest contributing axis.
 *
 * ```html
 * <convey-tradeoff id="lean"></convey-tradeoff>
 * <script>
 *   const lean = document.getElementById('lean')
 *   lean.axes = [
 *     { id: 'price', label: 'Price', score: (p) => p.priceScore },
 *     { id: 'speed', label: 'Speed', score: (p) => p.speedScore },
 *   ]
 *   lean.addEventListener('convey-tradeoff-change', () => render(lean.rank(plans)))
 * </script>
 * ```
 *
 * Each axis is a pill "Price ×1" whose fill (a tint across the pill, `weight / 3` of its width)
 * shows the weight; pressing it cycles the weight 1, 2, 3, 0, 1 (convey's `lean`). The pill is a
 * button named "Price weight 1 of 3. Press to adjust". The fill animates with the grammar's
 * `morph` meaning and just appears under reduced motion.
 *
 * Properties: `axes` (array of `{ id, label, score }`), `state` (a `ConveyTradeoffState`), `rank(items)`
 * (the ranking). Event: `convey-tradeoff-change` (`detail.axisId`, `detail.weight`, `detail.weights`).
 */

/** Everything a tradeoff bar does (`employment.jobs`). */
export const ConveyTradeoffJobs: readonly ConveyJob[] = ['report', 'group', 'confirm', 'invite']

/** The heaviest an axis leans (convey's `coerceIn(0f, 3f)`). */
export const TRADEOFF_MAX_WEIGHT = 3

/** One normalised scoring axis (`0..1`, higher is better) over `Item`. */
export interface ConveyTradeoffAxis<Item = unknown> {
  readonly id: string
  readonly label: string
  readonly score: (item: Item) => number
}

/** One ranked result with its composite score and winning axis id. */
export interface ConveyTradeoffRanked<Item = unknown> {
  readonly item: Item
  readonly compositeScore: number
  readonly winningAxisId: string | null
}

const clamp01 = (n: number): number => (Number.isNaN(n) ? 0 : n < 0 ? 0 : n > 1 ? 1 : n)

/**
 * Pure multi-axis weighted ranking over `items`, convey's `conveyTradeoffRank`, in 32-bit float
 * arithmetic so the composites are convey's. A missing weight is 1, a negative one 0; weights are
 * normalised by their sum (1 when it is 0); a score is clamped into 0..1 (a NaN score counts 0).
 * The strongest contributing axis wins, the first of equals; the sort is stable and descending.
 * With no axes every item scores 0 with no winner, in its own order.
 */
export function conveyTradeoffRank<Item>(
  items: readonly Item[],
  axes: readonly ConveyTradeoffAxis<Item>[],
  weights: ReadonlyMap<string, number> | Readonly<Record<string, number>>,
): ConveyTradeoffRanked<Item>[] {
  if (axes.length === 0) return items.map((item) => ({ item, compositeScore: 0, winningAxisId: null }))
  const weightOf = (id: string): number => {
    const w = weights instanceof Map ? weights.get(id) : (weights as Record<string, number>)[id]
    return f32(Math.max(w ?? 1, 0))
  }
  let total = 0
  for (const axis of axes) total += weightOf(axis.id)
  const totalWeight = f32(total)
  const norm = totalWeight > 0 ? totalWeight : 1
  return items
    .map((item) => {
      let sum = 0
      let best: string | null = null
      let bestContribution = -1
      for (const axis of axes) {
        const w = f32(weightOf(axis.id) / norm)
        const s = f32(clamp01(axis.score(item)))
        const contribution = f32(w * s)
        sum = f32(sum + contribution)
        if (contribution > bestContribution) {
          bestContribution = contribution
          best = axis.id
        }
      }
      return { item, compositeScore: sum, winningAxisId: best }
    })
    .sort((a, b) => b.compositeScore - a.compositeScore)
}

/** The next weight of the cycle 1, 2, 3, 0, 1 (convey's `lean`, on the weight's integer part). */
export function tradeoffNextWeight(weight: number): number {
  switch (Math.trunc(weight)) {
    case 0:
      return 1
    case 1:
      return 2
    case 2:
      return 3
    default:
      return 0
  }
}

/** State holder for `<convey-tradeoff>`: the axes and a weight for each (1 until changed). */
export class ConveyTradeoffState<Item = unknown> extends Emitter {
  readonly axes: readonly ConveyTradeoffAxis<Item>[]
  #weights = new Map<string, number>()

  constructor(axes: readonly ConveyTradeoffAxis<Item>[]) {
    super()
    this.axes = axes
    for (const axis of axes) this.#weights.set(axis.id, 1)
  }

  /** The current weights, by axis id. */
  get weights(): ReadonlyMap<string, number> {
    return this.#weights
  }
  weightOf(axisId: string): number {
    return this.#weights.get(axisId) ?? 1
  }
  /** Sets a weight, clamped into 0..3 (a NaN is ignored). */
  setWeight(axisId: string, weight: number): void {
    if (Number.isNaN(weight)) return
    this.#weights.set(axisId, f32(Math.min(Math.max(weight, 0), TRADEOFF_MAX_WEIGHT)))
    this.notify()
  }
  /** Cycles an axis weight 1 -> 2 -> 3 -> 0 -> 1 and returns the new weight. */
  lean(axisId: string): number {
    const next = tradeoffNextWeight(this.weightOf(axisId))
    this.setWeight(axisId, next)
    return next
  }
  rank(items: readonly Item[]): ConveyTradeoffRanked<Item>[] {
    return conveyTradeoffRank(items, this.axes, this.#weights)
  }
}

export interface ConveyTradeoffChangeDetail {
  axisId: string
  weight: number
  weights: Record<string, number>
}

export class ConveyTradeoffElement<Item = unknown> extends ConveyElementBase {
  #root!: HTMLElement
  #state = new ConveyTradeoffState<Item>([])
  #unsubscribe: (() => void) | undefined
  #release: (() => void) | undefined
  #last: string | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .bar { display: flex; flex-wrap: wrap; gap: 0.5rem; }
        button {
          position: relative; overflow: hidden; font: inherit; font-size: 0.8125rem; color: inherit;
          background: transparent; cursor: pointer; padding: 0.375rem 0.625rem;
          border: 1px solid ${alpha('currentColor', 28)};
          ${followShape('control', '0.625rem')}
        }
        .fill { position: absolute; inset-block: 0; inset-inline-start: 0; width: 0; background: ${alpha(ConveyColorVar.Primary, 22)}; pointer-events: none; }
        .text { position: relative; }
      </style>
      <div class="bar" part="bar" role="group"></div>
    `
    this.#root = shadow.querySelector('.bar')!
    this.#root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button[data-axis]') as HTMLElement | null
      if (!button) return
      this.#last = button.dataset.axis
      this.#state.lean(button.dataset.axis!)
    })
    this.#subscribe()
  }

  get state(): ConveyTradeoffState<Item> {
    return this.#state
  }
  set state(value: ConveyTradeoffState<Item>) {
    this.#unsubscribe?.()
    this.#state = value
    this.#subscribe()
    this.#build()
  }

  get axes(): readonly ConveyTradeoffAxis<Item>[] {
    return this.#state.axes
  }
  set axes(value: readonly ConveyTradeoffAxis<Item>[]) {
    this.state = new ConveyTradeoffState(value)
  }

  /** Ranks `items` by the current weights. */
  rank(items: readonly Item[]): ConveyTradeoffRanked<Item>[] {
    return this.#state.rank(items)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['axes', 'state'])
    this.#release = employ(this, ConveyTradeoffJobs)
    if (!this.#root.hasAttribute('aria-label')) this.#root.setAttribute('aria-label', 'Tradeoff')
    this.#build()
  }

  disconnectedCallback(): void {
    this.#release?.()
  }

  #subscribe(): void {
    this.#unsubscribe = this.#state.onChange(() => {
      this.#paint(true)
      const axisId = this.#last ?? ''
      this.#last = undefined
      this.dispatchEvent(
        new CustomEvent<ConveyTradeoffChangeDetail>('convey-tradeoff-change', {
          detail: { axisId, weight: this.#state.weightOf(axisId), weights: Object.fromEntries(this.#state.weights) },
          bubbles: true,
        }),
      )
    })
  }

  #build(): void {
    this.#root.replaceChildren(
      ...this.#state.axes.map((axis) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.axis = axis.id
        const fill = document.createElement('span')
        fill.className = 'fill'
        const text = document.createElement('span')
        text.className = 'text'
        button.append(fill, text)
        return button
      }),
    )
    this.#paint(false)
  }

  #paint(animate: boolean): void {
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    for (const button of this.#root.querySelectorAll<HTMLElement>('button')) {
      const axis = this.#state.axes.find((a) => a.id === button.dataset.axis)!
      const w = this.#state.weightOf(axis.id)
      const fill = button.querySelector<HTMLElement>('.fill')!
      const frac = Math.min(Math.max(w / TRADEOFF_MAX_WEIGHT, 0), 1)
      button.querySelector('.text')!.textContent = `${axis.label} ×${Math.trunc(w)}`
      button.setAttribute('aria-label', `${axis.label} weight ${Math.trunc(w)} of 3. Press to adjust`)
      button.dataset.weight = String(Math.trunc(w))
      animateChange(fill, ['width'], () => (fill.style.width = `${frac * 100}%`), {
        duration: durationMs,
        easing,
        animate,
      })
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-tradeoff')) {
  customElements.define('convey-tradeoff', ConveyTradeoffElement)
}
