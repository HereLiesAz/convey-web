import { afterEach, expect, it } from 'vitest'
import '../src/components/scrub-field.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { SCRUB_LINGER_MS, type ConveyScrubFieldElement } from '../src/components/scrub-field.js'

// With `prefers-reduced-motion: reduce` the dot does not travel home: after the linger it is
// simply gone, and the field does not swell.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the dot goes home after the linger without moving there', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = '<div style="padding:200px"><convey-scrub-field label="Tempo" value="50" auto></convey-scrub-field></div>'
  const el = document.querySelector('convey-scrub-field') as ConveyScrubFieldElement
  const field = el.shadowRoot!.querySelector('.field') as HTMLElement
  const dot = el.shadowRoot!.querySelector('.dot') as HTMLElement
  const r = field.getBoundingClientRect()
  const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  const ev = (type: string, x: number) =>
    field.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: c.y, pointerId: 3, bubbles: true, composed: true }))
  ev('pointerdown', c.x)
  ev('pointermove', c.x + 100)
  ev('pointerup', c.x + 100)
  expect(el.value).toBe(100)
  await new Promise((resolve) => setTimeout(resolve, SCRUB_LINGER_MS + 40))
  expect(el.hasAttribute('data-active')).toBe(false)
  expect(dot.getAnimations()).toHaveLength(0)
  expect(field.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(dot).visibility).toBe('hidden')
})
