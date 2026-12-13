import { afterEach, expect, it, vi } from 'vitest'
import '../src/palimpsest.js'
import type { ConveyPalimpsestElement } from '../src/palimpsest.js'

// In a real engine: the impressions are set in the field's own type over the field, out of
// register; hovering pulls them a line apart; a drag back over the field registers one, and the
// other stays as a faint Ghost.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(): { el: ConveyPalimpsestElement; time: HTMLElement } {
  document.body.innerHTML = `
    <convey-palimpsest style="margin:40px;width:320px;font:20px/30px serif">
      <h2 data-field="title" style="margin:0;font:inherit">Dinner</h2>
      <p data-field="time" data-label="Time" style="margin:0;font:inherit;letter-spacing:1px">7 pm</p>
    </convey-palimpsest>`
  const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
  el.compare({ label: 'Yours', values: { title: 'Dinner', time: '7 pm' } }, { label: 'Ada’s', values: { title: 'Dinner', time: '8 pm' } })
  return { el, time: document.querySelector('[data-field="time"]') as HTMLElement }
}

const impression = (el: ConveyPalimpsestElement, side: string) =>
  el.shadowRoot!.querySelector(`.impression[data-side="${side}"]`) as HTMLButtonElement
const textOf = (b: HTMLElement) => b.querySelector('.text') as HTMLElement

function pointer(el: Element, type: string, x: number, y: number): void {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 7, button: 0, isPrimary: true }))
}

it('both impressions are set in the field\'s type, over the field, out of register', () => {
  const { el, time } = mount()
  const f = time.getBoundingClientRect()
  const ours = impression(el, 'ours')
  const theirs = impression(el, 'theirs')
  expect(getComputedStyle(textOf(ours)).fontSize).toBe('20px')
  expect(getComputedStyle(textOf(ours)).letterSpacing).toBe('1px')
  const o = ours.getBoundingClientRect()
  const t = theirs.getBoundingClientRect()
  expect(o.left - f.left).toBeCloseTo(-2.4, 1)
  expect(o.top - f.top).toBeCloseTo(-1.6, 1)
  expect(t.left - f.left).toBeCloseTo(2.4, 1)
  expect(t.top - f.top).toBeCloseTo(1.6, 1)
  // Same type, so the same advance: 7 pm and 8 pm are equally wide.
  expect(textOf(ours).getBoundingClientRect().width).toBeCloseTo(textOf(theirs).getBoundingClientRect().width, 0)
  expect(getComputedStyle(time).visibility).toBe('hidden')
  // The field both versions agree on reads once.
  expect(el.shadowRoot!.querySelector('.layer[data-field="title"]')).toBeNull()
})

it('hovering pulls the impressions a line apart; leaving lets them settle out of register', async () => {
  const { el, time } = mount()
  const f = time.getBoundingClientRect()
  const layer = el.shadowRoot!.querySelector('.layer') as HTMLElement
  layer.dispatchEvent(new PointerEvent('pointerenter'))
  await sleep(800)
  expect(impression(el, 'ours').getBoundingClientRect().top - f.top).toBeCloseTo(-15, 0)
  expect(impression(el, 'theirs').getBoundingClientRect().top - f.top).toBeCloseTo(15, 0)
  expect(getComputedStyle(impression(el, 'theirs').querySelector('.who')!).opacity).not.toBe('0')
  layer.dispatchEvent(new PointerEvent('pointerleave'))
  await sleep(800)
  expect(impression(el, 'theirs').getBoundingClientRect().top - f.top).toBeCloseTo(1.6, 0)
})

it('dragging theirs back over the field registers it; ours stays as a faint Ghost', async () => {
  const { el, time } = mount()
  const f = time.getBoundingClientRect()
  const theirs = impression(el, 'theirs')
  const x = f.left + 10
  const y = f.top + 15
  pointer(theirs, 'pointerdown', x, y)
  await sleep(800)
  pointer(theirs, 'pointermove', x, y - 6)
  expect(theirs.getBoundingClientRect().top - f.top).toBeCloseTo(9, 0)
  pointer(theirs, 'pointermove', x, y - 13)
  pointer(theirs, 'pointerup', x, y - 13)
  expect(el.stateOf('time')).toBe('chosen')
  await sleep(1000)
  expect(time.textContent).toBe('8 pm')
  expect(getComputedStyle(time).visibility).toBe('visible')
  const ghost = impression(el, 'ours')
  expect(Number(getComputedStyle(ghost).opacity)).toBeLessThan(0.3)
  expect(ghost.getBoundingClientRect().top - f.top).toBeCloseTo(-1.6, 0)
})

