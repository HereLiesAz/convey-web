import { afterEach, expect, it } from 'vitest'
import '../src/shoal.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyShoalElement } from '../src/shoal.js'

// With `prefers-reduced-motion: reduce` the mass still forms and the acts still sit on its edge
// (grammar.reduced keeps the endpoints); nothing travels to get there.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the lean lands at once and the acts appear without growing', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-shoal style="width:320px;gap:8px">
      <div data-id="a" style="height:40px">a</div>
      <div data-id="b" style="height:40px">b</div>
      <button slot="acts">Archive</button>
    </convey-shoal>`
  const shoal = document.querySelector('convey-shoal') as ConveyShoalElement
  const a = shoal.querySelector('[data-id="a"]') as HTMLElement
  const acts = shoal.shadowRoot!.querySelector('.acts') as HTMLElement
  const top = a.getBoundingClientRect().top

  shoal.selected = ['a', 'b']
  expect(a.getAnimations()).toHaveLength(0)
  expect(acts.getAnimations()).toHaveLength(0)
  expect(a.getBoundingClientRect().top - top).toBeCloseTo(4.8, 1)
  expect(getComputedStyle(acts).display).toBe('block')

  shoal.selected = []
  expect(getComputedStyle(acts).display).toBe('none')
  expect(a.getBoundingClientRect().top).toBeCloseTo(top, 3)
})
