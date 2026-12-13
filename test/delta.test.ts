import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/delta.js'
import {
  ConveyDeltaState,
  conveyDeltaFavorable,
  conveyDeltaReading,
  conveyDeltaText,
  type ConveyDeltaElement,
} from '../src/delta.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('conveyDeltaText (convey deltaFormatsRelativeDifferencesCleanly)', () => {
  it('formats relative differences', () => {
    expect(conveyDeltaText(160, 200, '$')).toBe('-$40')
    expect(conveyDeltaText(42, 30, '', ' min')).toBe('+12 min')
    expect(conveyDeltaText(100, 100, '$')).toBe('Same')
  })

  it('is Same under 0.005, and rounds the magnitude (a 0.4 difference reads +0)', () => {
    expect(conveyDeltaText(100.004, 100)).toBe('Same')
    expect(conveyDeltaText(100.4, 100)).toBe('+0')
    expect(conveyDeltaText(100.5, 100)).toBe('+1')
    expect(conveyDeltaText(99.5, 100)).toBe('-1')
    expect(conveyDeltaText(98.4, 100, '', 'x')).toBe('-2x')
  })

  it('does its arithmetic in 32-bit floats, as Kotlin does', () => {
    // 0.1f + 0.2f differences: in doubles 0.30000000000000004 - 0.3 would not be "Same" at 1e-17 either,
    // but a float32 diff of 16777217 - 16777216 is 0 (16777217 is not a float32).
    expect(conveyDeltaText(16777217, 16777216)).toBe('Same')
  })

  it('throws on NaN, where Kotlin cannot round it', () => {
    expect(() => conveyDeltaText(NaN, 1)).toThrow(RangeError)
  })
})

describe('reading and favourability', () => {
  it('shows the raw rounded value with no baseline, else the delta', () => {
    expect(conveyDeltaReading(41.6, null, '$', '/mo')).toBe('$42/mo')
    expect(conveyDeltaReading(-2.5, null)).toBe('-2')
    expect(conveyDeltaReading(160, 200, '$')).toBe('-$40')
  })

  it('favours lower by default, higher on request, by at least 0.005', () => {
    expect(conveyDeltaFavorable(1, null)).toBe(false)
    expect(conveyDeltaFavorable(160, 200)).toBe(true)
    expect(conveyDeltaFavorable(240, 200)).toBe(false)
    expect(conveyDeltaFavorable(240, 200, false)).toBe(true)
    expect(conveyDeltaFavorable(200, 200)).toBe(false)
    expect(conveyDeltaFavorable(199.999, 200)).toBe(false)
  })
})

describe('ConveyDeltaState', () => {
  it('selects, toggles and clears the anchor', () => {
    const state = new ConveyDeltaState<{ n: number }>()
    const a = { n: 1 }
    const b = { n: 2 }
    expect(state.anchor).toBeNull()
    state.toggleAnchor(a)
    expect(state.anchor).toBe(a)
    state.toggleAnchor(b)
    expect(state.anchor).toBe(b)
    state.toggleAnchor(b)
    expect(state.anchor).toBeNull()
    state.selectAnchor(a)
    state.selectAnchor(null)
    expect(state.anchor).toBeNull()
  })
})

describe('<convey-delta>', () => {
  const mount = (attrs: string) => {
    document.body.innerHTML = `<convey-system><convey-delta ${attrs}></convey-delta></convey-system>`
    return document.querySelector('convey-delta') as ConveyDeltaElement
  }
  const text = (el: ConveyDeltaElement) => el.shadowRoot!.querySelector('.text')!.textContent

  it('reads relative to the baseline, with its tone', () => {
    const el = mount('candidate="160" baseline="200" prefix="$"')
    expect(text(el)).toBe('-$40')
    expect(el.dataset.tone).toBe('favorable')
    el.setAttribute('candidate', '240')
    expect(text(el)).toBe('+$40')
    expect(el.dataset.tone).toBe('unfavorable')
    el.setAttribute('candidate', '200')
    expect(text(el)).toBe('Same')
    expect(el.dataset.tone).toBe('same')
  })

  it('reads raw with no baseline, and goes empty without a candidate', () => {
    const el = mount('candidate="42" suffix=" min"')
    expect(text(el)).toBe('42 min')
    expect(el.dataset.tone).toBe('raw')
    el.removeAttribute('candidate')
    expect(text(el)).toBe('')
    el.setAttribute('candidate', 'abc')
    expect(text(el)).toBe('')
  })

  it('higher-is-better flips favourability', () => {
    const el = mount('candidate="240" baseline="200" higher-is-better')
    expect(el.dataset.tone).toBe('favorable')
  })

  it('exposes candidate and baseline as numbers', () => {
    const el = mount('candidate="3" baseline="2.5"')
    expect(el.candidate).toBe(3)
    expect(el.baseline).toBe(2.5)
    el.baseline = null
    expect(el.hasAttribute('baseline')).toBe(false)
  })
})
