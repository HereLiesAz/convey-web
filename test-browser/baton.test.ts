import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/enter.js'
import '../src/baton.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyBatonElement } from '../src/baton.js'

// In a real engine: the capsule leaves the origin's box, is drawn between it and the dock while it
// flies (the interpolated rectangle), and the item docks when the flight ends.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(): ConveyBatonElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-baton handoff-after-ms="none" style="width:480px;min-height:200px">
        <convey-origin key="export.btn"><button id="go" style="margin:10px;width:120px;height:40px">Export</button></convey-origin>
      </convey-baton>
    </convey-system>`
  return document.querySelector('convey-baton') as ConveyBatonElement
}

it('the capsule starts on the origin, is between origin and dock mid-flight, and the item docks after', async () => {
  expect(ConveyMotionPolicy.current).not.toBe('rest')
  const baton = mount()
  await sleep(50)
  const go = document.getElementById('go')!.getBoundingClientRect()
  baton.state.start('a', 'Export PDF', 'export.btn')
  baton.state.handoff('a')

  const capsule = baton.shadowRoot!.querySelector('.capsule') as HTMLElement
  expect(capsule).not.toBeNull()
  const dock = baton.shadowRoot!.querySelector('.dock') as HTMLElement
  expect(dock.hasAttribute('data-landing')).toBe(true)
  const host = baton.getBoundingClientRect()

  const flight = capsule.getAnimations()[0]!
  expect(flight).toBeDefined()
  flight.pause()
  flight.currentTime = 0
  let r = capsule.getBoundingClientRect()
  expect(Math.abs(r.left - go.left)).toBeLessThan(1)
  expect(Math.abs(r.top - go.top)).toBeLessThan(1)
  expect(Math.abs(r.width - go.width)).toBeLessThan(1)
  expect(Math.abs(r.height - go.height)).toBeLessThan(1)

  // Halfway in time is not halfway in distance on a spring; the rectangle is checked against the
  // pure interpolation at the progress the engine reports.
  flight.currentTime = (flight.effect!.getComputedTiming().endTime as number) * 0.5
  const progress = flight.effect!.getComputedTiming().progress as number
  const d = dock.getBoundingClientRect()
  r = capsule.getBoundingClientRect()
  const expectedLeft = go.left + (d.left - go.left) * progress
  const expectedTop = go.top + (d.top - go.top) * progress
  expect(Math.abs(r.left - expectedLeft)).toBeLessThan(1.5)
  expect(Math.abs(r.top - expectedTop)).toBeLessThan(1.5)
  expect(r.left).toBeGreaterThanOrEqual(host.left - 1)

  flight.play()
  expect(baton.state.item('a')!.phase).toBe('handing-off')
  await flight.finished
  await sleep(20)
  expect(baton.state.item('a')!.phase).toBe('running')
  expect(baton.shadowRoot!.querySelector('.capsule')).toBeNull()
  expect(baton.shadowRoot!.querySelectorAll('.pill')).toHaveLength(1)
})

it('the running pill is a yield: the fill grows from the trailing edge with progress', async () => {
  const baton = mount()
  baton.state.start('a', 'Export PDF', 'export.btn')
  baton.state.handoff('a')
  baton.state.finishHandoff('a')
  baton.state.progress('a', 0.5)
  await sleep(500)
  const pill = baton.shadowRoot!.querySelector('.pill') as HTMLElement
  const yieldEl = baton.shadowRoot!.querySelector('convey-yield') as HTMLElement
  const fill = yieldEl.shadowRoot!.querySelector('.fill') as HTMLElement
  const box = pill.getBoundingClientRect()
  const f = fill.getBoundingClientRect()
  expect(Math.abs(f.width - box.width / 2)).toBeLessThan(2)
  expect(Math.abs(f.right - box.right)).toBeLessThan(2)
})

const getAnimationComposite = (a: Animation) => (a.effect as KeyframeEffect).composite

it('a failed pill shakes once', async () => {
  const baton = mount()
  baton.state.start('a', 'Sync', 'export.btn')
  baton.state.handoff('a')
  baton.state.finishHandoff('a')
  await sleep(50)
  const yieldEl = baton.shadowRoot!.querySelector('convey-yield') as HTMLElement
  expect(yieldEl.getAnimations()).toHaveLength(0)
  baton.state.fail('a', 'Server unreachable')
  expect(yieldEl.getAnimations().length).toBeGreaterThan(0)
  const keyframes = (yieldEl.getAnimations()[0]!.effect as KeyframeEffect).getKeyframes()
  // The state engine's shake: left, right, back past the centre, home, added to any translate.
  expect(keyframes.map((k) => k.translate)).toEqual(['0px', '-6px', '6px', '-3px', '0px'])
  expect(getAnimationComposite(yieldEl.getAnimations()[0]!)).toBe('add')
})
