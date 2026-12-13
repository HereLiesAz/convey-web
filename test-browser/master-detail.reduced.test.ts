import { afterEach, expect, it } from 'vitest'
import '../src/pleat.js'
import '../src/bench.js'
import '../src/thread.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyPleatElement } from '../src/pleat.js'
import type { ConveyBenchElement } from '../src/bench.js'
import type { ConveyThreadElement } from '../src/thread.js'

// With `prefers-reduced-motion: reduce` nothing animates: regions open and close at once and thread
// rows do not scale, though the outlines still say who is related.

afterEach(() => {
  document.body.innerHTML = ''
})

it('a pleat opens and closes at once, with nothing animating', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `<convey-pleat item-id="a" style="width:320px"><b slot="header">H</b><p slot="peek" style="height:60px;margin:0">p</p></convey-pleat>`
  const el = document.querySelector('convey-pleat') as ConveyPleatElement
  const peek = el.shadowRoot!.querySelector('.peek') as HTMLElement
  el.depth = 'peek'
  expect(peek.hidden).toBe(false)
  expect(peek.getAnimations()).toHaveLength(0)
  expect(peek.getBoundingClientRect().height).toBe(60)
  el.depth = 'folded'
  expect(peek.hidden).toBe(true)
  expect(peek.getAnimations()).toHaveLength(0)
})

it('a bench changes height at once', () => {
  document.body.innerHTML = `<convey-bench style="width:400px"></convey-bench>`
  const el = document.querySelector('convey-bench') as ConveyBenchElement<string>
  el.renderItem = (item) => {
    const d = document.createElement('div')
    d.style.height = item.value
    return d
  }
  el.place({ id: '1', label: 'A', value: '40px' })
  el.place({ id: '2', label: 'B', value: '90px' })
  expect((el.shadowRoot!.querySelector('.bench') as HTMLElement).getAnimations()).toHaveLength(0)
})

it('thread rows keep scale 1 and still carry the outline', () => {
  document.body.innerHTML = `
    <convey-thread style="width:300px">
      <div data-id="m1" tabindex="0" style="height:40px">one</div>
      <div data-id="m9" tabindex="0" style="height:40px">nine</div>
    </convey-thread>`
  const el = document.querySelector('convey-thread') as ConveyThreadElement
  el.gather('m1')
  const m1 = document.querySelector('[data-id="m1"]') as HTMLElement
  const m9 = document.querySelector('[data-id="m9"]') as HTMLElement
  expect(m1.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(m1).scale).toBe('1')
  expect(getComputedStyle(m9).scale).toBe('1')
  expect(getComputedStyle(m1).outlineWidth).toBe('2px')
  expect(m1.getBoundingClientRect().width).toBe(300)
})
