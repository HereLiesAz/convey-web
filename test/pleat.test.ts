import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/pleat.js'
import {
  ConveyPleatElement,
  ConveyPleatJobs,
  ConveyPleatState,
  conveyPleatNextDepth,
  providePleatState,
  type ConveyPleatChangeDetail,
} from '../src/pleat.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('conveyPleatNextDepth', () => {
  it('cycles folded -> peek -> full -> folded', () => {
    expect(conveyPleatNextDepth('folded')).toBe('peek')
    expect(conveyPleatNextDepth('peek')).toBe('full')
    expect(conveyPleatNextDepth('full')).toBe('folded')
  })
})

describe('ConveyPleatState (ConveyMasterDetailTest.pleatCyclesDepthsAndEnforcesSingleFull)', () => {
  it('cycles depths and enforces a single Full', () => {
    const state = new ConveyPleatState(true)
    expect(state.depthOf('a')).toBe('folded')
    expect(state.cycle('a')).toBe('peek')
    expect(state.cycle('a')).toBe('full')

    // Opening "b" to Full demotes "a" cleanly to Peek.
    state.setDepth('b', 'full')
    expect(state.depthOf('a')).toBe('peek')
    expect(state.depthOf('b')).toBe('full')

    expect(state.cycle('b')).toBe('folded')
  })

  it('lets two items be Full when singleFull is false', () => {
    const state = new ConveyPleatState(false)
    state.setDepth('a', 'full')
    state.setDepth('b', 'full')
    expect(state.depthOf('a')).toBe('full')
    expect(state.depthOf('b')).toBe('full')
  })

  it('foldAll folds everything, and tells listeners only about real changes', () => {
    const state = new ConveyPleatState()
    let n = 0
    state.subscribe(() => n++)
    state.foldAll()
    expect(n).toBe(0)
    state.setDepth('a', 'peek')
    state.setDepth('a', 'peek')
    expect(n).toBe(1)
    state.foldAll()
    expect(n).toBe(2)
    expect(state.depthOf('a')).toBe('folded')
  })

  it('refuses a depth that is not one', () => {
    expect(() => new ConveyPleatState().setDepth('a', 'open' as never)).toThrow(TypeError)
  })
})

function mount(): ConveyPleatElement[] {
  document.body.innerHTML = `
    <convey-pleat item-id="a"><b slot="header">A</b><p slot="peek">peek a</p><p slot="full">full a</p></convey-pleat>
    <convey-pleat item-id="b"><b slot="header">B</b><p slot="peek">peek b</p><p slot="full">full b</p></convey-pleat>`
  return [...document.querySelectorAll('convey-pleat')] as ConveyPleatElement[]
}

const header = (el: ConveyPleatElement) => el.shadowRoot!.querySelector('.header') as HTMLElement
const region = (el: ConveyPleatElement, name: 'peek' | 'full') => el.shadowRoot!.querySelector(`.${name}`) as HTMLElement

