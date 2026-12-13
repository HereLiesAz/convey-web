import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/sieve.js'
import { ConveySieveState, conveySieveYield, ConveySieveJobs, type ConveyFacetSpec, type ConveySieveElement } from '../src/sieve.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

interface Issue {
  id: string
  open: boolean
  urgent: boolean
}
const items: Issue[] = [
  { id: '1', open: true, urgent: true },
  { id: '2', open: true, urgent: false },
  { id: '3', open: false, urgent: false },
]
const facets: ConveyFacetSpec<Issue, string>[] = [
  { key: 'open', label: 'Open', predicate: (i) => i.open },
  { key: 'closed', label: 'Closed', predicate: (i) => !i.open },
  { key: 'urgent', label: 'Urgent', predicate: (i) => i.urgent },
]

describe('ConveySieveState (convey ConveySieveTest.sieveEscortsContradictionThenPivotsAtomicallyWithGhostReversal)', () => {
  it('escorts a contradiction, then pivots atomically with a Ghost that reverses it', () => {
    const state = new ConveySieveState(items, facets)
    expect(state.filteredItems).toHaveLength(3)

    expect(state.toggleOrEscort('open').kind).toBe('activated')
    expect(state.filteredItems).toHaveLength(2)

    const first = state.toggleOrEscort('closed')
    expect(first.kind).toBe('escorted-conflict')
    if (first.kind === 'escorted-conflict') expect([...first.conflicts]).toEqual(['open'])
    expect([...state.activeKeys]).toEqual(['open'])

    const second = state.toggleOrEscort('closed')
    expect(second.kind).toBe('pivoted')
    expect([...state.activeKeys]).toEqual(['closed'])
    expect([...state.ghostDroppedKeys]).toEqual(['open'])
    expect(state.filteredItems).toHaveLength(1)

    state.restoreGhost('open')
    expect([...state.activeKeys]).toEqual(['open'])
    expect(state.ghostDroppedKeys.size).toBe(0)
  })

  it('evaluates every facet against the active selection: counts, yield and conflicts', () => {
    const state = new ConveySieveState(items, facets)
    state.toggleOrEscort('open')
    const evals = state.evaluations
    expect(evals.get('open')).toMatchObject({ active: true, matchingCount: 2 })
    expect(evals.get('urgent')).toMatchObject({ active: false, matchingCount: 1 })
    expect(evals.get('urgent')!.yieldFraction).toBeCloseTo(1 / 3, 6)
    expect(evals.get('closed')).toMatchObject({ matchingCount: 0, yieldFraction: 0 })
    expect([...evals.get('closed')!.conflictingActiveKeys]).toEqual(['open'])
    expect(evals.get('urgent')!.conflictingActiveKeys.size).toBe(0)
  })

  it('names every active key when the contradiction is joint', () => {
    const all = [
      { a: true, b: true, c: false },
      { a: true, b: false, c: true },
      { a: false, b: true, c: true },
    ]
    const specs: ConveyFacetSpec<(typeof all)[number], string>[] = [
      { key: 'a', label: 'A', predicate: (i) => i.a },
      { key: 'b', label: 'B', predicate: (i) => i.b },
      { key: 'c', label: 'C', predicate: (i) => i.c },
    ]
    const state = new ConveySieveState(all, specs)
    state.toggleOrEscort('a')
    state.toggleOrEscort('b')
    // a and b leave one item (a&b); c overlaps each alone, but not the pair: a joint contradiction.
    const c = state.evaluations.get('c')!
    expect(c.matchingCount).toBe(0)
    expect([...c.conflictingActiveKeys].sort()).toEqual(['a', 'b'])
  })

  it('a second press on a different key resets the pending pivot', () => {
    const state = new ConveySieveState(items, facets)
    state.toggleOrEscort('open')
    state.toggleOrEscort('closed')
    expect(state.pendingPivotKey).toBe('closed')
    state.toggleOrEscort('urgent')
    expect(state.pendingPivotKey).toBeUndefined()
    expect(state.escortedConflicts.size).toBe(0)
    expect(state.toggleOrEscort('closed').kind).toBe('escorted-conflict')
  })

  it('deactivates an active facet and ignores an unknown key', () => {
    const state = new ConveySieveState(items, facets)
    state.toggleOrEscort('open')
    expect(state.toggleOrEscort('open').kind).toBe('deactivated')
    expect(state.activeKeys.size).toBe(0)
    expect(state.toggleOrEscort('nope').kind).toBe('deactivated')
  })

  it('a Ghost expires and re-activating its key clears it', () => {
    const state = new ConveySieveState(items, facets)
    state.toggleOrEscort('open')
    state.toggleOrEscort('closed')
    state.toggleOrEscort('closed')
    state.expireGhost('open')
    expect(state.ghostDroppedKeys.size).toBe(0)
    state.restoreGhost('open')
    expect([...state.activeKeys]).toEqual(['closed'])
  })

  it('notifies on change', () => {
    const state = new ConveySieveState(items, facets)
    const n = vi.fn()
    state.onChange(n)
    state.toggleOrEscort('open')
    expect(n).toHaveBeenCalledTimes(1)
  })
})

