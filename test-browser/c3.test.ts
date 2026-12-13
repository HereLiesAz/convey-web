import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/lens.js'
import '../src/shortlist.js'
import '../src/tradeoff.js'
import '../src/delta.js'
import '../src/horizon-line.js'
import '../src/strata.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyLensElement } from '../src/lens.js'
import type { ConveyShortlistElement } from '../src/shortlist.js'
import type { ConveyTradeoffElement } from '../src/tradeoff.js'
import type { ConveyDeltaElement } from '../src/delta.js'
import type { ConveyHorizonLineElement } from '../src/horizon-line.js'
import type { ConveyStrataElement } from '../src/strata.js'
import { ConveyStrataState } from '../src/strata.js'

// In a real engine, full motion: the lens scales and outlines, the tradeoff fill grows, the horizon
// bar folds and unfolds, strata scale while fanned, and every control is a real, sized button.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const matrix = (el: Element) => new DOMMatrix(getComputedStyle(el).transform)

afterEach(() => {
  document.body.innerHTML = ''
})

it('runs with full motion', () => {
  expect(ConveyMotionPolicy.current).toBe('full')
})

it('lens: the highlighted slot grows to 1.08 and is outlined, the others shrink to 0.94', async () => {
  document.body.innerHTML = `
    <convey-lens attribute-names="Battery,Weight">
      <p><span data-lens-attribute="Battery">20 h</span> <span data-lens-attribute="Weight">1.2 kg</span></p>
    </convey-lens>`
  const el = document.querySelector('convey-lens') as ConveyLensElement
  const [battery, weight] = [...el.querySelectorAll<HTMLElement>('[data-lens-attribute]')]
  el.shadowRoot!.querySelector<HTMLElement>('button')!.click()
  expect(battery!.getAnimations().length).toBe(1)
  await sleep(1500)
  expect(matrix(battery!).a).toBeCloseTo(1.08, 3)
  expect(matrix(weight!).a).toBeCloseTo(0.94, 3)
  expect(getComputedStyle(battery!).boxShadow).not.toBe('none')
  el.active = null
  await sleep(1500)
  expect(matrix(battery!).a).toBe(1)
  expect(matrix(weight!).a).toBe(1)
})

it('lens: buttons are real, focusable and keyboard operable', () => {
  document.body.innerHTML = '<convey-lens attribute-names="A,B"></convey-lens>'
  const el = document.querySelector('convey-lens') as ConveyLensElement
  const a = el.shadowRoot!.querySelector<HTMLButtonElement>('button')!
  a.focus()
  expect(el.shadowRoot!.activeElement).toBe(a)
  expect(a.getBoundingClientRect().height).toBeGreaterThan(15)
})

it('shortlist: knock out shows an Undo ghost in place, a winner is crowned, the ghost lapses', async () => {
  document.body.innerHTML = '<convey-shortlist ghost-window-ms="400"></convey-shortlist>'
  const el = document.querySelector('convey-shortlist') as ConveyShortlistElement<string>
  el.state.add({ id: 'a', label: 'Option A', value: 'a' })
  el.state.add({ id: 'b', label: 'Option B', value: 'b' })
  const buttons = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]
  buttons()[0]!.click()
  expect(buttons().map((b) => b.textContent)).toEqual(['Option B ★', 'Undo Option A'])
  expect(getComputedStyle(buttons()[0]!).borderRadius).toBe('10px')
  expect(el.shadowRoot!.activeElement).toBe(buttons()[1])
  el.shadowRoot!.activeElement && (el.shadowRoot!.activeElement as HTMLElement).blur()
  await sleep(600)
  expect(buttons().map((b) => b.textContent)).toEqual(['Option B ★'])
})

it('shortlist: is not laid out while empty', () => {
  document.body.innerHTML = '<convey-shortlist></convey-shortlist>'
  const el = document.querySelector('convey-shortlist') as ConveyShortlistElement
  expect(el.getBoundingClientRect().height).toBe(0)
})

it('tradeoff: the fill grows to weight/3 of the pill, animated', async () => {
  document.body.innerHTML = '<convey-tradeoff></convey-tradeoff>'
  const el = document.querySelector('convey-tradeoff') as ConveyTradeoffElement<number>
  el.axes = [{ id: 'p', label: 'Price', score: (n: number) => n }]
  const pill = el.shadowRoot!.querySelector<HTMLElement>('button')!
  const fill = pill.querySelector<HTMLElement>('.fill')!
  const pillWidth = pill.getBoundingClientRect().width - 2
  expect(fill.getBoundingClientRect().width).toBeCloseTo(pillWidth / 3, 0)
  pill.click()
  expect(fill.getAnimations().length).toBe(1)
  await sleep(1500)
  expect(fill.getBoundingClientRect().width).toBeCloseTo((pillWidth * 2) / 3, 0)
})

it('delta: shows the delta in the tone colour, with a bordered box', () => {
  document.body.innerHTML = '<convey-delta candidate="160" baseline="200" prefix="$"></convey-delta>'
  const el = document.querySelector('convey-delta') as ConveyDeltaElement
  const box = el.shadowRoot!.querySelector<HTMLElement>('.box')!
  expect(box.textContent).toBe('-$40')
  expect(getComputedStyle(box).color).toBe('rgb(208, 188, 255)')
  el.setAttribute('candidate', '260')
  expect(getComputedStyle(box).color).toBe('rgb(242, 184, 181)')
  expect(getComputedStyle(box).borderTopWidth).toBe('1px')
})

it('horizon line: unfolds from nothing and folds away, taking the room only while something is below', async () => {
  document.body.innerHTML = '<convey-horizon-line below-count="0"></convey-horizon-line>'
  const el = document.querySelector('convey-horizon-line') as ConveyHorizonLineElement
  const wrap = el.shadowRoot!.querySelector<HTMLElement>('.wrap')!
  expect(el.getBoundingClientRect().height).toBe(0)
  el.belowCount = 7
  expect(wrap.getAnimations().length).toBe(1)
  await sleep(1500)
  const full = el.getBoundingClientRect().height
  expect(full).toBeGreaterThan(25)
  expect(el.shadowRoot!.querySelector('button')!.getBoundingClientRect().width).toBe(el.getBoundingClientRect().width)
  el.belowCount = 0
  expect(wrap.getAnimations().length).toBe(1)
  await sleep(1500)
  expect(el.getBoundingClientRect().height).toBe(0)
  expect(wrap.hidden).toBe(true)
})

it('strata: the block scales to 0.985 while fanned and back, and shows each stratum as a row', async () => {
  document.body.innerHTML = '<convey-strata style="width:300px"></convey-strata>'
  const el = document.querySelector('convey-strata') as ConveyStrataElement<string>
  const state = new ConveyStrataState({ id: 'r1', label: 'Initial', value: 'Hello' })
  state.commitRevision({ id: 'r2', label: 'Final', value: 'Hello world' })
  el.state = state
  const root = el.shadowRoot!.querySelector<HTMLElement>('.root')!
  expect(root.getBoundingClientRect().width).toBe(300)
  state.toggleFan()
  expect(root.getAnimations().length).toBe(1)
  await sleep(1500)
  expect(matrix(root).a).toBeCloseTo(0.985, 3)
  const rows = el.shadowRoot!.querySelectorAll('.fan button')
  expect(rows).toHaveLength(2)
  expect(rows[1]!.getBoundingClientRect().width).toBeGreaterThan(200)
  state.promote(0)
  await sleep(1500)
  expect(matrix(root).a).toBe(1)
  expect(getComputedStyle(el.shadowRoot!.querySelector('.fan')!).display).toBe('none')
})
