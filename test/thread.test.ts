import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/thread.js'
import {
  ConveyThreadElement,
  ConveyThreadJobs,
  ConveyThreadState,
  conveyThreadScale,
  type ConveyThreadChangeDetail,
  type ConveyThreadLink,
} from '../src/thread.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const links: ConveyThreadLink[] = [
  { fromId: 'm1', toId: 'm2', relation: 'reply' },
  { fromId: 'm1', toId: 'm3', relation: 'blocks' },
]

describe('ConveyThreadState (ConveyMasterDetailTest.threadGathersRelatedClusterAndRecedesUnrelated)', () => {
  it('gathers the related cluster and recedes the unrelated, then releases', () => {
    const state = new ConveyThreadState(links)
    expect(state.postureOf('m1')).toBe('neutral')

    state.gather('m1')
    expect(state.postureOf('m1')).toBe('anchor')
    expect(state.postureOf('m2')).toBe('related')
    expect(state.postureOf('m3')).toBe('related')
    expect(state.postureOf('m9')).toBe('receded')

    state.release()
    expect(state.postureOf('m9')).toBe('neutral')
  })

  it('links relate in both directions', () => {
    const state = new ConveyThreadState(links)
    expect(state.relatedTo('m2')).toEqual(new Set(['m1']))
    expect(state.relatedTo('m1')).toEqual(new Set(['m2', 'm3']))
    state.gather('m2')
    expect(state.postureOf('m1')).toBe('related')
    expect(state.postureOf('m3')).toBe('receded')
  })

  it('the anchor is the anchor even when it links to itself', () => {
    const state = new ConveyThreadState([{ fromId: 'a', toId: 'a', relation: 'self' }])
    state.gather('a')
    expect(state.postureOf('a')).toBe('anchor')
  })

  it('updateLinks changes what is related', () => {
    const state = new ConveyThreadState()
    state.gather('m1')
    expect(state.postureOf('m2')).toBe('receded')
    state.updateLinks(links)
    expect(state.postureOf('m2')).toBe('related')
  })

  it('scales are Kotlin\'s', () => {
    expect(conveyThreadScale('anchor')).toBe(1.015)
    expect(conveyThreadScale('related')).toBe(1.005)
    expect(conveyThreadScale('neutral')).toBe(1)
    expect(conveyThreadScale('receded')).toBe(0.985)
  })

  it('tells listeners only about real changes', () => {
    const state = new ConveyThreadState(links)
    let n = 0
    state.subscribe(() => n++)
    state.release()
    state.gather('m1')
    state.gather('m1')
    expect(n).toBe(1)
  })
})

function mount(attrs = ''): ConveyThreadElement {
  document.body.innerHTML = `
    <convey-thread ${attrs}>
      <div data-id="m1" tabindex="0">one</div>
      <div data-id="m2" tabindex="0">two</div>
      <div data-id="m3" tabindex="0">three</div>
      <div data-id="m9" tabindex="0">nine</div>
    </convey-thread>`
  const el = document.querySelector('convey-thread') as ConveyThreadElement
  el.links = links
  return el
}
const row = (id: string) => document.querySelector(`[data-id="${id}"]`) as HTMLElement
const postures = () => ['m1', 'm2', 'm3', 'm9'].map((id) => row(id).getAttribute('thread-posture'))

describe('<convey-thread>', () => {
  it('every row is neutral until something gathers', () => {
    mount()
    expect(postures()).toEqual(['neutral', 'neutral', 'neutral', 'neutral'])
  })

  it('gather paints anchor, related and receded rows, and release puts them back', () => {
    const el = mount()
    const seen: Array<string | null> = []
    el.addEventListener('convey-thread-change', (e) => seen.push((e as CustomEvent<ConveyThreadChangeDetail>).detail.anchorId))
    el.gather('m1')
    expect(postures()).toEqual(['anchor', 'related', 'related', 'receded'])
    expect(row('m1').style.outline).toContain('2px solid')
    expect(row('m2').style.outline).toContain('1px solid')
    expect(row('m9').style.outline).toBe('')
    el.release()
    expect(postures()).toEqual(['neutral', 'neutral', 'neutral', 'neutral'])
    expect(row('m1').style.outline).toBe('')
    expect(seen).toEqual(['m1', null])
  })

  it('focus gathers a row, moving focus between rows moves the anchor, leaving releases', () => {
    const el = mount()
    row('m1').focus()
    expect(el.anchorId).toBe('m1')
    row('m2').focus()
    expect(el.anchorId).toBe('m2')
    expect(postures()).toEqual(['related', 'anchor', 'receded', 'receded'])
    row('m2').blur()
    expect(el.anchorId).toBeNull()
  })

  it('holding a press gathers it after hold-ms and letting go releases', () => {
    vi.useFakeTimers()
    const el = mount('hold-ms="300"')
    row('m1').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    vi.advanceTimersByTime(299)
    expect(el.anchorId).toBeNull()
    vi.advanceTimersByTime(1)
    expect(el.anchorId).toBe('m1')
    row('m1').dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    expect(el.anchorId).toBeNull()
  })

  it('a short press does not gather', () => {
    vi.useFakeTimers()
    const el = mount()
    row('m1').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    vi.advanceTimersByTime(200)
    row('m1').dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    vi.advanceTimersByTime(1000)
    expect(el.anchorId).toBeNull()
  })

  it('manual turns focus and hold off', () => {
    vi.useFakeTimers()
    const el = mount('manual')
    row('m1').focus()
    row('m1').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    vi.advanceTimersByTime(1000)
    expect(el.anchorId).toBeNull()
    el.gather('m1')
    expect(el.anchorId).toBe('m1')
  })

  it('picks up rows added later', () => {
    const el = mount()
    el.gather('m1')
    const added = document.createElement('div')
    added.dataset.id = 'm2b'
    el.append(added)
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(added.getAttribute('thread-posture')).toBe('receded')
        resolve()
      }, 0),
    )
  })

  it('registers its four jobs with the surface', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const el = document.createElement('convey-thread')
    system.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyThreadJobs))
  })
})
