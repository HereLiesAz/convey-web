import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/scrub-field.js'
import {
  ConveyScrubFieldElement,
  ConveyScrubFieldJobs,
  scrubAllows,
  scrubArrivalFraction,
  scrubCommit,
  scrubCompatible,
  scrubConstrain,
  scrubDecimals,
  scrubFormat,
  scrubKeySteps,
  scrubMetrics,
  scrubParse,
  scrubGridDecimals,
  scrubResolve,
  scrubTetherColor,
  scrubTravel,
  scrubValueFor,
  type ConveyScrubChangeDetail,
} from '../src/components/scrub-field.js'
import { ConveyMotion } from '../src/tokens/motion.js'
import type { ConveySystemElement } from '../src/system.js'

// The same rules and numbers as convey's ConveyScrubFieldTest.kt, then the element's contract
// in jsdom: attributes, ARIA, keys, typing and refusal. Geometry and motion are in
// test-browser/scrub-field.test.ts.

afterEach(() => {
  document.body.innerHTML = ''
})

describe('sizing', () => {
  it('the diameter decides font, padding, dot and line', () => {
    expect(scrubMetrics({ diameter: 60 })).toEqual({ diameter: 60, fontSize: 24, padding: 15, dot: 18, line: 3 })
  })

  it('font size and padding decide the diameter, and from it dot and line', () => {
    const m = scrubMetrics({ fontSize: 16, padding: 8 })
    expect(m.diameter).toBe(36)
    expect(m.fontSize).toBe(16)
    expect(m.padding).toBe(8)
    expect(m.dot).toBeCloseTo(10.8)
    expect(m.line).toBeCloseTo(1.8)
  })

  it('the line is never thinner than 1px', () => {
    expect(scrubMetrics({ diameter: 10 }).line).toBe(1)
  })

  it('a size that cannot be drawn throws', () => {
    expect(() => scrubMetrics({ diameter: 0 })).toThrow(RangeError)
    expect(() => scrubMetrics({ fontSize: 0, padding: 4 })).toThrow(RangeError)
    expect(() => scrubMetrics({ fontSize: 12, padding: -1 })).toThrow(RangeError)
  })
})

describe('colour', () => {
  it('dot and line take the outline when there is one, else the fill, drawn or not', () => {
    expect(scrubTetherColor('red', 'blue', true)).toBe('blue')
    expect(scrubTetherColor('red', 'blue', false)).toBe('red')
  })
})

describe('axis and direction', () => {
  it('a direction must belong to an axis the field moves on', () => {
    expect(scrubCompatible('horizontal', 'left')).toBe(true)
    expect(scrubCompatible('vertical', 'up')).toBe(true)
    expect(scrubCompatible('both', 'down')).toBe(true)
    expect(scrubCompatible('horizontal', 'up')).toBe(false)
    expect(scrubCompatible('vertical', 'right')).toBe(false)
    for (const axis of ['horizontal', 'vertical', 'both'] as const) expect(scrubCompatible(axis, 'bidirectional')).toBe(true)
  })

  it('one axis drops the other', () => {
    expect(scrubConstrain({ x: 12, y: 30 }, 'horizontal', 'bidirectional')).toEqual({ x: 12, y: 0 })
    expect(scrubConstrain({ x: 12, y: 30 }, 'vertical', 'bidirectional')).toEqual({ x: 0, y: 30 })
    expect(scrubConstrain({ x: 12, y: 30 }, 'both', 'bidirectional')).toEqual({ x: 12, y: 30 })
  })

  it('a single direction stops at the centre and restricts only its own axis', () => {
    expect(scrubConstrain({ x: -20, y: 0 }, 'horizontal', 'right')).toEqual({ x: 0, y: 0 })
    expect(scrubConstrain({ x: 0, y: 20 }, 'vertical', 'up')).toEqual({ x: 0, y: 0 })
    expect(scrubConstrain({ x: 0, y: -20 }, 'vertical', 'up')).toEqual({ x: 0, y: -20 })
    expect(scrubConstrain({ x: -15, y: 20 }, 'both', 'up')).toEqual({ x: -15, y: 0 })
  })

  it('right and up count up, left and down count down', () => {
    expect(scrubTravel({ x: 10, y: 0 })).toBe(10)
    expect(scrubTravel({ x: 0, y: -10 })).toBe(10)
    expect(scrubTravel({ x: -10, y: 0 })).toBe(-10)
    expect(scrubTravel({ x: 0, y: 10 })).toBe(-10)
    expect(scrubTravel({ x: 10, y: -10 })).toBe(20)
  })
})