describe('<convey-pleat>', () => {
  it('starts folded: the header is a collapsed button and no region shows', () => {
    const [a] = mount()
    expect(a!.depth).toBe('folded')
    expect(a!.getAttribute('depth')).toBe('folded')
    expect(header(a!).getAttribute('role')).toBe('button')
    expect(header(a!).getAttribute('aria-expanded')).toBe('false')
    expect(header(a!).getAttribute('aria-description')).toBe('folded')
    expect(region(a!, 'peek').hidden).toBe(true)
    expect(region(a!, 'full').hidden).toBe(true)
  })

  it('a press on the header cycles the depth and fires convey-pleat-change', () => {
    const [a] = mount()
    const seen: ConveyPleatChangeDetail[] = []
    a!.addEventListener('convey-pleat-change', (e) => seen.push((e as CustomEvent<ConveyPleatChangeDetail>).detail))
    header(a!).click()
    expect(a!.depth).toBe('peek')
    expect(region(a!, 'peek').hidden).toBe(false)
    expect(header(a!).getAttribute('aria-expanded')).toBe('true')
    header(a!).click()
    expect(a!.depth).toBe('full')
    expect(region(a!, 'peek').hidden).toBe(true)
    expect(region(a!, 'full').hidden).toBe(false)
    expect(header(a!).getAttribute('aria-description')).toBe('full')
    header(a!).click()
    expect(a!.depth).toBe('folded')
    expect(seen.map((d) => d.depth)).toEqual(['peek', 'full', 'folded'])
    expect(seen[0]!.id).toBe('a')
  })

  it('Enter and Space on the header press it', () => {
    const [a] = mount()
    header(a!).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(a!.depth).toBe('peek')
    header(a!).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(a!.depth).toBe('full')
  })

  it('a press on the item surface cycles it, but a press on a control inside leaves it alone', () => {
    document.body.innerHTML = `<convey-pleat item-id="a"><b slot="header">A</b><div slot="peek"><button id="go">Go</button><span id="text">text</span></div></convey-pleat>`
    const el = document.querySelector('convey-pleat') as ConveyPleatElement
    el.depth = 'peek'
    ;(document.getElementById('go') as HTMLElement).click()
    expect(el.depth).toBe('peek')
    ;(el.shadowRoot!.querySelector('.peek') as HTMLElement).click()
    expect(el.depth).toBe('full')
  })

  it('shares a provided state: opening one to Full demotes the other to Peek', () => {
    const list = document.createElement('div')
    providePleatState(list, new ConveyPleatState())
    list.innerHTML = `<convey-pleat item-id="a"></convey-pleat><convey-pleat item-id="b"></convey-pleat>`
    document.body.append(list)
    const [a, b] = [...document.querySelectorAll('convey-pleat')] as ConveyPleatElement[]
    a!.depth = 'full'
    b!.depth = 'full'
    expect(a!.depth).toBe('peek')
    expect(a!.getAttribute('depth')).toBe('peek')
    expect(b!.depth).toBe('full')
  })

  it('keeps a state of its own with none provided; single-full="false" lifts the rule', () => {
    document.body.innerHTML = `<convey-pleat item-id="a" single-full="false"></convey-pleat>`
    const a = document.querySelector('convey-pleat') as ConveyPleatElement
    expect(a.state.singleFull).toBe(false)
    a.depth = 'full'
    a.state.setDepth('z', 'full')
    expect(a.depth).toBe('full')
  })

  it('a depth written in the markup is the starting depth; the attribute drives the state', () => {
    document.body.innerHTML = `<convey-pleat item-id="a" depth="full"></convey-pleat>`
    const a = document.querySelector('convey-pleat') as ConveyPleatElement
    expect(a.depth).toBe('full')
    expect(region(a, 'full').hidden).toBe(false)
    a.setAttribute('depth', 'peek')
    expect(a.depth).toBe('peek')
    a.setAttribute('depth', 'nonsense')
    expect(a.getAttribute('depth')).toBe('peek')
  })

  it('falls back to data-id, then to a generated id', () => {
    document.body.innerHTML = `<convey-pleat data-id="row-1"></convey-pleat><convey-pleat></convey-pleat><convey-pleat></convey-pleat>`
    const [a, b, c] = [...document.querySelectorAll('convey-pleat')] as ConveyPleatElement[]
    expect(a!.itemId).toBe('row-1')
    expect(b!.itemId).not.toBe(c!.itemId)
    expect(b!.itemId).toBe(b!.itemId)
  })

  it('registers its jobs with the nearest <convey-system> and withdraws them', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const unregister = vi.spyOn(system.employmentRegistry, 'unregister')
    const el = document.createElement('convey-pleat')
    system.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyPleatJobs))
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
    el.remove()
    expect(unregister).toHaveBeenCalledWith(el)
  })
})
