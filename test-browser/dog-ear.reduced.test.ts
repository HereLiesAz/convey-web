import { afterEach, expect, it } from 'vitest'
import '../src/dog-ear.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyDogEarElement } from '../src/dog-ear.js'

// With `prefers-reduced-motion: reduce` nothing moves on its own: the fold appears and goes at
// once, a torn flap is simply gone, and the words carry the rest.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the fold appears, tears and presses flat at once', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-dog-ear style="width:320px">
      <a data-id="n1" href="#1" style="display:block;height:60px">Groceries</a>
    </convey-dog-ear>`
  const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
  const status = el.shadowRoot!.querySelector('.status') as HTMLElement
  el.fold('n1', 'eggs')
  const corner = el.shadowRoot!.querySelector('.corner') as HTMLButtonElement
  expect(corner.getAnimations()).toHaveLength(0)
  expect(corner.getBoundingClientRect().width).toBe(18)
  expect(status.textContent).toBe('Draft kept for “Groceries”')

  el.tear('n1')
  expect(corner.querySelectorAll('.flap')).toHaveLength(1)
  expect(status.textContent).toBe('Draft discarded')
  el.restore('n1')
  el.commit('n1')
  expect(corner.isConnected).toBe(false)
  expect(status.textContent).toBe('Draft saved')
})