describe('conveySieveYield', () => {
  it('is the matching share of the total, 0 for none or an empty total', () => {
    expect(conveySieveYield(1, 4)).toBe(0.25)
    expect(conveySieveYield(4, 4)).toBe(1)
    expect(conveySieveYield(0, 4)).toBe(0)
    expect(conveySieveYield(3, 0)).toBe(0)
    expect(conveySieveYield(-1, 4)).toBe(0)
    expect(conveySieveYield(1, 3)).toBe(Math.fround(1 / 3))
  })
})

function mount(): ConveySieveElement<Issue, string> {
  document.body.innerHTML = '<convey-system><convey-sieve label="Issues"></convey-sieve></convey-system>'
  const el = document.querySelector('convey-sieve') as ConveySieveElement<Issue, string>
  el.items = items
  el.facets = facets
  return el
}
const chips = (el: Element) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]

describe('<convey-sieve>', () => {
  it('draws a checkbox chip per facet with convey\'s names and states', () => {
    const el = mount()
    const [open, closed, urgent] = chips(el)
    expect(chips(el)).toHaveLength(3)
    expect(open!.getAttribute('role')).toBe('checkbox')
    expect(open!.getAttribute('aria-label')).toBe('Open, 2 matching')
    expect(open!.getAttribute('aria-checked')).toBe('false')
    expect(open!.getAttribute('aria-description')).toBe('not selected')
    expect(closed!.getAttribute('aria-label')).toBe('Closed, 1 matching')
    expect(urgent!.querySelector<HTMLElement>('.fill')!.style.width).toMatch(/^33\.3/)
    expect(el.shadowRoot!.querySelector('.bar')!.getAttribute('aria-label')).toBe('Issues')
  })

  it('a press selects, narrows the others, and says so', () => {
    const el = mount()
    const changes: unknown[] = []
    el.addEventListener('convey-sieve-change', (e) => changes.push((e as CustomEvent).detail))
    chips(el)[0]!.click()
    expect(chips(el)[0]!.getAttribute('aria-checked')).toBe('true')
    expect(chips(el)[0]!.getAttribute('aria-description')).toBe('selected')
    expect(chips(el)[1]!.getAttribute('aria-description')).toBe('conflicts with active filter, press twice to switch')
    expect(changes).toEqual([{ activeKeys: ['open'], filteredCount: 2 }])
    expect(el.filteredItems).toHaveLength(2)
  })

  it('the first press on a dead end escorts to the conflict, the second pivots, the Ghost restores', () => {
    const el = mount()
    chips(el)[0]!.click()
    chips(el)[1]!.click()
    expect(chips(el)[0]!.hasAttribute('data-conflict')).toBe(true)
    expect(chips(el)[1]!.getAttribute('aria-checked')).toBe('false')
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Closed conflicts with Open. Press again to switch.')

    chips(el)[1]!.click()
    expect(chips(el)[1]!.getAttribute('aria-checked')).toBe('true')
    const ghost = chips(el)[0]!
    expect(ghost.hasAttribute('data-ghost')).toBe(true)
    expect(ghost.textContent).toBe('Undo Open')
    expect(ghost.getAttribute('aria-label')).toBe('Restore Open filter')
    expect(ghost.getAttribute('aria-description')).toBe('dropped, press to undo')
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Closed selected. Open dropped, press to undo.')

    ghost.click()
    expect(chips(el)[0]!.getAttribute('aria-checked')).toBe('true')
    expect(chips(el)[0]!.hasAttribute('data-ghost')).toBe(false)
    expect(chips(el)[1]!.getAttribute('aria-checked')).toBe('false')
  })

  it('a Ghost lapses after the window', () => {
    vi.useFakeTimers()
    const el = mount()
    el.setAttribute('ghost-window-ms', '5000')
    chips(el)[0]!.click()
    chips(el)[1]!.click()
    chips(el)[1]!.click()
    expect(chips(el)[0]!.hasAttribute('data-ghost')).toBe(true)
    vi.advanceTimersByTime(4999)
    expect(chips(el)[0]!.hasAttribute('data-ghost')).toBe(true)
    vi.advanceTimersByTime(2)
    expect(chips(el)[0]!.hasAttribute('data-ghost')).toBe(false)
    expect(el.state.ghostDroppedKeys.size).toBe(0)
  })

  it('keeps the chip nodes when the selection changes (focus survives)', () => {
    const el = mount()
    const before = chips(el)
    before[0]!.click()
    expect(chips(el)).toEqual(before)
  })

  it('registers its six jobs with the system employment registry, and releases them', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as unknown as { employmentRegistry: ConveyEmploymentRegistry }
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const unregister = vi.spyOn(system.employmentRegistry, 'unregister')
    const el = document.createElement('convey-sieve')
    document.querySelector('convey-system')!.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveySieveJobs))
    expect(ConveySieveJobs).toHaveLength(6)
    el.remove()
    expect(unregister).toHaveBeenCalledWith(el)
  })
})