describe('value', () => {
  it('a drag moves the value by sensitivity, then clamps and snaps', () => {
    expect(scrubValueFor(50, { x: 20, y: 0 }, 0.5, 0, 100, 1)).toBe(60)
    expect(scrubValueFor(50, { x: 500, y: 0 }, 0.5, 0, 100, 1)).toBe(100)
    expect(scrubValueFor(50, { x: 0, y: 500 }, 0.5, 0, 100, 1)).toBe(0)
    expect(scrubValueFor(50, { x: 13, y: 0 }, 0.5, 0, 100, 5)).toBe(55)
    expect(scrubValueFor(50, { x: 13, y: 0 }, 0.5, 0, 100, 0)).toBe(56.5)
  })

  it('snaps from the start of the range, without float noise, and reads NaN as the start', () => {
    expect(scrubResolve(12.4, 10, 20, 2.5)).toBe(12.5)
    expect(scrubResolve(0.31, 0, 1, 0.1)).toBe(0.3)
    expect(scrubResolve(Number.NaN, 10, 20, 1)).toBe(10)
  })

  it("keeps the grid on the range start's decimals when they outnumber the step's", () => {
    expect(scrubResolve(1.5, 0.5, 10.5, 1)).toBe(1.5)
    // Stepping down from 1.5 reaches 0.5 instead of sticking.
    expect(scrubResolve(1.5 - 1, 0.5, 10.5, 1)).toBe(0.5)
    expect(scrubResolve(0.35 + 0.1 * 3, 0.05, 1, 0.1)).toBe(0.65)
    expect(scrubGridDecimals(0.5, 1)).toBe(1)
    expect(scrubGridDecimals(0, 0.25)).toBe(2)
    expect(scrubGridDecimals(-2.125, 1)).toBe(3)
  })

  it('a single direction only moves the value one way', () => {
    expect(scrubAllows('up', 5, 6)).toBe(true)
    expect(scrubAllows('up', 5, 4)).toBe(false)
    expect(scrubAllows('left', 5, 4)).toBe(true)
    expect(scrubAllows('left', 5, 6)).toBe(false)
    expect(scrubAllows('bidirectional', 5, 4)).toBe(true)
    expect(scrubAllows('down', 5, 5)).toBe(true)
  })

  it('keys follow the axis and direction', () => {
    expect(scrubKeySteps('ArrowRight', 'horizontal', 'bidirectional')).toBe(1)
    expect(scrubKeySteps('ArrowUp', 'horizontal', 'bidirectional')).toBe(0)
    expect(scrubKeySteps('ArrowUp', 'vertical', 'bidirectional')).toBe(1)
    expect(scrubKeySteps('ArrowDown', 'both', 'bidirectional')).toBe(-1)
    expect(scrubKeySteps('ArrowDown', 'vertical', 'up')).toBe(0)
    expect(scrubKeySteps('PageUp', 'both', 'bidirectional')).toBe(10)
    expect(scrubKeySteps('PageUp', 'horizontal', 'left')).toBe(0)
    expect(scrubKeySteps('PageDown', 'horizontal', 'left')).toBe(-10)
  })
})

describe('text', () => {
  it('decimals come from the step', () => {
    expect(scrubDecimals(1)).toBe(0)
    expect(scrubDecimals(5)).toBe(0)
    expect(scrubDecimals(0.5)).toBe(1)
    expect(scrubDecimals(0.25)).toBe(2)
    expect(scrubDecimals(0)).toBe(2)
  })

  it('format drops trailing zeros and negative zero', () => {
    expect(scrubFormat(42, 0)).toBe('42')
    expect(scrubFormat(42, 2)).toBe('42')
    expect(scrubFormat(42.5, 2)).toBe('42.5')
    expect(scrubFormat(0.25, 2)).toBe('0.25')
    expect(scrubFormat(-3.1, 1)).toBe('-3.1')
    expect(scrubFormat(-0.05, 2)).toBe('-0.05')
    expect(scrubFormat(-0.001, 2)).toBe('0')
  })

  it('parse takes a comma and refuses what is not a number', () => {
    expect(scrubParse(' 3,5 ')).toBe(3.5)
    expect(scrubParse('-12')).toBe(-12)
    expect(scrubParse('')).toBe(null)
    expect(scrubParse('twelve')).toBe(null)
    expect(scrubParse('Infinity')).toBe(null)
    expect(scrubParse('0x10')).toBe(null)
  })

  it('typed numbers are resolved, and refused when they cannot be taken', () => {
    const commit = (text: string, direction: 'bidirectional' | 'up' | 'down' = 'bidirectional') =>
      scrubCommit(text, 50, 0, 100, 5, direction)
    expect(commit('63')).toEqual({ kind: 'accept', value: 65 })
    expect(commit('400')).toEqual({ kind: 'accept', value: 100 })
    expect(commit('lots')).toEqual({ kind: 'refuse' })
    expect(commit('40', 'up')).toEqual({ kind: 'refuse' })
    expect(commit('40', 'down')).toEqual({ kind: 'accept', value: 40 })
  })
})

