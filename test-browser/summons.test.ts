import { afterEach, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/offer.js'
import '../src/summons.js'
import { ConveyAct } from '../src/act.js'
import type { ConveySummonsElement } from '../src/summons.js'
import type { ConveyOfferElement } from '../src/offer.js'

// In a real engine: a match really rises where it is and the rest really sink and fade, the
// active match carries a visible outline, and choosing scrolls to the control, focuses it and
// plays one Tell on it.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(): { summons: ConveySummonsElement; del: ConveyOfferElement; inv: ConveyOfferElement; input: HTMLInputElement } {
  document.body.innerHTML = `
    <convey-system>
      <convey-summons></convey-summons>
      <div style="height:1400px"></div>
      <convey-offer id="del" purpose="Delete account" style="margin:40px"><span slot="invite">Delete</span></convey-offer>
      <convey-offer id="inv" purpose="Send invoice" style="margin:40px"><span slot="invite">Send</span></convey-offer>
    </convey-system>`
  const del = document.getElementById('del') as ConveyOfferElement
  const inv = document.getElementById('inv') as ConveyOfferElement
  del.act = ConveyAct.destroyIrreversibly({ id: 'account.delete', subject: 'account', target: 'settings' })
  inv.act = ConveyAct.send({ id: 'invoice.send', subject: 'invoice', to: 'client' })
  const summons = document.querySelector('convey-summons') as ConveySummonsElement
  return { summons, del, inv, input: summons.shadowRoot!.querySelector('input')! }
}

function type(input: HTMLInputElement, text: string): void {
  input.focus()
  input.value = text
  input.dispatchEvent(new Event('input'))
}

const top = (el: Element) => el.getBoundingClientRect().top

it('a match rises and grows where it lives; the rest sink and fade; Escape brings them back', async () => {
  const { del, inv, input } = mount()
  const delTop = top(del)
  const invTop = top(inv)
  type(input, 'delete')
  expect(del.getAnimations().length).toBeGreaterThan(0)
  await sleep(1200)
  expect(top(del)).toBeLessThan(delTop - 3)
  expect(Number(getComputedStyle(inv).opacity)).toBeCloseTo(0.35, 2)
  // Receding is a scale about the centre: the box shrinks, it does not drop.
  expect(inv.getBoundingClientRect().height).toBeLessThan(inv.offsetHeight)
  expect(top(inv)).toBeGreaterThan(invTop)
  expect(getComputedStyle(del).outlineStyle).toBe('solid')
  expect(getComputedStyle(del).outlineWidth).toBe('2px')

  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await sleep(1200)
  expect(top(del)).toBeCloseTo(delTop, 1)
  expect(getComputedStyle(inv).opacity).toBe('1')
  expect(getComputedStyle(del).outlineStyle).toBe('none')
})

it('Enter escorts: the control is scrolled into view, focused, and tells once', async () => {
  const { del, input } = mount()
  window.scrollTo(0, 0)
  expect(top(del)).toBeGreaterThan(window.innerHeight)
  type(input, 'acc')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  const box = del.shadowRoot!.querySelector('.box')
  expect(del.shadowRoot!.activeElement).toBe(box)
  expect(document.activeElement).toBe(del)
  // One Tell on the control itself.
  expect(del.getAnimations().some((a) => (a as CSSAnimation).effect !== null)).toBe(true)
  await sleep(1600)
  const r = del.getBoundingClientRect()
  expect(r.top).toBeGreaterThanOrEqual(0)
  expect(r.bottom).toBeLessThanOrEqual(window.innerHeight)
  expect(del.getAnimations()).toHaveLength(0)
  expect(del.style.transform).toBe('')
})

it('arrow keys move the outline between matches while focus stays in the field', async () => {
  const { del, inv, input } = mount()
  type(input, 's') // "settings" and "send": both match
  expect(getComputedStyle(del).outlineWidth).toBe('2px')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(getComputedStyle(inv).outlineWidth).toBe('2px')
  expect(getComputedStyle(del).outlineStyle).toBe('none')
  expect(document.activeElement?.localName).toBe('convey-summons')
  expect(document.activeElement?.shadowRoot?.activeElement).toBe(input)
})

it('a real / keypress from the page focuses the field and scrolls it into view; a typed slash stays a slash', async () => {
  const { summons, inv, input } = mount()
  window.scrollTo(0, document.documentElement.scrollHeight)
  inv.focus()
  await userEvent.keyboard('/')
  expect(summons.shadowRoot!.activeElement).toBe(input)
  await sleep(600)
  expect(input.getBoundingClientRect().top).toBeGreaterThanOrEqual(0)
  expect(input.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight)
  await userEvent.keyboard('a/b')
  expect(input.value).toBe('a/b')
  await userEvent.keyboard('{Escape}')
  await userEvent.keyboard('{Escape}')
  expect(document.activeElement).toBe(inv)
})

it('an offer inside a display:none container is not matched', () => {
  const { summons, del, inv, input } = mount()
  const box = document.createElement('div')
  box.style.display = 'none'
  inv.before(box)
  box.append(inv)
  type(input, 'send')
  expect(summons.results).toEqual([])
  type(input, 'delete')
  expect(summons.results.map((m) => m.element)).toEqual([del])
})

it('an offer with visibility: hidden or opacity: 0 is not matched', () => {
  const { summons, del, inv, input } = mount()
  inv.style.visibility = 'hidden'
  type(input, 'send')
  expect(summons.results).toEqual([])
  del.style.opacity = '0'
  type(input, 'delete')
  expect(summons.results).toEqual([])
})

it('a summons hidden by CSS leaves the shortcut to a visible one', async () => {
  const { summons, input } = mount()
  const panel = document.createElement('div')
  panel.style.display = 'none'
  const hidden = document.createElement('convey-summons') as ConveySummonsElement
  panel.append(hidden)
  // Listening first: the hidden summons sees the press before the visible one.
  summons.remove()
  document.querySelector('convey-system')!.prepend(panel)
  document.querySelector('convey-system')!.append(summons)
  document.body.focus()
  await userEvent.keyboard('/')
  expect(summons.shadowRoot!.activeElement).toBe(input)
  expect(hidden.shadowRoot!.activeElement).toBe(null)
})