it('the impressions are reached with Tab and kept with Enter', () => {
  const { el, time } = mount()
  const ours = impression(el, 'ours')
  ours.focus()
  expect(el.shadowRoot!.activeElement).toBe(ours)
  ours.click()
  expect(time.textContent).toBe('7 pm')
  // Focus moves to the Ghost, which is the undo.
  expect(el.shadowRoot!.activeElement).toBe(impression(el, 'theirs'))
})

it('comparing again mid-registration leaves the new double hidden underneath', async () => {
  const { el, time } = mount()
  el.choose('time', 'theirs')
  el.compare({ label: 'Yours', values: { time: '7 pm' } }, { label: 'Ada’s', values: { time: '9 pm' } })
  await sleep(1000)
  expect(el.stateOf('time')).toBe('doubled')
  expect(getComputedStyle(time).visibility).toBe('hidden')
})

it('inside a host that scrolls, the impressions stay on their field', async () => {
  document.body.innerHTML = `
    <convey-palimpsest style="width:320px;height:60px;overflow:auto;font:20px/30px serif;border:2px solid">
      <p style="margin:0;height:60px">Header</p>
      <p data-field="time" style="margin:0;font:inherit">7 pm</p>
      <p style="margin:0;height:60px">Footer</p>
    </convey-palimpsest>`
  const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
  const time = document.querySelector('[data-field="time"]') as HTMLElement
  el.compare({ label: 'A', values: { time: '7 pm' } }, { label: 'B', values: { time: '8 pm' } })
  el.scrollTop = 40
  // The impressions are redrawn in an animation frame after the scroll; a runner that delays frames
  // (many browser test files at once) can take longer than a fixed sleep, so wait for the result.
  await vi.waitFor(
    () => {
      const t = impression(el, 'theirs').getBoundingClientRect()
      expect(t.top - time.getBoundingClientRect().top).toBeCloseTo(1.6, 0)
    },
    { timeout: 3000, interval: 50 },
  )
})

it('the impressions follow a field that moves and resizes while the host does not', async () => {
  const sheet = document.createElement('style')
  sheet.textContent = '.when { width: 300px; margin-left: 0 }'
  document.head.append(sheet)
  try {
    document.body.innerHTML = `
      <convey-palimpsest style="display:block;width:320px;height:200px">
        <p class="when" data-field="time" style="margin-top:0">7 pm</p>
      </convey-palimpsest>`
    const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
    const time = document.querySelector('[data-field="time"]') as HTMLElement
    el.compare({ label: 'Yours', values: { time: '7 pm' } }, { label: 'Ada’s', values: { time: '8 pm' } })
    await sleep(100) // past the observers' first report
    sheet.textContent = '.when { width: 200px; margin-left: 40px }'
    await sleep(100)
    const layer = el.shadowRoot!.querySelector('.layer') as HTMLElement
    expect(layer.getBoundingClientRect().left).toBeCloseTo(time.getBoundingClientRect().left, 1)
    expect(layer.getBoundingClientRect().width).toBeCloseTo(200, 1)
  } finally {
    sheet.remove()
  }
})

it('under a scale transform, the impressions still cover their field', () => {
  document.body.innerHTML = `
    <div style="transform:scale(2);transform-origin:0 0">
      <convey-palimpsest style="margin:10px;width:200px;font:16px/24px serif">
        <p data-field="time" style="margin:20px 0 0 30px;font:inherit">7 pm</p>
      </convey-palimpsest>
    </div>`
  const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
  const time = document.querySelector('[data-field="time"]') as HTMLElement
  el.compare({ label: 'Yours', values: { time: '7 pm' } }, { label: 'Ada’s', values: { time: '8 pm' } })
  const layer = (el.shadowRoot!.querySelector('.layer') as HTMLElement).getBoundingClientRect()
  const f = time.getBoundingClientRect()
  expect(layer.left).toBeCloseTo(f.left, 0)
  expect(layer.width).toBeCloseTo(f.width, 0)
})

it('removed mid-registration, the field is finished: it reads the kept value and shows again', async () => {
  const { el, time } = mount()
  let committed = 0
  el.addEventListener('convey-commit', () => committed++)
  impression(el, 'theirs').click()
  expect(impression(el, 'theirs').getAnimations().length).toBeGreaterThan(0)
  el.remove()
  await Promise.resolve()
  expect(committed).toBe(1)
  expect(time.textContent).toBe('8 pm')
  expect(time.style.visibility).toBe('')
})

it('a field hidden with display: none shows no impressions', async () => {
  const { el, time } = mount()
  time.style.display = 'none'
  await sleep(100)
  expect((el.shadowRoot!.querySelector('.layer[data-field="time"]') as HTMLElement).hidden).toBe(true)
  time.style.display = ''
  await sleep(100)
  expect((el.shadowRoot!.querySelector('.layer[data-field="time"]') as HTMLElement).hidden).toBe(false)
})
