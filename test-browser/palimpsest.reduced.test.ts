import { afterEach, expect, it } from 'vitest'
import '../src/palimpsest.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyPalimpsestElement } from '../src/palimpsest.js'

// With `prefers-reduced-motion: reduce` the impressions separate, settle and register at once.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest separation and registration land at once', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-palimpsest style="width:320px;font:20px/30px serif">
      <p data-field="time" data-label="Time" style="margin:0;font:inherit">7 pm</p>
    </convey-palimpsest>`
  const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
  const time = document.querySelector('[data-field="time"]') as HTMLElement
  el.compare({ label: 'Yours', values: { time: '7 pm' } }, { label: 'Ada’s', values: { time: '8 pm' } })
  const layer = el.shadowRoot!.querySelector('.layer') as HTMLElement
  const theirs = el.shadowRoot!.querySelector('.impression[data-side="theirs"]') as HTMLElement
  const top = time.getBoundingClientRect().top
  layer.dispatchEvent(new PointerEvent('pointerenter'))
  expect(theirs.getAnimations()).toHaveLength(0)
  expect(theirs.getBoundingClientRect().top - top).toBeCloseTo(15, 1)
  el.choose('time', 'theirs')
  expect(time.textContent).toBe('8 pm')
  expect(theirs.hidden).toBe(true)
  expect((el.shadowRoot!.querySelector('.status') as HTMLElement).textContent).toBe('Time: Ada’s kept')
})
