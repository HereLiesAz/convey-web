import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/horizon-line.js'
import {
  ConveyHorizonLineState,
  conveyHorizonPartition,
  horizonLabel,
  type ConveyHorizonLineElement,
} from '../src/horizon-line.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('horizon line (convey horizonLinePartitionsAndExpandsInPlace)', () => {
  it('partitions and expands in place', () => {
    const items = Array.from({ length: 12 }, (_, i) => i + 1)
    const state = new ConveyHorizonLineState(5, 4)
    const [above1, below1] = conveyHorizonPartition(items, state.cutoff)
    expect(above1).toHaveLength(5)
    expect(below1).toHaveLength(7)
    state.expand()
    const [above2, below2] = conveyHorizonPartition(items, state.cutoff)
    expect(above2).toHaveLength(9)
    expect(below2).toHaveLength(3)
  })

  it('clamps the cutoff into the list', () => {
    expect(conveyHorizonPartition([1, 2, 3], -4)).toEqual([[], [1, 2, 3]])
    expect(conveyHorizonPartition([1, 2, 3], 99)).toEqual([[1, 2, 3], []])
    expect(conveyHorizonPartition([], 5)).toEqual([[], []])
  })

  it('validates its arguments as convey does', () => {
    expect(() => new ConveyHorizonLineState(-1)).toThrow(RangeError)
    expect(() => new ConveyHorizonLineState(5, 0)).toThrow(RangeError)
    const s = new ConveyHorizonLineState()
    expect([s.cutoff, s.step]).toEqual([5, 5])
  })

  it('moves, expands and collapses without going below 0', () => {
    const s = new ConveyHorizonLineState(5, 5)
    s.collapse()
    s.collapse()
    expect(s.cutoff).toBe(0)
    s.moveTo(-3)
    expect(s.cutoff).toBe(0)
    s.moveTo(8)
    s.expand(2)
    expect(s.cutoff).toBe(10)
    s.expand(-100)
    expect(s.cutoff).toBe(0)
  })

  it('labels the bar', () => {
    expect(horizonLabel(42)).toBe('42 below your bar · Show more')
  })
})

describe('<convey-horizon-line>', () => {
  const mount = (attrs: string) => {
    document.body.innerHTML = `<convey-system><convey-horizon-line ${attrs}></convey-horizon-line></convey-system>`
    return document.querySelector('convey-horizon-line') as ConveyHorizonLineElement
  }
  const wrap = (el: ConveyHorizonLineElement) => el.shadowRoot!.querySelector('.wrap') as HTMLElement
  const bar = (el: ConveyHorizonLineElement) => el.shadowRoot!.querySelector('button') as HTMLButtonElement

  it('shows one live-region button with the convey label while something is below', () => {
    const el = mount('below-count="42"')
    expect(wrap(el).hidden).toBe(false)
    expect(bar(el).textContent).toBe('42 below your bar · Show more')
    expect(bar(el).getAttribute('aria-live')).toBe('polite')
  })

  it('is gone at 0 below, and back when something is', () => {
    const el = mount('below-count="0"')
    expect(wrap(el).hidden).toBe(true)
    el.belowCount = 3
    expect(wrap(el).hidden).toBe(false)
    el.setAttribute('below-count', '0')
    expect(wrap(el).hidden).toBe(true)
  })

  it('expands its state by step on press, and says so', () => {
    const el = mount('below-count="7" cutoff="5" step="4"')
    const seen: unknown[] = []
    el.addEventListener('convey-horizon-expand', (e) => seen.push((e as CustomEvent).detail))
    bar(el).click()
    expect(el.state.cutoff).toBe(9)
    expect(seen).toEqual([{ cutoff: 9, step: 4 }])
    expect(el.partition([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])[1]).toHaveLength(3)
  })

  it('falls back to 5 and 5 for bad attributes', () => {
    const el = mount('below-count="2" cutoff="-3" step="0"')
    expect([el.state.cutoff, el.state.step]).toEqual([5, 5])
  })
})
