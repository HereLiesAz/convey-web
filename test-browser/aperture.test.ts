import { afterEach, expect, it } from 'vitest'
import '../src/aperture.js'
import type { ConveyApertureElement } from '../src/aperture.js'

// In a real engine: closed, the blades cover the centre and every corner; asking leaves a small
// hexagon at the centre; open, every blade has swung clear of the box, and the blades really turn
// (an animation per blade) on the way there.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(): ConveyApertureElement {
  document.body.innerHTML = `
    <convey-aperture label="Camera" style="margin:0;width:320px;height:200px;color:#fff;background:#000">
      <div style="background:#333"></div>
    </convey-aperture>`
  const el = document.querySelector('convey-aperture') as ConveyApertureElement
  // Hit-test the blades (they ignore the pointer so the content under them can take it).
  ;(el.shadowRoot!.querySelector('svg') as SVGSVGElement).style.pointerEvents = 'visiblePainted'
  return el
}

/** How many blades cover the point (x, y) of the box, measured from its top left. */
function bladesAt(el: ConveyApertureElement, x: number, y: number): number {
  const box = el.getBoundingClientRect()
  return el.shadowRoot!.elementsFromPoint(box.left + x, box.top + y).filter((n) => n.localName === 'rect').length
}

it('closed, the blades cover the centre and the corners', () => {
  const el = mount()
  expect(bladesAt(el, 160, 100)).toBeGreaterThan(0)
  for (const [x, y] of [[2, 2], [318, 2], [2, 198], [318, 198]]) expect(bladesAt(el, x, y)).toBeGreaterThan(0)
})

it('asking leaves a small opening at the centre; open swings every blade clear of the box', async () => {
  const el = mount()
  let grant!: (v: string) => void
  el.request = () => new Promise<string>((resolve) => (grant = resolve))
  el.engage()
  await sleep(700)
  // Half the longer side is the unit (160px here): asking opens to about 0.23 of it (38px).
  expect(bladesAt(el, 160, 100)).toBe(0)
  expect(bladesAt(el, 160, 130)).toBe(0)
  expect(bladesAt(el, 160, 40)).toBeGreaterThan(0)
  grant('ok')
  await sleep(0)
  const blades = [...el.shadowRoot!.querySelectorAll('rect')]
  expect(blades.every((b) => b.getAnimations().length === 1)).toBe(true)
  await sleep(1000)
  expect(el.state).toBe('open')
  for (const [x, y] of [[160, 100], [2, 2], [318, 2], [2, 198], [318, 198], [160, 2]]) expect(bladesAt(el, x, y)).toBe(0)
})

it('pointing at a closed aperture parts the blades a hair, and leaving closes them', async () => {
  const el = mount()
  el.dispatchEvent(new PointerEvent('pointerenter'))
  await sleep(1600)
  expect(bladesAt(el, 160, 100)).toBe(0)
  expect(bladesAt(el, 160, 70)).toBeGreaterThan(0)
  el.dispatchEvent(new PointerEvent('pointerleave'))
  await sleep(700)
  expect(bladesAt(el, 160, 100)).toBeGreaterThan(0)
})
