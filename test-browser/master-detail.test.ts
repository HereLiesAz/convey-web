import { afterEach, expect, it } from 'vitest'
import '../src/pleat.js'
import '../src/bench.js'
import '../src/return-pin.js'
import '../src/thread.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyPleatElement } from '../src/pleat.js'
import type { ConveyBenchElement } from '../src/bench.js'
import type { ConveyReturnPinElement } from '../src/return-pin.js'
import type { ConveyThreadElement } from '../src/thread.js'

// In a real engine: a pleat region really grows and shrinks in height, bench slots really sit side
// by side, return-pin tabs really stack in scroll order, thread rows really scale.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

it('a pleat region grows in height when it opens and shrinks away when it closes', async () => {
  expect(ConveyMotionPolicy.current).not.toBe('rest')
  document.body.innerHTML = `
    <convey-pleat item-id="a" style="width:320px">
      <b slot="header">Header</b>
      <p slot="peek" style="height:60px;margin:0">peek</p>
      <p slot="full" style="height:200px;margin:0">full</p>
    </convey-pleat>`
  const el = document.querySelector('convey-pleat') as ConveyPleatElement
  const peek = el.shadowRoot!.querySelector('.peek') as HTMLElement
  const folded = el.getBoundingClientRect().height

  el.depth = 'peek'
  expect(peek.hidden).toBe(false)
  const anim = peek.getAnimations()[0]!
  expect(anim).toBeDefined()
  anim.pause()
  anim.currentTime = 0
  expect(peek.getBoundingClientRect().height).toBeLessThan(2)
  anim.play()
  await anim.finished
  await sleep(20)
  expect(Math.abs(peek.getBoundingClientRect().height - 60)).toBeLessThan(1)
  expect(el.getBoundingClientRect().height).toBeGreaterThan(folded + 50)

  el.depth = 'folded'
  expect(peek.getAnimations().length).toBeGreaterThan(0)
  await peek.getAnimations()[0]!.finished
  await sleep(20)
  expect(peek.hidden).toBe(true)
  expect(Math.abs(el.getBoundingClientRect().height - folded)).toBeLessThan(1)
})

it('opening an item to Full leaves the rows around it visible, and the Full one has the primary border', () => {
  document.body.innerHTML = `
    <div id="list" style="width:320px">
      <convey-pleat item-id="a"><b slot="header">A</b><p slot="full" style="height:100px;margin:0">full</p></convey-pleat>
      <convey-pleat item-id="b"><b slot="header">B</b><p slot="full" style="height:100px;margin:0">full</p></convey-pleat>
    </div>`
  const [a, b] = [...document.querySelectorAll('convey-pleat')] as ConveyPleatElement[]
  const bTop = b!.getBoundingClientRect().top
  a!.depth = 'full'
  expect(a!.getBoundingClientRect().top).toBeGreaterThanOrEqual(0)
  expect(b!.getBoundingClientRect().top).toBeGreaterThanOrEqual(bTop)
  const border = (el: Element) => getComputedStyle(el.shadowRoot!.querySelector('.pleat')!).borderTopColor
  expect(border(a!)).not.toBe(border(b!))
})

it('bench slots sit side by side in equal widths and release in place', () => {
  document.body.innerHTML = `<convey-bench style="width:600px"></convey-bench>`
  const el = document.querySelector('convey-bench') as ConveyBenchElement<string>
  for (const id of ['1', '2', '3']) el.place({ id, label: `PR ${id}`, value: id })
  const slots = [...el.shadowRoot!.querySelectorAll('.slot')].map((s) => s.getBoundingClientRect())
  expect(slots).toHaveLength(3)
  expect(Math.abs(slots[0]!.top - slots[2]!.top)).toBeLessThan(1)
  expect(slots[1]!.left).toBeGreaterThan(slots[0]!.right - 1)
  expect(Math.abs(slots[0]!.width - slots[2]!.width)).toBeLessThan(1)
  ;(el.shadowRoot!.querySelectorAll('.slot')[1] as HTMLElement).click()
  expect(el.shadowRoot!.querySelectorAll('.slot')).toHaveLength(2)
  el.clear()
  expect(el.getBoundingClientRect().height).toBe(0)
})

it('return pin tabs stack in scroll order, aligned to the trailing edge, each a 12px-text button', () => {
  document.body.innerHTML = `<convey-return-pin style="width:200px"></convey-return-pin>`
  const el = document.querySelector('convey-return-pin') as ConveyReturnPinElement
  el.pin('b', 'Longer draft title', 0.8)
  el.pin('a', 'Draft A', 0.2)
  const tabs = [...el.shadowRoot!.querySelectorAll('.tab')] as HTMLElement[]
  const [first, second] = tabs.map((t) => t.getBoundingClientRect())
  expect(tabs[0]!.textContent).toBe('Draft A')
  expect(first!.bottom).toBeLessThan(second!.top)
  expect(Math.abs(first!.right - second!.right)).toBeLessThan(1)
  expect(getComputedStyle(tabs[0]!).fontSize).toBe('12px')
  const radii = getComputedStyle(tabs[0]!)
  expect(radii.borderTopLeftRadius).toBe('10px')
  expect(radii.borderTopRightRadius).toBe('0px')
})

it('thread rows scale to Kotlin\'s numbers and the related ones are outlined', async () => {
  document.body.innerHTML = `
    <convey-thread style="width:300px">
      <div data-id="m1" tabindex="0" style="height:40px">one</div>
      <div data-id="m2" tabindex="0" style="height:40px">two</div>
      <div data-id="m9" tabindex="0" style="height:40px">nine</div>
    </convey-thread>`
  const el = document.querySelector('convey-thread') as ConveyThreadElement
  el.links = [{ fromId: 'm1', toId: 'm2', relation: 'reply' }]
  const row = (id: string) => document.querySelector(`[data-id="${id}"]`) as HTMLElement
  el.gather('m1')
  await sleep(1200)
  expect(getComputedStyle(row('m1')).scale).toBe('1.015')
  expect(getComputedStyle(row('m2')).scale).toBe('1.005')
  expect(getComputedStyle(row('m9')).scale).toBe('0.985')
  expect(getComputedStyle(row('m1')).outlineWidth).toBe('2px')
  expect(getComputedStyle(row('m2')).outlineWidth).toBe('1px')
  expect(getComputedStyle(row('m9')).outlineStyle).toBe('none')
  const w = row('m1').getBoundingClientRect().width
  expect(Math.abs(w - 300 * 1.015)).toBeLessThan(0.5)

  el.release()
  await sleep(1200)
  for (const id of ['m1', 'm2', 'm9']) expect(getComputedStyle(row(id)).scale).toBe('1')
})

it('focus gathers a thread row', () => {
  document.body.innerHTML = `
    <convey-thread><div data-id="m1" tabindex="0">one</div><div data-id="m9" tabindex="0">nine</div></convey-thread>`
  const el = document.querySelector('convey-thread') as ConveyThreadElement
  ;(document.querySelector('[data-id="m1"]') as HTMLElement).focus()
  expect(el.anchorId).toBe('m1')
  expect(document.querySelector('[data-id="m9"]')!.getAttribute('thread-posture')).toBe('receded')
})
