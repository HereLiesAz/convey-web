import { afterEach, expect, it } from 'vitest'
import '../src/tether.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyTetherElement } from '../src/tether.js'

// With `prefers-reduced-motion: reduce` nothing travels: the slack line and the hang are drawn
// where they are, tightening and returning happen at once, and the words carry the rest.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the hang and the slack are static, and every change lands at once', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-tether label="Message" network="offline" style="width:320px">
      <header data-destination="thread" style="height:40px">Ada</header>
      <div style="height:160px"></div>
      <p data-id="m1" style="margin:0;height:40px">See you at six</p>
    </convey-tether>`
  const tether = document.querySelector('convey-tether') as ConveyTetherElement
  const item = document.querySelector('[data-id="m1"]') as HTMLElement
  const status = tether.shadowRoot!.querySelector('.status') as HTMLElement
  const rest = item.getBoundingClientRect().top

  tether.send('m1', ConveyAct.send({ id: 'm1.send', subject: 'm1', to: 'thread' }))
  const path = tether.shadowRoot!.querySelector('svg path') as SVGPathElement
  expect(item.getAnimations()).toHaveLength(0)
  expect(path.getAnimations()).toHaveLength(0)
  expect(rest - item.getBoundingClientRect().top).toBeCloseTo(16, 1)
  expect(path.getAttribute('d')).toMatch(/^M [\d.]+ [\d.]+ Q /)
  expect(getComputedStyle(path).strokeDashoffset).toBe('0px')
  expect(status.textContent).toBe('Message waiting for a connection')

  const slack = path.getAttribute('d')
  tether.setAttribute('network', 'online')
  expect(path.getAnimations()).toHaveLength(0)
  expect(path.getAttribute('d')).not.toBe(slack)
  expect(status.textContent).toBe('Back online, sending 1')

  tether.refuse('m1', 'No such address')
  expect(item.getAnimations()).toHaveLength(0)
  expect(item.getBoundingClientRect().top).toBeCloseTo(rest, 3)
  expect(tether.shadowRoot!.querySelector('svg path')).toBeNull()
  expect(status.textContent).toBe('Message not sent: No such address')
})
