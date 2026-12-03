import { afterEach, expect, it } from 'vitest'
import '../src/fuse.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyFuseElement } from '../src/fuse.js'

// In a real engine: the burn is a stroke on the wrapped element's own edge whose leading end (the
// burn point) travels the perimeter clockwise from the top-left corner as time passes, and
// commit seals it into one closed contour.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  ConveyMotionPolicy.clear('test')
  document.body.innerHTML = ''
})

function mount(lengthMs: number): { fuse: ConveyFuseElement; rect: SVGRectElement; content: HTMLElement } {
  document.body.innerHTML = `
    <convey-fuse label="Message" length-ms="${lengthMs}" style="margin:20px">
      <p id="bubble" style="margin:0;width:200px;height:60px;border-radius:12px">See you at six</p>
    </convey-fuse>`
  const fuse = document.querySelector('convey-fuse') as ConveyFuseElement
  const rect = fuse.shadowRoot!.querySelector('rect') as SVGRectElement
  return { fuse, rect, content: document.getElementById('bubble')! }
}

/** The burnt fraction now: `-stroke-dashoffset` (pathLength 1). */
function burnt(rect: SVGRectElement): number {
  return -Number.parseFloat(getComputedStyle(rect).strokeDashoffset)
}

/** Where the burn point is, in the rect's own coordinates. */
function burnPoint(rect: SVGRectElement): DOMPoint {
  return rect.getPointAtLength(burnt(rect) * rect.getTotalLength())
}

it('the edge is the wrapped element\'s own border box, with its corner radius', () => {
  const { fuse, rect, content } = mount(4000)
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  const r = rect.getBoundingClientRect()
  const c = content.getBoundingClientRect()
  // The rect's geometry is the content's border box; its 2px stroke straddles that edge.
  expect(Math.abs(r.left - c.left)).toBeLessThan(0.5)
  expect(Math.abs(r.top - c.top)).toBeLessThan(0.5)
  expect(Math.abs(r.width - c.width)).toBeLessThan(0.5)
  expect(Math.abs(r.height - c.height)).toBeLessThan(0.5)
  expect(rect.getAttribute('rx')).toBe('12')
  // A perimeter, not a bar: a rounded 200x60 rectangle.
  expect(rect.getTotalLength()).toBeGreaterThan(480)
  expect(rect.getTotalLength()).toBeLessThan(520)
})

it('the burn point travels the perimeter clockwise as time passes', async () => {
  const { fuse, rect } = mount(2000)
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  expect(rect.getAnimations()).toHaveLength(1)

  await sleep(200)
  const early = burnt(rect)
  const p1 = burnPoint(rect)
  await sleep(700)
  const later = burnt(rect)
  const p2 = burnPoint(rect)

  expect(early).toBeGreaterThan(0.03)
  expect(later).toBeGreaterThan(early + 0.25)
  expect(later).toBeLessThan(0.75)
  // Both burn points lie on the edge, not inside the element.
  for (const p of [p1, p2]) {
    const onEdge = Math.min(Math.abs(p.x), Math.abs(p.x - 200), Math.abs(p.y), Math.abs(p.y - 60))
    expect(onEdge).toBeLessThan(1)
  }
  // Clockwise from the top-left corner: early along the top edge, later down the right side or
  // along the bottom (about 45% of a 200x60 perimeter is past the top-right corner).
  expect(p1.y).toBeLessThan(1)
  expect(p2.x).toBeGreaterThan(p1.x)
  expect(p2.y).toBeGreaterThan(1)
})

it('focus holds the burn where it is; leaving lets it go on', async () => {
  const { fuse, rect } = mount(2000)
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  await sleep(300)
  const frame = fuse.shadowRoot!.querySelector('.frame') as HTMLElement
  frame.focus()
  const held = burnt(rect)
  await sleep(400)
  expect(Math.abs(burnt(rect) - held)).toBeLessThan(0.02)
  expect(fuse.state).toBe('burning')
  frame.blur()
  await sleep(300)
  expect(burnt(rect)).toBeGreaterThan(held + 0.08)
})

it('burns out into one sealed closed contour and stops being a control', async () => {
  const { fuse, rect } = mount(400)
  let committed = 0
  fuse.addEventListener('convey-commit', () => committed++)
  fuse.start(ConveyAct.destroyIrreversibly({ id: 'a.del', subject: 'a', target: 'settings' }))
  await sleep(1200)
  expect(committed).toBe(1)
  expect(fuse.state).toBe('committed')
  expect(rect.getAnimations()).toHaveLength(0)
  expect(Number.parseFloat(getComputedStyle(rect).strokeDashoffset)).toBe(0)
  expect(getComputedStyle(rect).strokeWidth).toBe('1px')
  expect(getComputedStyle(rect).display).not.toBe('none')
  const frame = fuse.shadowRoot!.querySelector('.frame') as HTMLElement
  expect(frame.tabIndex).toBe(-1)
  expect(frame.getAttribute('role')).toBeNull()
})

it('a revert sends the unburnt length back to whole, then the edge goes', async () => {
  const { fuse, rect } = mount(3000)
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  await sleep(600)
  fuse.click()
  expect(fuse.state).toBe('reverted')
  const mid = burnt(rect)
  expect(mid).toBeGreaterThan(0.1)
  await sleep(80)
  expect(burnt(rect)).toBeLessThan(mid)
  await sleep(1200)
  expect(getComputedStyle(rect).display).toBe('none')
})

it('under economy the edge steps once a second instead of sliding, and stays truthful', async () => {
  ConveyMotionPolicy.set('test', 'economy')
  const { fuse, rect } = mount(4000)
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  expect(rect.getAnimations()).toHaveLength(0)
  expect(burnt(rect)).toBeCloseTo(0, 5)
  await sleep(500)
  expect(burnt(rect)).toBeCloseTo(0, 5)
  await sleep(700)
  expect(burnt(rect)).toBeCloseTo(0.25, 5)
})
