import { afterEach, expect, it } from 'vitest'
import '../src/dog-ear.js'
import { TEAR_PX, type ConveyDogEarElement } from '../src/dog-ear.js'

// In a real engine: the fold sits on the row's own top-right corner at its size, grows out of
// that corner, the flap follows a drag and tears off past the mark, and the torn corner stays as
// the Ghost until pressed.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(): { el: ConveyDogEarElement; row: HTMLElement } {
  document.body.innerHTML = `
    <convey-dog-ear style="margin:20px;width:320px;--convey-dog-ear-ground:#000;color:#fff;background:#000">
      <a data-id="n1" href="#1" style="display:block;height:60px;background:#111">Groceries</a>
      <a data-id="n2" href="#2" style="display:block;height:60px">Letter to Ada</a>
    </convey-dog-ear>`
  return {
    el: document.querySelector('convey-dog-ear') as ConveyDogEarElement,
    row: document.querySelector('[data-id="n1"]') as HTMLElement,
  }
}

const cornerOf = (el: ConveyDogEarElement) => el.shadowRoot!.querySelector('.corner') as HTMLButtonElement
const flapOf = (el: ConveyDogEarElement) => cornerOf(el).querySelector('.flap') as SVGSVGElement

function pointer(el: Element, type: string, x: number, y: number): void {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 7, button: 0, isPrimary: true }))
}

it('the fold sits on the row\'s top-right corner, 30% of its height, and grows out of that corner', async () => {
  const { el, row } = mount()
  el.fold('n1', 'eggs')
  const corner = cornerOf(el)
  expect(corner.getAnimations().length).toBe(1)
  await sleep(800)
  const c = corner.getBoundingClientRect()
  const r = row.getBoundingClientRect()
  expect(c.width).toBe(18)
  expect(c.height).toBe(18)
  expect(c.right).toBeCloseTo(r.right, 1)
  expect(c.top).toBeCloseTo(r.top, 1)
  expect(getComputedStyle(corner).transformOrigin).toBe('18px 0px')
  // The cut corner is painted the ground, the flap outlined in the ink.
  const ground = corner.querySelector('.ground polygon') as SVGPolygonElement
  expect(getComputedStyle(ground).fill).toBe('rgb(0, 0, 0)')
  expect(getComputedStyle(flapOf(el).querySelector('polygon')!).stroke).toBe('rgb(255, 255, 255)')
})

it('the flap follows a drag; short of the mark it settles back, past it the corner tears', async () => {
  const { el } = mount()
  el.fold('n1', 'eggs')
  await sleep(800)
  const corner = cornerOf(el)
  const c = corner.getBoundingClientRect()
  const x = c.left + 9
  const y = c.top + 9
  pointer(corner, 'pointerdown', x, y)
  pointer(corner, 'pointermove', x + 20, y - 10)
  expect(flapOf(el).getBoundingClientRect().left - c.left).toBeCloseTo(20, 0)
  pointer(corner, 'pointerup', x + 20, y - 10)
  expect(el.stateOf('n1')).toBe('folded')
  await sleep(800)
  expect(flapOf(el).getBoundingClientRect().left).toBeCloseTo(c.left, 0)

  pointer(corner, 'pointerdown', x, y)
  pointer(corner, 'pointermove', x + TEAR_PX, y - 20)
  pointer(corner, 'pointerup', x + TEAR_PX, y - 20)
  expect(el.stateOf('n1')).toBe('torn')
  // The torn edge shows; the flap is gone from the corner (a falling copy may still be leaving).
  const edge = corner.querySelector('.ground polyline') as SVGPolylineElement
  expect(getComputedStyle(edge).display).not.toBe('none')
  expect(getComputedStyle(flapOf(el)).display).toBe('none')
  await sleep(800)
  expect(corner.querySelectorAll('.flap')).toHaveLength(1)
})

