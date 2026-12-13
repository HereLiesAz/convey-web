import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/return-pin.js'
import {
  ConveyReturnPinElement,
  ConveyReturnPinJobs,
  ConveyReturnPinState,
  conveyReturnPinDescription,
  type ConveyReturnPinReturnDetail,
} from '../src/return-pin.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyReturnPinState (ConveyMasterDetailTest.returnPinOrdersByScrollFractionAndFlattensOnCompletion)', () => {
  it('orders by scroll fraction and flattens on completion', () => {
    const state = new ConveyReturnPinState()
    state.pin('b', 'Draft B', 0.8)
    state.pin('a', 'Draft A', 0.2)
    expect(state.pins.map((p) => p.id)).toEqual(['a', 'b'])

    expect(state.flatten('a')).toBe(true)
    expect(state.isPinned('a')).toBe(false)
    expect(state.pins.map((p) => p.id)).toEqual(['b'])
    expect(state.flatten('a')).toBe(false)
  })

  it('clamps the fraction into 0..1 (infinities too) and trims the label', () => {
    const state = new ConveyReturnPinState()
    state.pin('a', '  Draft A  ', 1.7)
    state.pin('b', 'B', -3)
    state.pin('c', 'C', Infinity)
    state.pin('d', 'D', -Infinity)
    const by = Object.fromEntries(state.pins.map((p) => [p.id, p]))
    expect(by.a!.scrollFraction).toBe(1)
    expect(by.a!.label).toBe('Draft A')
    expect(by.b!.scrollFraction).toBe(0)
    expect(by.c!.scrollFraction).toBe(1)
    expect(by.d!.scrollFraction).toBe(0)
  })

  it('re-pinning updates in place, and equal fractions keep their pinned order', () => {
    const state = new ConveyReturnPinState()
    state.pin('a', 'A', 0.5)
    state.pin('b', 'B', 0.5)
    state.pin('a', 'A2', 0.5)
    expect(state.pins.map((p) => [p.id, p.label])).toEqual([['a', 'A2'], ['b', 'B']])
    state.pin('a', 'A2', 0.9)
    expect(state.pins.map((p) => p.id)).toEqual(['b', 'a'])
  })

  it('refuses a blank id or label and a NaN fraction', () => {
    const state = new ConveyReturnPinState()
    expect(() => state.pin('', 'A', 0)).toThrow(ConveyViolationError)
    expect(() => state.pin('  ', 'A', 0)).toThrow(ConveyViolationError)
    expect(() => state.pin('a', ' ', 0)).toThrow(ConveyViolationError)
    expect(() => state.pin('a', 'A', NaN)).toThrow(ConveyViolationError)
    expect(state.pins).toEqual([])
  })

  it('gives its pins as a copy', () => {
    const state = new ConveyReturnPinState()
    state.pin('a', 'A', 0.1)
    const pins = state.pins as unknown as unknown[]
    pins.length = 0
    expect(state.pins).toHaveLength(1)
  })

  it('the description is Kotlin\'s', () => {
    expect(conveyReturnPinDescription({ label: 'Draft A' })).toBe('Return to Draft A')
  })
})

const mount = (attrs = ''): ConveyReturnPinElement => {
  document.body.innerHTML = `<convey-return-pin ${attrs}></convey-return-pin>`
  return document.querySelector('convey-return-pin') as ConveyReturnPinElement
}
const tabs = (el: ConveyReturnPinElement) => [...el.shadowRoot!.querySelectorAll('.tab')] as HTMLButtonElement[]

describe('<convey-return-pin>', () => {
  it('renders nothing while empty, then a tab per pin in scroll order', () => {
    const el = mount()
    expect(el.hasAttribute('has-pins')).toBe(false)
    el.pin('b', 'Draft B', 0.8)
    el.pin('a', 'Draft A', 0.2)
    expect(el.hasAttribute('has-pins')).toBe(true)
    expect(tabs(el).map((t) => t.textContent)).toEqual(['Draft A', 'Draft B'])
    expect(tabs(el)[0]!.getAttribute('aria-label')).toBe('Return to Draft A')
    expect(tabs(el)[0]!.style.getPropertyValue('--convey-return-pin-fraction')).toBe('0.2')
    expect(el.shadowRoot!.querySelector('.rail')!.getAttribute('aria-label')).toBe('Half-finished work')
  })

  it('names the rail from label', () => {
    const el = mount('label="Drafts"')
    el.pin('a', 'A', 0)
    expect(el.shadowRoot!.querySelector('.rail')!.getAttribute('aria-label')).toBe('Drafts')
    el.setAttribute('label', 'Open work')
    expect(el.shadowRoot!.querySelector('.rail')!.getAttribute('aria-label')).toBe('Open work')
  })

  it('announces a pin when it is added, not when it moves', () => {
    const el = mount()
    const status = el.shadowRoot!.querySelector('[role=status]')!
    el.pin('a', 'Draft A', 0.2)
    expect(status.textContent).toBe('Return to Draft A')
    el.pin('b', 'Draft B', 0.4)
    expect(status.textContent).toBe('Return to Draft B')
    el.pin('a', 'Draft A', 0.9)
    expect(status.textContent).toBe('Return to Draft B')
    el.flatten('a')
    el.flatten('b')
    expect(status.textContent).toBe('')
  })

  it('pressing a tab fires convey-return and leaves the pin for the caller to flatten', () => {
    const el = mount()
    const returned: ConveyReturnPinReturnDetail[] = []
    el.addEventListener('convey-return', (e) => returned.push((e as CustomEvent<ConveyReturnPinReturnDetail>).detail))
    el.pin('a', 'Draft A', 0.2)
    tabs(el)[0]!.click()
    expect(returned).toEqual([{ pin: { id: 'a', label: 'Draft A', scrollFraction: 0.2 } }])
    expect(el.isPinned('a')).toBe(true)
    el.flatten('a')
    expect(tabs(el)).toHaveLength(0)
    expect(el.hasAttribute('has-pins')).toBe(false)
  })

  it('registers its six jobs with the surface', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const el = document.createElement('convey-return-pin')
    system.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyReturnPinJobs))
    expect(ConveyReturnPinJobs).toHaveLength(6)
  })
})
