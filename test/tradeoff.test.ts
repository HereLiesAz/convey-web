import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/tradeoff.js'
import {
  ConveyTradeoffState,
  conveyTradeoffRank,
  tradeoffNextWeight,
  type ConveyTradeoffAxis,
  type ConveyTradeoffElement,
} from '../src/tradeoff.js'

afterEach(() => {
  document.body.innerHTML = ''
})

interface Plan {
  id: string
  priceScore: number
  speedScore: number
}
const cheap: Plan = { id: 'cheap', priceScore: 1.0, speedScore: 0.2 }
const fast: Plan = { id: 'fast', priceScore: 0.2, speedScore: 1.0 }
const axes: ConveyTradeoffAxis<Plan>[] = [
  { id: 'price', label: 'Price', score: (p) => p.priceScore },
  { id: 'speed', label: 'Speed', score: (p) => p.speedScore },
]

describe('tradeoff ranking (convey tradeoffReranksLiveWhenAxisWeightsLean)', () => {
  it('re-ranks live when axis weights lean', () => {
    const state = new ConveyTradeoffState(axes)
    state.setWeight('speed', 3)
    state.setWeight('price', 1)
    const rankedFast = state.rank([cheap, fast])
    expect(rankedFast[0]!.item.id).toBe('fast')
    expect(rankedFast[0]!.winningAxisId).toBe('speed')

    state.setWeight('price', 3)
    state.setWeight('speed', 0)
    const rankedCheap = state.rank([cheap, fast])
    expect(rankedCheap[0]!.item.id).toBe('cheap')
    expect(rankedCheap[0]!.winningAxisId).toBe('price')
  })

  it('composites are the weighted mean, in float32', () => {
    const [a] = conveyTradeoffRank([cheap], axes, new Map([['price', 3], ['speed', 1]]))
    // 0.75 * 1 + 0.25 * 0.2 in 32-bit float arithmetic
    expect(a!.compositeScore).toBe(Math.fround(Math.fround(0.75 * 1) + Math.fround(0.25 * Math.fround(0.2))))
    expect(a!.compositeScore).toBeCloseTo(0.8, 6)
    expect(a!.winningAxisId).toBe('price')
  })

  it('treats a missing weight as 1, a negative one as 0, and normalises by the sum', () => {
    const missing = conveyTradeoffRank([cheap], axes, new Map())
    expect(missing[0]!.compositeScore).toBeCloseTo(0.6, 6)
    const negative = conveyTradeoffRank([cheap], axes, { price: -5, speed: 1 })
    expect(negative[0]!.compositeScore).toBeCloseTo(0.2, 6)
    expect(negative[0]!.winningAxisId).toBe('speed')
  })

  it('with every weight 0 the total is 1 and every composite is 0, the first axis winning', () => {
    const out = conveyTradeoffRank([cheap, fast], axes, { price: 0, speed: 0 })
    expect(out.map((r) => r.compositeScore)).toEqual([0, 0])
    expect(out.map((r) => r.item.id)).toEqual(['cheap', 'fast'])
    expect(out[0]!.winningAxisId).toBe('price')
  })

  it('clamps scores into 0..1 (NaN counts 0), keeps ties stable and breaks axis ties to the first', () => {
    const wild: ConveyTradeoffAxis<number>[] = [
      { id: 'a', label: 'A', score: (n) => n },
      { id: 'b', label: 'B', score: (n) => n },
    ]
    const out = conveyTradeoffRank([5, -3, NaN, 0.5], wild, {})
    expect(out.map((r) => r.item)).toEqual([5, 0.5, -3, NaN])
    expect(out[0]!.compositeScore).toBe(1)
    expect(out[0]!.winningAxisId).toBe('a')
    expect(out[2]!.compositeScore).toBe(0)
  })

  it('with no axes every item scores 0 in its own order and no winner', () => {
    expect(conveyTradeoffRank([3, 1, 2], [], {})).toEqual([
      { item: 3, compositeScore: 0, winningAxisId: null },
      { item: 1, compositeScore: 0, winningAxisId: null },
      { item: 2, compositeScore: 0, winningAxisId: null },
    ])
  })
})

describe('ConveyTradeoffState', () => {
  it('starts every axis at 1, clamps 0..3, and ignores NaN', () => {
    const state = new ConveyTradeoffState(axes)
    expect(state.weightOf('price')).toBe(1)
    expect(state.weightOf('nope')).toBe(1)
    state.setWeight('price', 9)
    expect(state.weightOf('price')).toBe(3)
    state.setWeight('price', -2)
    expect(state.weightOf('price')).toBe(0)
    state.setWeight('price', NaN)
    expect(state.weightOf('price')).toBe(0)
  })

  it('leans 1 -> 2 -> 3 -> 0 -> 1, on the integer part', () => {
    const state = new ConveyTradeoffState(axes)
    expect([1, 2, 3, 4].map(() => state.lean('price'))).toEqual([2, 3, 0, 1])
    expect([0, 1, 2, 3, 2.9, 0.5].map(tradeoffNextWeight)).toEqual([1, 2, 3, 0, 3, 1])
  })
})

describe('<convey-tradeoff>', () => {
  const mount = () => {
    document.body.innerHTML = '<convey-system><convey-tradeoff></convey-tradeoff></convey-system>'
    const el = document.querySelector('convey-tradeoff') as ConveyTradeoffElement<Plan>
    el.axes = axes
    return el
  }
  const pills = (el: ConveyTradeoffElement<Plan>) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]

  it('shows a pill per axis with its weight, fill and name', () => {
    const el = mount()
    expect(pills(el).map((p) => p.textContent)).toEqual(['Price ×1', 'Speed ×1'])
    expect(pills(el)[0]!.getAttribute('aria-label')).toBe('Price weight 1 of 3. Press to adjust')
    expect(pills(el)[0]!.querySelector<HTMLElement>('.fill')!.style.width).toBe(`${(1 / 3) * 100}%`)
  })

  it('leans on press and says which axis changed', () => {
    const el = mount()
    const seen: { axisId: string; weight: number }[] = []
    el.addEventListener('convey-tradeoff-change', (e) => seen.push((e as CustomEvent).detail))
    pills(el)[1]!.click()
    pills(el)[1]!.click()
    expect(pills(el)[1]!.textContent).toBe('Speed ×3')
    expect(pills(el)[1]!.querySelector<HTMLElement>('.fill')!.style.width).toBe('100%')
    expect(seen.map((s) => [s.axisId, s.weight])).toEqual([['speed', 2], ['speed', 3]])
    expect(el.rank([cheap, fast])[0]!.item.id).toBe('fast')
    pills(el)[1]!.click()
    expect(pills(el)[1]!.querySelector<HTMLElement>('.fill')!.style.width).toBe('0%')
  })
})
