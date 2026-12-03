import { afterEach, expect, it } from 'vitest'
import '../src/fuse.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyFuseElement } from '../src/fuse.js'

// With `prefers-reduced-motion: reduce` the burn may not move, and still has to say how much time
// is left: the edge is set statically and changes only when a whole second passes, and the
// frame's accessible name carries the seconds.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the edge is stepped, never animated, and still reaches commit and seal', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-fuse label="Message" length-ms="2000">
      <p style="margin:0;width:200px;height:60px">See you at six</p>
    </convey-fuse>`
  const fuse = document.querySelector('convey-fuse') as ConveyFuseElement
  const rect = fuse.shadowRoot!.querySelector('rect') as SVGRectElement
  const frame = fuse.shadowRoot!.querySelector('.frame') as HTMLElement
  const status = fuse.shadowRoot!.querySelector('.status') as HTMLElement
  const offset = () => Number.parseFloat(getComputedStyle(rect).strokeDashoffset)

  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  expect(status.textContent).toBe('Sending message in 2 seconds')
  expect(frame.getAttribute('aria-label')).toBe('Cancel sending message, 2 seconds left')
  expect(getComputedStyle(rect).display).toBe('block')
  expect(offset()).toBe(0)
  expect(rect.getAnimations()).toHaveLength(0)

  await sleep(1150)
  expect(rect.getAnimations()).toHaveLength(0)
  expect(offset()).toBeCloseTo(-0.5, 5)
  expect(frame.getAttribute('aria-label')).toBe('Cancel sending message, 1 second left')

  await sleep(1100)
  expect(fuse.state).toBe('committed')
  expect(rect.getAnimations()).toHaveLength(0)
  expect(offset()).toBe(0) // the seal lands closed, with no drawing-in
  expect(status.textContent).toBe('Message sent')
})

it('under rest a revert hides the edge at once', () => {
  document.body.innerHTML = '<convey-fuse><p style="width:100px;height:40px">x</p></convey-fuse>'
  const fuse = document.querySelector('convey-fuse') as ConveyFuseElement
  const rect = fuse.shadowRoot!.querySelector('rect') as SVGRectElement
  fuse.start(ConveyAct.send({ id: 'm.send', subject: 'm', to: 'thread' }))
  fuse.click()
  expect(fuse.state).toBe('reverted')
  expect(getComputedStyle(rect).display).toBe('none')
})
