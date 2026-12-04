import { afterEach, expect, it } from 'vitest'
import '../src/aperture.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyApertureElement } from '../src/aperture.js'

// With `prefers-reduced-motion: reduce` the blades are set where they end: no turning, no hover
// tell, no shake.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the aperture opens and refuses at once, and pointing at it moves nothing', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = '<convey-aperture label="Camera" style="width:320px;height:200px"></convey-aperture>'
  const el = document.querySelector('convey-aperture') as ConveyApertureElement
  const blades = [...el.shadowRoot!.querySelectorAll('rect')]
  el.dispatchEvent(new PointerEvent('pointerenter'))
  expect(blades[0]!.style.transform).toBe('rotate(0deg)')
  el.request = async () => 'ok'
  el.engage()
  await new Promise((r) => setTimeout(r, 0))
  expect(el.state).toBe('open')
  expect(blades.every((b) => b.getAnimations().length === 0)).toBe(true)
  expect(blades[0]!.style.transform).toBe('rotate(92deg)')
  el.close()
  el.request = async () => {
    throw new DOMException('no', 'NotAllowedError')
  }
  el.engage()
  await new Promise((r) => setTimeout(r, 0))
  expect(el.state).toBe('refused')
  expect((el.shadowRoot!.querySelector('svg') as SVGSVGElement).getAnimations()).toHaveLength(0)
})
