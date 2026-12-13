import { afterEach, describe, expect, it } from 'vitest'
import '../src/ledger.js'
import { ConveyLedgerElement, ConveyLedgerJobs, ConveyLedgerState, conveyLedgerSummary } from '../src/ledger.js'
import { ConveyEmploymentRegistry, provideEmploymentRegistry } from '../src/employment.js'

// Kotlin's ledgerUpdatesEntriesInPlaceAndSummarizesCleanly, then the element.

afterEach(() => {
  document.body.innerHTML = ''
})

const entries = () => [
  { id: 'sub', label: 'Subtotal', value: '$400' },
  { id: 'tot', label: 'Total', value: '$400', emphasized: true },
]

describe('ConveyLedgerState', () => {
  it('updates a line in place, without reordering, and summarises cleanly', () => {
    const ledger = new ConveyLedgerState(entries())
    ledger.put({ id: 'tot', label: 'Total', value: '$450', emphasized: true })
    expect(ledger.entries).toHaveLength(2)
    expect(conveyLedgerSummary(ledger.entries)).toBe('Subtotal: $400, Total: $450')
  })

  it('appends a new line at the end and keeps the order of the rest', () => {
    const ledger = new ConveyLedgerState(entries())
    ledger.put({ id: 'ship', label: 'Arrives', value: 'Tue' })
    ledger.put({ id: 'sub', label: 'Subtotal', value: '$410' })
    expect(ledger.entries.map((e) => e.id)).toEqual(['sub', 'tot', 'ship'])
  })

  it('removes a line and says whether it was there', () => {
    const ledger = new ConveyLedgerState(entries())
    expect(ledger.remove('sub')).toBe(true)
    expect(ledger.remove('sub')).toBe(false)
    expect(ledger.entry('tot')?.value).toBe('$400')
    expect(ledger.entry('sub')).toBeUndefined()
  })

  it('summarises nothing as an empty string and tells listeners about each change', () => {
    expect(conveyLedgerSummary([])).toBe('')
    const ledger = new ConveyLedgerState()
    let calls = 0
    const off = ledger.onChange(() => calls++)
    ledger.put({ id: 'a', label: 'A', value: '1' })
    ledger.remove('a')
    ledger.remove('a')
    off()
    ledger.put({ id: 'b', label: 'B', value: '2' })
    expect(calls).toBe(2)
  })

  it("copies what it is given, so the caller's array cannot change it", () => {
    const given = entries()
    const ledger = new ConveyLedgerState(given)
    given.pop()
    expect(ledger.entries).toHaveLength(2)
  })
})

describe('<convey-ledger>', () => {
  function mount(): ConveyLedgerElement {
    document.body.innerHTML = '<convey-ledger></convey-ledger>'
    return document.querySelector('convey-ledger') as ConveyLedgerElement
  }
  const rows = (el: ConveyLedgerElement) => [...el.shadowRoot!.querySelectorAll('.row')]
  const summary = (el: ConveyLedgerElement) => el.shadowRoot!.querySelector('.summary')!

  it('draws nothing while it has no entries, as Kotlin composes nothing', () => {
    const el = mount()
    expect(el.hasAttribute('data-empty')).toBe(true)
    el.entries = entries()
    expect(el.hasAttribute('data-empty')).toBe(false)
    expect(rows(el)).toHaveLength(2)
  })

  it('shows each line, marks the emphasised one, and updates a value in place', () => {
    const el = mount()
    const state = new ConveyLedgerState(entries())
    el.state = state
    const [sub, tot] = rows(el) as HTMLElement[]
    expect(sub!.querySelector('.label')!.textContent).toBe('Subtotal')
    expect(sub!.hasAttribute('data-emphasized')).toBe(false)
    expect(tot!.hasAttribute('data-emphasized')).toBe(true)
    state.put({ id: 'tot', label: 'Total', value: '$450', emphasized: true })
    // The same row element, with its new value: nothing was rebuilt.
    expect(rows(el)[1]).toBe(tot)
    expect(tot!.querySelector('.value')!.textContent).toBe('$450')
  })

  it('removes a row and adds one at the end', () => {
    const el = mount()
    const state = new ConveyLedgerState(entries())
    el.state = state
    state.remove('sub')
    state.put({ id: 'ship', label: 'Arrives', value: 'Tue' })
    expect(rows(el).map((r) => r.querySelector('.label')!.textContent)).toEqual(['Total', 'Arrives'])
  })

  it('carries the summary in one polite live region and hides the visible lines from assistive technology', () => {
    const el = mount()
    const state = new ConveyLedgerState(entries())
    el.state = state
    expect(summary(el).getAttribute('role')).toBe('status')
    expect(summary(el).getAttribute('aria-live')).toBe('polite')
    expect(summary(el).textContent).toBe('Subtotal: $400, Total: $400')
    expect(el.shadowRoot!.querySelector('.ledger')!.getAttribute('aria-hidden')).toBe('true')
    state.put({ id: 'tot', label: 'Total', value: '$450', emphasized: true })
    expect(summary(el).textContent).toBe('Subtotal: $400, Total: $450')
  })

  it('refuses a state that is not a ConveyLedgerState', () => {
    const el = mount()
    expect(() => {
      el.state = {} as ConveyLedgerState
    }).toThrow(TypeError)
  })

  it('declares its five jobs, which satisfy an enforcing registry, and leaves it on disconnect', () => {
    expect([...ConveyLedgerJobs]).toEqual(['report', 'group', 'confirm', 'identify', 'receive'])
    document.body.innerHTML = '<div id="root"></div>'
    const root = document.getElementById('root')!
    const registry = new ConveyEmploymentRegistry({ enforce: true })
    provideEmploymentRegistry(root, registry)
    const el = document.createElement('convey-ledger')
    root.append(el)
    // Registered with five jobs: not under-employed. Removed, it is gone from the registry.
    expect(registry.underEmployedCount).toBe(0)
    el.remove()
    expect(registry.underEmployedCount).toBe(0)
  })
})
