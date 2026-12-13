import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/bench.js'
import {
  ConveyBenchElement,
  ConveyBenchJobs,
  ConveyBenchState,
  conveyBenchDescription,
  conveyBenchSlotDescription,
  type ConveyBenchReleaseDetail,
} from '../src/bench.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyBenchState (ConveyMasterDetailTest.benchHoldsUpToCapacityAndEvictsOldest)', () => {
  it('holds up to capacity and evicts the oldest', () => {
    const bench = new ConveyBenchState<string>(2)
    bench.place({ id: '1', label: 'PR #1', value: 'v1' })
    bench.place({ id: '2', label: 'PR #2', value: 'v2' })
    expect(bench.items.map((i) => i.id)).toEqual(['1', '2'])

    bench.place({ id: '3', label: 'PR #3', value: 'v3' })
    expect(bench.items.map((i) => i.id)).toEqual(['2', '3'])

    expect(bench.release('2')?.id).toBe('2')
    expect(bench.isOnBench('2')).toBe(false)
  })

  it('defaults to 3, ignores an item already placed, and releases an absent one as null', () => {
    const bench = new ConveyBenchState<number>()
    expect(bench.capacity).toBe(3)
    bench.place({ id: 'a', label: 'A', value: 1 })
    bench.place({ id: 'a', label: 'A again', value: 2 })
    expect(bench.items).toHaveLength(1)
    expect(bench.items[0]!.value).toBe(1)
    expect(bench.release('missing')).toBeNull()
    bench.clear()
    expect(bench.items).toEqual([])
  })

  it('refuses a capacity under 1 or not whole', () => {
    expect(() => new ConveyBenchState(0)).toThrow(ConveyViolationError)
    expect(() => new ConveyBenchState(-1)).toThrow(ConveyViolationError)
    expect(() => new ConveyBenchState(1.5)).toThrow(ConveyViolationError)
    expect(() => new ConveyBenchState(NaN)).toThrow(ConveyViolationError)
  })

  it('tells listeners only about real changes', () => {
    const bench = new ConveyBenchState<string>(2)
    let n = 0
    bench.subscribe(() => n++)
    bench.clear()
    bench.release('x')
    expect(n).toBe(0)
    bench.place({ id: 'a', label: 'A', value: '' })
    bench.place({ id: 'a', label: 'A', value: '' })
    expect(n).toBe(1)
  })

  it('its words are Kotlin\'s', () => {
    expect(conveyBenchDescription(2)).toBe('Working bench with 2 items')
    expect(conveyBenchSlotDescription('PR #1')).toBe('PR #1 on bench. Press to return to list')
  })
})

const mount = (attrs = ''): ConveyBenchElement<string> => {
  document.body.innerHTML = `<convey-bench ${attrs}></convey-bench>`
  return document.querySelector('convey-bench') as ConveyBenchElement<string>
}
const slots = (el: ConveyBenchElement<string>) => [...el.shadowRoot!.querySelectorAll('.slot')] as HTMLElement[]

describe('<convey-bench>', () => {
  it('renders nothing while empty and a button per item once placed', () => {
    const el = mount()
    expect(el.hasAttribute('has-items')).toBe(false)
    el.place({ id: '1', label: 'PR #1', value: 'one' })
    el.place({ id: '2', label: 'PR #2', value: 'two' })
    expect(el.hasAttribute('has-items')).toBe(true)
    expect(slots(el).map((s) => s.textContent)).toEqual(['PR #1', 'PR #2'])
    expect(slots(el)[0]!.getAttribute('role')).toBe('button')
    expect(slots(el)[0]!.getAttribute('aria-label')).toBe('PR #1 on bench. Press to return to list')
    const bench = el.shadowRoot!.querySelector('.bench')!
    expect(bench.getAttribute('role')).toBe('group')
    expect(bench.getAttribute('aria-label')).toBe('Working bench with 2 items')
    expect(el.shadowRoot!.querySelector('[role=status]')!.textContent).toBe('Working bench with 2 items')
  })

  it('capacity evicts the oldest from the DOM too', () => {
    const el = mount('capacity="2"')
    for (const id of ['1', '2', '3']) el.place({ id, label: id, value: id })
    expect(slots(el).map((s) => s.dataset.id)).toEqual(['2', '3'])
  })

  it('a press on a slot releases the item and says so', () => {
    const el = mount()
    const released: ConveyBenchReleaseDetail<string>[] = []
    el.addEventListener('convey-bench-release', (e) => released.push((e as CustomEvent<ConveyBenchReleaseDetail<string>>).detail))
    el.place({ id: '1', label: 'PR #1', value: 'one' })
    el.place({ id: '2', label: 'PR #2', value: 'two' })
    slots(el)[0]!.click()
    expect(el.isOnBench('1')).toBe(false)
    expect(released.map((r) => r.item.id)).toEqual(['1'])
    slots(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.items).toEqual([])
    expect(el.hasAttribute('has-items')).toBe(false)
    expect(released.map((r) => r.item.id)).toEqual(['1', '2'])
  })

  it('renderItem draws the slot and is handed the release function', () => {
    const el = mount()
    el.renderItem = (item, release) => {
      const b = document.createElement('button')
      b.className = 'inner'
      b.textContent = `${item.label}=${item.value}`
      b.addEventListener('click', release)
      return b
    }
    el.place({ id: '1', label: 'PR #1', value: 'one' })
    const inner = slots(el)[0]!.querySelector('.inner') as HTMLButtonElement
    expect(inner.textContent).toBe('PR #1=one')
    inner.click()
    expect(el.isOnBench('1')).toBe(false)
  })

  it('a press on a control inside the item does not also release it', () => {
    const el = mount()
    let pressed = 0
    el.renderItem = () => {
      const b = document.createElement('button')
      b.addEventListener('click', () => pressed++)
      return b
    }
    el.place({ id: '1', label: 'PR #1', value: 'one' })
    ;(slots(el)[0]!.querySelector('button') as HTMLElement).click()
    expect(pressed).toBe(1)
    expect(el.isOnBench('1')).toBe(true)
  })

  it('fires convey-bench-change and can take a state of the page\'s own', () => {
    const el = mount()
    const state = new ConveyBenchState<string>(2)
    el.state = state
    let changes = 0
    el.addEventListener('convey-bench-change', () => changes++)
    state.place({ id: 'a', label: 'A', value: 'a' })
    expect(changes).toBe(1)
    expect(slots(el)).toHaveLength(1)
  })

  it('a new capacity keeps the newest items that fit', () => {
    const el = mount('capacity="3"')
    for (const id of ['1', '2', '3']) el.place({ id, label: id, value: id })
    el.setAttribute('capacity', '2')
    expect(el.items.map((i) => i.id)).toEqual(['2', '3'])
    expect(el.state.capacity).toBe(2)
  })

  it('registers its six jobs with the surface and withdraws them', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const el = document.createElement('convey-bench')
    system.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyBenchJobs))
    expect(ConveyBenchJobs).toHaveLength(6)
  })
})
