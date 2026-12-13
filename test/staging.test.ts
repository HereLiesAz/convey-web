import { afterEach, describe, expect, it } from 'vitest'
import '../src/staging.js'
import {
  ConveyStagingElement,
  ConveyStagingState,
  conveyStagingAnnouncement,
  conveyStagingHeldLabel,
  conveyStagingPartition,
  type ConveyStagingItem,
  type ConveyStagingResolveDetail,
} from '../src/staging.js'

// Kotlin's stagingPartitionsReadyFromHeldItems, then the element.

afterEach(() => {
  document.body.innerHTML = ''
})

const items = (): ConveyStagingItem<string>[] => [
  { id: 'a', label: 'API Service', value: 'a', ready: true },
  { id: 'b', label: 'Worker', value: 'b', ready: false, blockedReason: 'Missing secret' },
]

describe('conveyStagingPartition and ConveyStagingState', () => {
  it('partitions ready from held, each in the order given', () => {
    const more = [...items(), { id: 'c', label: 'Cron', value: 'c', ready: true }, { id: 'd', label: 'DB', value: 'd', ready: false }]
    const [ready, held] = conveyStagingPartition(more)
    expect(ready.map((i) => i.id)).toEqual(['a', 'c'])
    expect(held.map((i) => i.id)).toEqual(['b', 'd'])
  })

  it('splits an empty list into two empty ones', () => {
    expect(conveyStagingPartition([])).toEqual([[], []])
  })

  it('the state partitions ready from held and can proceed while any is ready', () => {
    const staging = new ConveyStagingState(items())
    expect(staging.canCommitReady).toBe(true)
    expect(staging.readyItems.map((i) => i.id)).toEqual(['a'])
    expect(staging.heldItems.map((i) => i.id)).toEqual(['b'])
    staging.updateItems([{ id: 'b', label: 'Worker', value: 'b', ready: false }])
    expect(staging.canCommitReady).toBe(false)
  })

  it('tells listeners when items are replaced', () => {
    const staging = new ConveyStagingState(items())
    let calls = 0
    const off = staging.onChange(() => calls++)
    staging.updateItems([])
    off()
    staging.updateItems(items())
    expect(calls).toBe(1)
  })

  it('words the live region and a held row as Kotlin does', () => {
    expect(conveyStagingAnnouncement(2, 1)).toBe('2 ready, 1 held back')
    expect(conveyStagingAnnouncement(0, 0)).toBe('0 ready, 0 held back')
    expect(conveyStagingHeldLabel(items()[1]!)).toBe('Worker held: Missing secret. Press to resolve')
    expect(conveyStagingHeldLabel({ id: 'x', label: 'X', value: 1, ready: false })).toBe('X held: blocked. Press to resolve')
  })
})

describe('<convey-staging>', () => {
  function mount(list = items()): ConveyStagingElement {
    document.body.innerHTML = '<convey-staging></convey-staging>'
    const el = document.querySelector('convey-staging') as ConveyStagingElement
    el.items = list
    return el
  }
  const lane = (el: ConveyStagingElement, name: 'ready' | 'held') => el.shadowRoot!.querySelector(`.${name}`) as HTMLElement
  const status = (el: ConveyStagingElement) => el.shadowRoot!.querySelector('.status')!

  it('lists ready items in one lane and held ones, with their reasons, in another', () => {
    const el = mount()
    expect(lane(el, 'ready').hidden).toBe(false)
    expect(lane(el, 'ready').querySelector('.title')!.textContent).toBe('Ready to commit (1)')
    expect([...lane(el, 'ready').querySelectorAll('li')].map((li) => li.textContent)).toEqual(['API Service'])
    expect(lane(el, 'held').querySelector('.title')!.textContent).toBe('Held back (1)')
    const row = lane(el, 'held').querySelector('button') as HTMLButtonElement
    expect(row.querySelector('.name')!.textContent).toBe('Worker')
    expect(row.querySelector('.reason')!.textContent).toBe('Missing secret')
    expect(row.getAttribute('aria-label')).toBe('Worker held: Missing secret. Press to resolve')
  })

  it('shows "Blocked" for a held item with no reason, and hides a lane with nothing in it', () => {
    const el = mount([{ id: 'b', label: 'Worker', value: 1, ready: false }])
    expect(lane(el, 'ready').hidden).toBe(true)
    expect(lane(el, 'held').querySelector('.reason')!.textContent).toBe('Blocked')
  })

  it('announces the split politely and updates it', () => {
    const el = mount()
    expect(status(el).getAttribute('role')).toBe('status')
    expect(status(el).getAttribute('aria-live')).toBe('polite')
    expect(status(el).textContent).toBe('1 ready, 1 held back')
    el.items = [...items(), { id: 'c', label: 'Cron', value: 'c', ready: true }]
    expect(status(el).textContent).toBe('2 ready, 1 held back')
  })

  it('detaches a blocked item into the held lane and back, keeping the row element', () => {
    const el = mount()
    const state = el.state
    const held = lane(el, 'held').querySelector('li')!
    state.updateItems([
      { id: 'a', label: 'API Service', value: 'a', ready: true },
      { id: 'b', label: 'Worker', value: 'b', ready: false, blockedReason: 'Still missing' },
    ])
    expect(lane(el, 'held').querySelector('li')).toBe(held)
    expect(held.querySelector('.reason')!.textContent).toBe('Still missing')
    state.updateItems(items().map((i) => ({ ...i, ready: true })))
    expect(lane(el, 'held').hidden).toBe(true)
    expect(lane(el, 'ready').querySelectorAll('li')).toHaveLength(2)
  })

  it('pressing a held row fires convey-staging-resolve with the item', () => {
    const el = mount()
    const seen: ConveyStagingResolveDetail[] = []
    el.addEventListener('convey-staging-resolve', (e) => seen.push((e as CustomEvent<ConveyStagingResolveDetail>).detail))
    ;(lane(el, 'held').querySelector('button') as HTMLButtonElement).click()
    expect(seen).toHaveLength(1)
    expect(seen[0]!.item.id).toBe('b')
    expect(seen[0]!.item.value).toBe('b')
  })

  it('a press after the item was updated resolves the current item', () => {
    const el = mount()
    const seen: string[] = []
    el.addEventListener('convey-staging-resolve', (e) => seen.push((e as CustomEvent<ConveyStagingResolveDetail>).detail.item.blockedReason ?? ''))
    el.items = [{ id: 'b', label: 'Worker', value: 'b', ready: false, blockedReason: 'Newer reason' }]
    ;(lane(el, 'held').querySelector('button') as HTMLButtonElement).click()
    expect(seen).toEqual(['Newer reason'])
  })

  it('refuses a state that is not a ConveyStagingState', () => {
    const el = mount()
    expect(() => {
      el.state = {} as ConveyStagingState
    }).toThrow(TypeError)
  })
})