it('the fold is reached with Tab, Delete tears it, and focus on the torn corner holds the window', async () => {
  const { el } = mount()
  el.setAttribute('window-ms', '300')
  let discarded = 0
  el.addEventListener('convey-dog-ear-discard', () => discarded++)
  el.fold('n1', 'eggs')
  const corner = cornerOf(el)
  corner.focus()
  expect(el.shadowRoot!.activeElement).toBe(corner)
  corner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
  expect(el.stateOf('n1')).toBe('torn')
  await sleep(500)
  expect(discarded).toBe(0)
  corner.blur()
  await sleep(500)
  expect(discarded).toBe(1)
  expect(el.shadowRoot!.querySelector('.corner')).toBeNull()
})

it('pressing it flat shrinks it into the corner and returns focus to the row', async () => {
  const { el, row } = mount()
  el.fold('n1', 'eggs')
  await sleep(800)
  const corner = cornerOf(el)
  corner.focus()
  corner.click()
  expect(document.activeElement).toBe(row)
  expect(corner.getAnimations().length).toBe(1)
  await sleep(800)
  expect(corner.isConnected).toBe(false)
})

it('inside a host that scrolls, a fold stays on its row', async () => {
  document.body.innerHTML = `
    <convey-dog-ear style="width:320px;height:100px;overflow:auto;border:3px solid #fff">
      <a data-id="n1" href="#1" style="display:block;height:60px">One</a>
      <a data-id="n2" href="#2" style="display:block;height:60px">Two</a>
      <a data-id="n3" href="#3" style="display:block;height:60px">Three</a>
    </convey-dog-ear>`
  const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
  const row = document.querySelector('[data-id="n3"]') as HTMLElement
  el.fold('n3', 'x')
  await sleep(800)
  el.scrollTop = 60
  await sleep(100)
  const c = cornerOf(el).getBoundingClientRect()
  const r = row.getBoundingClientRect()
  expect(c.top).toBeCloseTo(r.top, 1)
  expect(c.right).toBeCloseTo(r.right, 1)
})

it('a fold follows its row when the row resizes and nothing in the host changes', async () => {
  const sheet = document.createElement('style')
  sheet.textContent = '.narrow { width: 300px }'
  document.head.append(sheet)
  try {
    document.body.innerHTML = `
      <convey-dog-ear style="display:block;width:320px;height:200px">
        <a class="narrow" data-id="n1" href="#1" style="display:block;height:60px">One</a>
      </convey-dog-ear>`
    const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
    const row = document.querySelector('[data-id="n1"]') as HTMLElement
    el.fold('n1', 'x')
    await sleep(800)
    sheet.textContent = '.narrow { width: 200px }'
    await sleep(100)
    expect(cornerOf(el).getBoundingClientRect().right).toBeCloseTo(row.getBoundingClientRect().right, 1)
  } finally {
    sheet.remove()
  }
})

it('a fold follows when its row\'s data-id moves to another row', async () => {
  document.body.innerHTML = `
    <convey-dog-ear style="width:320px">
      <a data-id="n1" href="#1" style="display:block;height:60px">One</a>
      <a data-id="n2" href="#2" style="display:block;height:60px">Two</a>
    </convey-dog-ear>`
  const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
  const [first, second] = [...document.querySelectorAll('a')] as HTMLElement[]
  el.fold('n1', 'x')
  await sleep(800)
  first!.dataset.id = 'n3'
  second!.dataset.id = 'n1'
  await sleep(100)
  expect(cornerOf(el).getBoundingClientRect().top).toBeCloseTo(second!.getBoundingClientRect().top, 1)
})

it('under a scale transform, the fold still sits on its row\'s corner', async () => {
  document.body.innerHTML = `
    <div style="transform:scale(2);transform-origin:0 0">
      <convey-dog-ear style="width:320px">
        <a data-id="n1" href="#1" style="display:block;height:60px">One</a>
      </convey-dog-ear>
    </div>`
  const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
  const row = document.querySelector('[data-id="n1"]') as HTMLElement
  el.fold('n1', 'x')
  await sleep(800)
  const c = cornerOf(el).getBoundingClientRect()
  const r = row.getBoundingClientRect()
  expect(c.right).toBeCloseTo(r.right, 0)
  expect(c.top).toBeCloseTo(r.top, 0)
  expect(c.width).toBeCloseTo(36, 0) // 18px, drawn at twice the size
})
