import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/ledger.js'
import '../src/checkpoint.js'
import '../src/seal.js'
import '../src/receipt.js'
import '../src/sweep.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { ConveyLedgerState, type ConveyLedgerElement } from '../src/ledger.js'
import { ConveyCheckpointState, type ConveyCheckpointElement } from '../src/checkpoint.js'
import type { ConveySealElement } from '../src/seal.js'
import { ConveyReceiptState, type ConveyReceiptElement } from '../src/receipt.js'
import type { ConveySweepElement } from '../src/sweep.js'

// With `prefers-reduced-motion: reduce` nothing animates: a ledger value is simply replaced, a
// checkpoint opens and closes at once, the seal's fill steps and the press still takes its time
// (the inertia is the point, not the motion), the receipt swaps, and the sweep's front is just there.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

const part = (host: Element, selector: string) => host.shadowRoot!.querySelector(selector) as HTMLElement

it('is under rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

it('a ledger value is replaced with no animation', () => {
  document.body.innerHTML = '<convey-ledger></convey-ledger>'
  const el = document.querySelector('convey-ledger') as ConveyLedgerElement
  const state = new ConveyLedgerState([{ id: 't', label: 'Total', value: '$400' }])
  el.state = state
  state.put({ id: 't', label: 'Total', value: '$450' })
  const value = part(el, '.value')
  expect(value.getAnimations()).toHaveLength(0)
  expect(value.textContent).toBe('$450')
})

it('a checkpoint opens and closes at once, at natural height, with no inline leftovers', () => {
  document.body.innerHTML = '<convey-checkpoint stage-id="p" label="Pay"><div style="height:90px">fields</div></convey-checkpoint>'
  const el = document.querySelector('convey-checkpoint') as ConveyCheckpointElement
  const state = new ConveyCheckpointState()
  el.state = state
  const body = part(el, '.body')
  state.open('p')
  expect(body.getAnimations()).toHaveLength(0)
  expect(body.hidden).toBe(false)
  expect(body.style.cssText).toBe('')
  expect(body.getBoundingClientRect().height).toBe(90)
  state.toggle('p')
  expect(body.getAnimations()).toHaveLength(0)
  expect(body.hidden).toBe(true)
  expect(body.style.cssText).toBe('')
})

it('a seal still takes its press, with its fill stepping and never animating', async () => {
  document.body.innerHTML = '<convey-seal label="Send"></convey-seal>'
  const el = document.querySelector('convey-seal') as ConveySealElement
  el.act = ConveyAct.send({ id: 's', subject: 'm', to: 't' })
  const fill = part(el, '.fill')
  const seen: string[] = []
  el.addEventListener('convey-seal', () => seen.push('sealed'))
  part(el, '.seal').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 3, button: 0, isPrimary: true }))
  await sleep(220)
  expect(fill.getAnimations()).toHaveLength(0)
  expect(fill.style.transform).toMatch(/^scaleX\(0\.\d+\)$/)
  expect(seen).toHaveLength(0)
  await sleep(500)
  expect(seen).toEqual(['sealed'])
  expect(fill.getAnimations()).toHaveLength(0)
  expect(fill.style.transform).toBe('scaleX(1)')
})

it('a receipt swaps from the draft to the card with nothing animating and nothing left on the host', () => {
  document.body.innerHTML = '<convey-receipt label="Order"><p>draft</p></convey-receipt>'
  const el = document.querySelector('convey-receipt') as ConveyReceiptElement
  const state = new ConveyReceiptState()
  el.state = state
  state.seal('Placed')
  expect(el.getAnimations()).toHaveLength(0)
  expect(part(el, '.card').getAnimations()).toHaveLength(0)
  expect(part(el, '.card').hidden).toBe(false)
  expect(part(el, '.drafting').hidden).toBe(true)
  expect(el.style.cssText).toBe('')
})

it('a sweep lands its front at once: solid, outlined, nothing animating', () => {
  document.body.innerHTML = '<convey-sweep style="height:200px"><p>rows</p></convey-sweep>'
  const el = document.querySelector('convey-sweep') as ConveySweepElement
  el.toggle({ x: 5, y: 5 })
  // The front is drawn by the <convey-nucleation> the sweep is hosted on.
  const nucleation = el.shadowRoot!.querySelector('convey-nucleation')!
  const circle = nucleation.shadowRoot!.querySelector('.fill') as SVGCircleElement
  expect(el.state.frontPhase).toBe('solid')
  expect(circle.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(nucleation.shadowRoot!.querySelector('.ring')!).borderTopWidth).toBe('2px')
  expect(nucleation.shadowRoot!.querySelector('.status')!.textContent).toBe('Entered Triage mode')
})
