import { afterEach, expect, it } from 'vitest'
import '../src/tether.js'
import { ConveyAct } from '../src/act.js'
import { PULL_BACK_PX, type ConveyTetherElement } from '../src/tether.js'

// In a real engine: an item sent offline really moves toward its destination and stops short, on
// a line that really runs between their facing edges and sags; reconnecting straightens it; a
// refusal's reason sits at the item; dragging the item back past the mark takes it back.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(network: 'online' | 'offline'): { tether: ConveyTetherElement; item: HTMLElement; dest: HTMLElement } {
  document.body.innerHTML = `
    <convey-tether label="Message" network="${network}" style="margin:20px;width:320px">
      <header data-destination="thread" style="height:40px;width:120px">Ada</header>
      <div style="height:160px"></div>
      <p data-id="m1" style="margin:0;height:40px;width:200px">See you at six</p>
    </convey-tether>`
  return {
    tether: document.querySelector('convey-tether') as ConveyTetherElement,
    item: document.querySelector('[data-id="m1"]') as HTMLElement,
    dest: document.querySelector('[data-destination]') as HTMLElement,
  }
}

const send = () => ConveyAct.send({ id: 'm1.send', subject: 'm1', to: 'thread' })
const pathOf = (t: ConveyTetherElement) => t.shadowRoot!.querySelector('svg path') as SVGPathElement | null

/** A point on the path in page coordinates. */
function at(t: ConveyTetherElement, path: SVGPathElement, fraction: number): { x: number; y: number } {
  const host = t.getBoundingClientRect()
  const p = path.getPointAtLength(path.getTotalLength() * fraction)
  return { x: host.left + p.x, y: host.top + p.y }
}

it('offline, the item moves toward its destination and hangs short of it on a sagging line', async () => {
  const { tether, item, dest } = mount('offline')
  const rest = item.getBoundingClientRect()
  tether.send('m1', send())
  await sleep(900)
  const now = item.getBoundingClientRect()
  expect(rest.top - now.top).toBeCloseTo(16, 0) // short of the destination, by the hang
  expect(now.top).toBeGreaterThan(dest.getBoundingClientRect().bottom + 100)

  const path = pathOf(tether)!
  const start = at(tether, path, 0)
  const end = at(tether, path, 1)
  const d = dest.getBoundingClientRect()
  // From the item's facing (top) edge to the destination's facing (bottom) edge.
  expect(Math.abs(start.y - now.top)).toBeLessThan(1)
  expect(Math.abs(end.y - d.bottom)).toBeLessThan(1)
  // Slack: the line bows away from the straight chord between its ends.
  const mid = at(tether, path, 0.5)
  const chordX = (start.x + end.x) / 2
  const chordY = (start.y + end.y) / 2
  expect(Math.hypot(mid.x - chordX, mid.y - chordY)).toBeGreaterThan(10)
  expect(getComputedStyle(path).display).not.toBe('none')
})

it('reconnecting tightens the line from where it hangs; land takes it into the destination', async () => {
  const { tether, item } = mount('offline')
  const rest = item.getBoundingClientRect().top
  const sends: string[] = []
  tether.addEventListener('convey-tether-send', (e) => sends.push((e as CustomEvent<{ id: string }>).detail.id))
  tether.send('m1', send())
  await sleep(900)
  tether.setAttribute('network', 'online')
  expect(sends).toEqual(['m1'])
  const path = pathOf(tether)!
  expect(path.getAnimations().length).toBeGreaterThan(0) // the tightening
  await sleep(900)
  const start = at(tether, path, 0)
  const end = at(tether, path, 1)
  const mid = at(tether, path, 0.5)
  expect(Math.hypot(mid.x - (start.x + end.x) / 2, mid.y - (start.y + end.y) / 2)).toBeLessThan(1)
  // It flies from where it hung: still short of the destination, not back at rest.
  expect(rest - item.getBoundingClientRect().top).toBeCloseTo(16, 0)

  tether.land('m1')
  await sleep(1000)
  expect(pathOf(tether)).toBeNull()
  expect(item.getBoundingClientRect().top).toBeCloseTo(rest, 1)
})

it('a refusal comes home: the item returns, resists, and its reason sits under it', async () => {
  const { tether, item } = mount('online')
  const rest = item.getBoundingClientRect()
  tether.send('m1', send())
  await sleep(600)
  tether.refuse('m1', 'Ada blocked new messages')
  await sleep(1200)
  expect(item.getBoundingClientRect().top).toBeCloseTo(rest.top, 1)
  const reason = tether.shadowRoot!.querySelector('.reason') as HTMLElement
  const r = reason.getBoundingClientRect()
  expect(reason.textContent).toBe('Ada blocked new messages')
  expect(r.top).toBeGreaterThanOrEqual(rest.bottom)
  expect(r.top - rest.bottom).toBeLessThan(6)
  expect(Math.abs(r.left - rest.left)).toBeLessThan(1)
  expect(pathOf(tether)).toBeNull()
})

function pointer(el: Element, type: string, x: number, y: number): void {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 7, button: 0, isPrimary: true }))
}

it('dragging a hanging item back past the mark takes it back; a short drag lets it swing back', async () => {
  const { tether, item } = mount('offline')
  let cancelled = 0
  tether.addEventListener('convey-tether-cancel', () => cancelled++)
  tether.send('m1', send())
  await sleep(900)
  const hung = item.getBoundingClientRect()
  const x = hung.left + 20
  const y = hung.top + 20

  // Short: 12px away from the destination (down), then let go.
  pointer(item, 'pointerdown', x, y)
  pointer(item, 'pointermove', x, y + 12)
  expect(Math.abs(item.getBoundingClientRect().top - hung.top - 12)).toBeLessThan(1)
  pointer(item, 'pointerup', x, y + 12)
  item.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y + 12 }))
  expect(cancelled).toBe(0)
  expect(tether.stateOf('m1')).toBe('hanging')
  await sleep(900)
  expect(item.getBoundingClientRect().top).toBeCloseTo(hung.top, 0)

  // Past the mark.
  pointer(item, 'pointerdown', x, y)
  pointer(item, 'pointermove', x, y + PULL_BACK_PX + 6)
  pointer(item, 'pointerup', x, y + PULL_BACK_PX + 6)
  expect(cancelled).toBe(1)
  expect(tether.stateOf('m1')).toBe('idle')
})

it('a hanging item is reached with Tab and taken back with Enter', () => {
  const { tether, item } = mount('offline')
  tether.send('m1', send())
  item.focus()
  expect(document.activeElement).toBe(item)
  item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(tether.stateOf('m1')).toBe('idle')
})
