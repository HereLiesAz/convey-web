import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/lens.js'
import '../src/tradeoff.js'
import '../src/delta.js'
import '../src/horizon-line.js'
import '../src/strata.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyLensElement } from '../src/lens.js'
import type { ConveyTradeoffElement } from '../src/tradeoff.js'
import type { ConveyDeltaElement } from '../src/delta.js'
import type { ConveyHorizonLineElement } from '../src/horizon-line.js'
import type { ConveyStrataElement } from '../src/strata.js'
import { ConveyStrataState } from '../src/strata.js'

// With `prefers-reduced-motion: reduce`: nothing scales, fades or folds in time. The state is
// still told (outline, markers, fill width, hidden), at once.

afterEach(() => {
  document.body.innerHTML = ''
})

it('runs at rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

it('lens: nothing scales, the outline and the markers still say which is which', () => {
  document.body.innerHTML = `
    <convey-lens attribute-names="Battery,Weight">
      <p><span data-lens-attribute="Battery">20 h</span> <span data-lens-attribute="Weight">1.2 kg</span></p>
    </convey-lens>`
  const el = document.querySelector('convey-lens') as ConveyLensElement
  const [battery, weight] = [...el.querySelectorAll<HTMLElement>('[data-lens-attribute]')]
  el.shadowRoot!.querySelector<HTMLElement>('button')!.click()
  expect(battery!.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(battery!).transform).toBe('none')
  expect(getComputedStyle(weight!).transform).toBe('none')
  expect(battery!.dataset.lens).toBe('highlighted')
  expect(weight!.dataset.lens).toBe('receded')
  expect(getComputedStyle(battery!).boxShadow).not.toBe('none')
})

it('tradeoff: the fill is at its width at once, with no animation', () => {
  document.body.innerHTML = '<convey-tradeoff></convey-tradeoff>'
  const el = document.querySelector('convey-tradeoff') as ConveyTradeoffElement<number>
  el.axes = [{ id: 'p', label: 'Price', score: (n: number) => n }]
  const pill = el.shadowRoot!.querySelector<HTMLElement>('button')!
  const fill = pill.querySelector<HTMLElement>('.fill')!
  pill.click()
  expect(fill.getAnimations()).toHaveLength(0)
  expect(parseFloat(fill.style.width)).toBeCloseTo((2 / 3) * 100, 3)
  expect(fill.getBoundingClientRect().width).toBeCloseTo(((pill.getBoundingClientRect().width - 2) * 2) / 3, 0)
})

it('delta: the text changes with no fade', () => {
  document.body.innerHTML = '<convey-delta candidate="160" baseline="200"></convey-delta>'
  const el = document.querySelector('convey-delta') as ConveyDeltaElement
  const text = el.shadowRoot!.querySelector<HTMLElement>('.text')!
  el.setAttribute('candidate', '260')
  expect(text.textContent).toBe('+60')
  expect(text.getAnimations()).toHaveLength(0)
})

it('horizon line: appears and goes at once', () => {
  document.body.innerHTML = '<convey-horizon-line below-count="0"></convey-horizon-line>'
  const el = document.querySelector('convey-horizon-line') as ConveyHorizonLineElement
  const wrap = el.shadowRoot!.querySelector<HTMLElement>('.wrap')!
  el.belowCount = 3
  expect(wrap.getAnimations()).toHaveLength(0)
  expect(wrap.hidden).toBe(false)
  expect(el.getBoundingClientRect().height).toBeGreaterThan(25)
  el.belowCount = 0
  expect(wrap.hidden).toBe(true)
  expect(el.getBoundingClientRect().height).toBe(0)
})

it('strata: stays at scale 1 when fanned, and the fan shows at once', () => {
  document.body.innerHTML = '<convey-strata></convey-strata>'
  const el = document.querySelector('convey-strata') as ConveyStrataElement<string>
  const state = new ConveyStrataState({ id: 'r1', label: 'Initial', value: 'Hello' })
  state.commitRevision({ id: 'r2', label: 'Final', value: 'Hello world' })
  el.state = state
  const root = el.shadowRoot!.querySelector<HTMLElement>('.root')!
  state.toggleFan()
  expect(root.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(root).transform).toBe('none')
  expect(el.shadowRoot!.querySelectorAll('.fan button')).toHaveLength(2)
  state.promote(0)
  expect(el.shadowRoot!.querySelector<HTMLElement>('.content')!.getAnimations()).toHaveLength(0)
  expect(el.shadowRoot!.querySelector('.content')!.textContent).toBe('Hello')
})
