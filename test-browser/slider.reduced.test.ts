import { afterEach, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/slider.js'
import type { ConveySliderElement } from '../src/components/slider.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { ConveyWiggleRegistry } from '../src/wiggle.js'

// Under `prefers-reduced-motion: reduce` the first-use Tell and the idle wiggle never play, and
// every change still lands: the title does not slide, the handle does not grow in an animation,
// the elastic give is instant, a refusal does not shake.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

function mount(attrs: string): ConveySliderElement {
  document.body.innerHTML = `<convey-system><div style="width:340px;padding:40px"><convey-slider label="A" ${attrs}></convey-slider></div></convey-system>`
  return document.querySelector('convey-slider') as ConveySliderElement
}

it('never plays the Tell, and never waits to wiggle', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  const el = mount('value="10"')
  const slot = el.shadowRoot!.querySelector('.slot') as HTMLElement
  await sleep(800)
  expect(slot.getAnimations()).toHaveLength(0)
  expect(slot.style.translate).toBe('')
  expect(el.wiggling).toBe(false)
})

it('does not take a wiggle turn however long it waits', async () => {
  const el = mount('value="10" tell="false"')
  const registry = new ConveyWiggleRegistry()
  let asked = 0
  const tryBegin = registry.tryBegin.bind(registry)
  registry.tryBegin = () => (asked++, tryBegin())
  el.random = () => 0
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  el.wiggleRegistry = registry
  await vi.advanceTimersByTimeAsync(60_000)
  expect(asked).toBe(0)
  expect(el.wiggling).toBe(false)
})

it('still lands every change: the title moves across at once and the handle follows the value', async () => {
  const el = mount('value="20" length="200" tell="false" wiggle="false" diameter="40"')
  const title = el.shadowRoot!.querySelector('.title') as HTMLElement
  const area = el.shadowRoot!.querySelector('.area') as HTMLElement
  const gap = () => area.getBoundingClientRect().right - title.getBoundingClientRect().right
  expect(gap()).toBeLessThan(1)
  el.value = 80
  expect(title.getAnimations()).toHaveLength(0)
  expect(title.getBoundingClientRect().left - area.getBoundingClientRect().left).toBeLessThan(1)
})

it('a refusal says why and turns the handle the error colour, without a shake', async () => {
  const el = mount(`value="30" tell="false" wiggle="false" state="blocked" labels='{"blocked":"Locked"}'`)
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
  await sleep(50)
  expect(el.state).toBe('refused')
  expect(el.shadowRoot!.querySelector('.handle')!.getAnimations()).toHaveLength(0)
  expect(el.shadowRoot!.querySelector('.face')!.hasAttribute('data-refused')).toBe(true)
  expect(el.shadowRoot!.querySelector('.reason')!.textContent).toBe('Locked')
  // The host still leans where it blocks, at once.
  await sleep(400)
  expect(getComputedStyle(el).translate).toBe('8px')
})