describe('arrival', () => {
  it('a dot already inside the field, or a snap, arrives at once', () => {
    expect(scrubArrivalFraction(ConveyMotion.Elastic, 10, 28)).toBe(0)
    expect(scrubArrivalFraction({ kind: 'snap' }, 200, 28)).toBe(0)
  })

  it('a tween arrives in proportion; a spring arrives early in its settle time', () => {
    expect(scrubArrivalFraction({ kind: 'tween', durationMillis: 300, easing: 'linear' }, 100, 25)).toBeCloseTo(0.75)
    const f = scrubArrivalFraction({ kind: 'spring', stiffness: 260, dampingRatio: 0.38 }, 200, 28)
    expect(f).toBeGreaterThan(0)
    expect(f).toBeLessThan(0.3)
  })
})

describe('<convey-scrub-field>', () => {
  function mount(attrs = ''): ConveyScrubFieldElement {
    document.body.innerHTML = `<convey-scrub-field label="Tempo" value="50" ${attrs}></convey-scrub-field>`
    return document.querySelector('convey-scrub-field') as ConveyScrubFieldElement
  }
  const text = (el: ConveyScrubFieldElement) => el.shadowRoot!.querySelector('.text')!.textContent
  const input = (el: ConveyScrubFieldElement) => el.shadowRoot!.querySelector('input') as HTMLInputElement
  const field = (el: ConveyScrubFieldElement) => el.shadowRoot!.querySelector('.field') as HTMLElement
  const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  function changes(el: Element, type = 'convey-change'): number[] {
    const out: number[] = []
    el.addEventListener(type, (e) => out.push((e as CustomEvent<ConveyScrubChangeDetail>).detail.value))
    return out
  }

  it('is a named spinbutton that says its value', () => {
    const el = mount('min="20" max="300"')
    expect(el.getAttribute('role')).toBe('spinbutton')
    expect(el.getAttribute('aria-label')).toBe('Tempo')
    expect(el.getAttribute('aria-valuenow')).toBe('50')
    expect(el.getAttribute('aria-valuemin')).toBe('20')
    expect(el.getAttribute('aria-valuemax')).toBe('300')
    expect(el.getAttribute('aria-valuetext')).toBe('50')
    expect(el.tabIndex).toBe(0)
    expect(text(el)).toBe('50')
  })

  it('sizes itself from the diameter, or from font size and padding', () => {
    const el = mount('diameter="60"')
    expect(field(el).style.height).toBe('60px')
    expect(field(el).style.fontSize).toBe('24px')
    el.setAttribute('font-size', '16')
    el.setAttribute('padding', '8')
    expect(field(el).style.height).toBe('36px')
    expect(field(el).style.fontSize).toBe('16px')
  })

  it('colours the dot and line with the outline, else the fill even when the fill is hidden', () => {
    const el = mount('fill-color="rgb(255, 0, 0)" outline-color="rgb(0, 0, 255)" no-fill')
    const dot = el.shadowRoot!.querySelector('.dot') as HTMLElement
    const line = el.shadowRoot!.querySelector('.line') as HTMLElement
    expect(field(el).style.background).toBe('transparent')
    expect(dot.style.background).toBe('rgb(255, 0, 0)')
    el.setAttribute('outline', '')
    expect(dot.style.background).toBe('rgb(0, 0, 255)')
    expect(line.style.background).toBe('rgb(0, 0, 255)')
  })

  it('reports by default and sets its own value only with auto', () => {
    const el = mount()
    const seen = changes(el)
    key(el, 'ArrowRight')
    expect(seen).toEqual([51])
    expect(el.value).toBe(50)
    el.setAttribute('auto', '')
    key(el, 'PageUp')
    expect(seen).toEqual([51, 60])
    expect(el.value).toBe(60)
    expect(el.getAttribute('aria-valuenow')).toBe('60')
  })

  it('keys follow the axis and direction', () => {
    const el = mount('axis="vertical" direction="up" auto')
    key(el, 'ArrowRight')
    key(el, 'ArrowDown')
    expect(el.value).toBe(50)
    key(el, 'ArrowUp')
    expect(el.value).toBe(51)
  })

  it('a direction for an axis it cannot move on is reported', async () => {
    const errors: unknown[] = []
    const onError = (e: ErrorEvent) => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    try {
      mount('axis="horizontal" direction="up"')
      // Some of the upgrade's reactions run from jsdom's microtask queue; let them report.
      await new Promise((resolve) => setTimeout(resolve, 0))
    } finally {
      window.removeEventListener('error', onError)
    }
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.every((e) => e instanceof RangeError)).toBe(true)
  })

  it('Enter opens the number for typing, and Enter commits it', () => {
    const el = mount('step="5" auto')
    const ends = changes(el, 'convey-change-end')
    key(el, 'Enter')
    expect(el.editing).toBe(true)
    expect(el.hasAttribute('data-editing')).toBe(true)
    expect(input(el).value).toBe('50')
    input(el).value = '63'
    key(input(el), 'Enter')
    expect(el.editing).toBe(false)
    expect(el.value).toBe(65)
    expect(ends).toEqual([65])
    expect(text(el)).toBe('65')
  })

  it('Escape cancels typing', () => {
    const el = mount('auto')
    el.edit()
    input(el).value = '99'
    key(input(el), 'Escape')
    expect(el.value).toBe(50)
  })

  it('text that is not a number is refused and the number stays', () => {
    const el = mount('auto')
    const seen = changes(el)
    el.edit()
    input(el).value = 'lots'
    key(input(el), 'Enter')
    expect(seen).toEqual([])
    expect(el.value).toBe(50)
    expect(text(el)).toBe('50')
  })

  it('a tap opens typing and a drag past the slop scrubs', () => {
    const el = mount('auto')
    const f = field(el)
    const pointer = (type: string, x: number, y = 0) =>
      f.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }), { pointerId: 1 }))
    pointer('pointerdown', 0)
    pointer('pointerup', 2)
    expect(el.editing).toBe(true)
    key(input(el), 'Escape')

    vi.useFakeTimers()
    try {
      pointer('pointerdown', 0)
      pointer('pointermove', 40)
      expect(el.value).toBe(70)
      expect(el.hasAttribute('data-active')).toBe(true)
      pointer('pointerup', 40)
      expect(el.editing).toBe(false)
      vi.advanceTimersByTime(200)
      // No WAAPI in jsdom: the dot goes home after the linger.
      expect(el.hasAttribute('data-active')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a click with no pointer behind it opens typing; a pointer click does not open it twice', () => {
    const el = mount('auto')
    el.click()
    expect(el.editing).toBe(true)
    key(input(el), 'Escape')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    expect(el.editing).toBe(false)
  })

  it('forgets a drag the disconnect cut off, so a reconnected field takes a new pointer', () => {
    const el = mount('auto')
    const f = field(el)
    const pointer = (type: string, id: number, x: number) =>
      f.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, bubbles: true, cancelable: true }), { pointerId: id }))
    pointer('pointerdown', 1, 0)
    pointer('pointermove', 1, 40)
    expect(el.hasAttribute('data-dragging')).toBe(true)
    el.remove()
    expect(el.hasAttribute('data-dragging')).toBe(false)
    document.body.append(el)
    pointer('pointerdown', 2, 0)
    pointer('pointermove', 2, 20)
    expect(el.value).toBe(80)
  })

  it('takes a custom format and parse', () => {
    const el = mount('auto')
    el.format = (v) => `${v} bpm`
    expect(el.getAttribute('aria-valuetext')).toBe('50 bpm')
    el.parse = (t) => (t === 'fast' ? 140 : null)
    el.setAttribute('max', '300')
    el.edit()
    input(el).value = 'fast'
    key(input(el), 'Enter')
    expect(el.value).toBe(140)
  })

  it('registers its four jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-scrub-field label="x"></convey-scrub-field></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyScrubFieldJobs).toEqual(['report', 'confirm', 'invite', 'locate'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
