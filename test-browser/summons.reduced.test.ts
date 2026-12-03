import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/offer.js'
import '../src/summons.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveySummonsElement } from '../src/summons.js'
import type { ConveyOfferElement } from '../src/offer.js'

// With `prefers-reduced-motion: reduce` nothing rises or sinks: a match gains a hairline outline
// and the rest fade, at once, and choosing still escorts without a Tell.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest a match is outlined and the rest fade, statically; choosing escorts with no Tell', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-system>
      <convey-summons></convey-summons>
      <convey-offer id="a" purpose="Archive thread"><span slot="invite">Archive</span></convey-offer>
      <convey-offer id="b" purpose="Send invoice"><span slot="invite">Send</span></convey-offer>
      <convey-offer id="c" purpose="Archive all"><span slot="invite">Archive all</span></convey-offer>
    </convey-system>`
  const [a, b, c] = ['a', 'b', 'c'].map((id) => document.getElementById(id) as ConveyOfferElement)
  a!.act = ConveyAct.alter({ id: 'thread.archive', subject: 'thread', property: 'archived', target: 'inbox' })
  b!.act = ConveyAct.send({ id: 'invoice.send', subject: 'invoice', to: 'client' })
  c!.act = ConveyAct.alter({ id: 'all.archive', subject: 'all', property: 'archived', target: 'inbox' })
  const summons = document.querySelector('convey-summons') as ConveySummonsElement
  const input = summons.shadowRoot!.querySelector('input')!
  const tops = [a, b, c].map((el) => el!.getBoundingClientRect().top)

  input.focus()
  input.value = 'arch'
  input.dispatchEvent(new Event('input'))
  for (const el of [a, b, c]) expect(el!.getAnimations()).toHaveLength(0)
  expect([a, b, c].map((el) => el!.getBoundingClientRect().top)).toEqual(tops)
  expect(getComputedStyle(a!).outlineWidth).toBe('2px') // active
  expect(getComputedStyle(c!).outlineWidth).toBe('1px') // lifted, statically
  expect(getComputedStyle(c!).outlineStyle).toBe('solid')
  expect(getComputedStyle(b!).opacity).toBe('0.35')
  expect(getComputedStyle(b!).outlineStyle).toBe('none')

  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(a!.shadowRoot!.activeElement).toBe(a!.shadowRoot!.querySelector('.box'))
  expect(a!.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(b!).opacity).toBe('1')
  expect(getComputedStyle(c!).outlineStyle).toBe('none')
})
