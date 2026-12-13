import { afterEach, expect, it } from 'vitest'
import { cdp } from 'vitest/browser'
import '../src/system.js'
import '../src/components/slider.js'
import type { ConveySliderElement } from '../src/components/slider.js'

// With real touch input (Chromium's own, through the DevTools protocol): a scroll that starts on a
// slider scrolls the column it sits in and leaves the value alone, and a drag along the slider
// moves the handle and leaves the column where it is.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

/** Viewport coordinates of the test document, as the top-level page sees them. */
function toPage(x: number, y: number): { x: number; y: number } {
  const frame = window.frameElement as HTMLElement | null
  if (frame === null) return { x, y }
  const r = frame.getBoundingClientRect()
  const scale = r.width / window.innerWidth
  return { x: r.left + x * scale, y: r.top + y * scale }
}

async function swipe(from: { x: number; y: number }, to: { x: number; y: number }, steps = 12): Promise<void> {
  const session = cdp()
  const send = (type: string, p?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...toPage(p.x, p.y), id: 1 }] : [] })
  await send('touchStart', from)
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
    await sleep(16)
  }
  await send('touchEnd')
  await sleep(100)
}

function mount(): { col: HTMLElement; sliders: ConveySliderElement[] } {
  document.body.innerHTML = `<convey-system><div id="col" style="height:260px;width:340px;overflow-y:auto;border:1px solid #444">${[0, 1, 2]
    .map((i) => `<div style="padding:60px 12px"><convey-slider label="S${i}" value="50" tell="false" wiggle="false" auto></convey-slider></div>`)
    .join('')}<div style="height:300px"></div></div></convey-system>`
  return {
    col: document.getElementById('col') as HTMLElement,
    sliders: Array.from(document.querySelectorAll('convey-slider')) as ConveySliderElement[],
  }
}

it('a vertical swipe that starts on a slider (off its handle) scrolls the column and leaves the value', async () => {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const { col, sliders } = mount()
  const s = sliders[0]!
  const changes: number[] = []
  s.addEventListener('convey-change', (e) => changes.push((e as CustomEvent).detail.value))
  const r = s.shadowRoot!.querySelector('.area')!.getBoundingClientRect()
  const start = { x: r.left + r.width - 30, y: r.top + r.height / 2 }
  expect(col.scrollTop).toBe(0)
  await swipe(start, { x: start.x + 2, y: start.y - 120 })
  expect(col.scrollTop).toBeGreaterThan(40)
  expect(s.value).toBe(50)
  expect(changes).toEqual([])
  expect(s.dragging).toBe(false)
})

it('a sideways drag that starts off the handle takes it over and leaves the column where it is', async () => {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const { col, sliders } = mount()
  const s = sliders[0]!
  const r = s.shadowRoot!.querySelector('.area')!.getBoundingClientRect()
  const y = r.top + r.height / 2
  await swipe({ x: r.left + r.width - 30, y }, { x: r.left + 60, y: y + 3 })
  expect(col.scrollTop).toBe(0)
  expect(s.value).toBeLessThan(20)
})

it('a vertical swipe that starts on the handle moves nothing: the handle owns the gesture (touch-action: none)', async () => {
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const { col, sliders } = mount()
  const s = sliders[0]!
  const h = s.shadowRoot!.querySelector('.face')!.getBoundingClientRect()
  const start = { x: h.left + h.width / 2, y: h.top + h.height / 2 }
  await swipe(start, { x: start.x, y: start.y - 100 })
  expect(col.scrollTop).toBe(0)
  expect(s.value).toBe(50)
})
