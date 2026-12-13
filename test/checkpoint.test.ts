import { afterEach, describe, expect, it } from 'vitest'
import '../src/checkpoint.js'
import {
  ConveyCheckpointElement,
  ConveyCheckpointState,
  conveyCheckpointBadge,
  conveyCheckpointStateDescription,
  conveyCheckpointTone,
  type ConveyCheckpointStage,
} from '../src/checkpoint.js'

// Kotlin's checkpointAllowsNonLinearAccessAndEscortsToFirstUnmet, then the element.

afterEach(() => {
  document.body.innerHTML = ''
})

const stages = (): ConveyCheckpointStage[] => [
  { id: 'addr', label: 'Address', satisfied: true, committedSummary: 'Portland, OR' },
  { id: 'pay', label: 'Payment', satisfied: false, missingReason: 'Card needed' },
  { id: 'ship', label: 'Shipping', satisfied: true, committedSummary: '2-Day' },
]

describe('ConveyCheckpointState', () => {
  it('allows non-linear access and escorts to the first unmet stage', () => {
    const state = new ConveyCheckpointState()
    expect(state.allSatisfied(stages())).toBe(false)
    expect(state.escortToFirstUnmet(stages())).toBe('pay')
    expect(state.openStageId).toBe('pay')

    const allReady = stages().map((s) => ({ ...s, satisfied: true }))
    expect(state.allSatisfied(allReady)).toBe(true)
    expect(state.escortToFirstUnmet(allReady)).toBeNull()
    // Nothing unmet: it stays where it was.
    expect(state.openStageId).toBe('pay')
  })

  it('opens any stage, toggles it shut, and a toggle of another switches', () => {
    const state = new ConveyCheckpointState('addr')
    expect(state.openStageId).toBe('addr')
    state.toggle('addr')
    expect(state.openStageId).toBeNull()
    state.open('ship')
    state.toggle('pay')
    expect(state.openStageId).toBe('pay')
  })

  it('announces only real changes', () => {
    const state = new ConveyCheckpointState()
    let calls = 0
    state.onChange(() => calls++)
    state.open('a')
    state.open('a')
    state.toggle('a')
    expect(calls).toBe(2)
  })

  it('treats no stages as all satisfied', () => {
    expect(new ConveyCheckpointState().allSatisfied([])).toBe(true)
  })
})

describe('the words and tone of a stage', () => {
  it("the badge is the committed fact, or what is missing, with Kotlin's fallbacks", () => {
    const [addr, pay] = stages() as [ConveyCheckpointStage, ConveyCheckpointStage]
    expect(conveyCheckpointBadge(addr)).toBe('Portland, OR')
    expect(conveyCheckpointBadge(pay)).toBe('Card needed')
    expect(conveyCheckpointBadge({ id: 'x', label: 'X', satisfied: true })).toBe('Ready')
    expect(conveyCheckpointBadge({ id: 'x', label: 'X', satisfied: false })).toBe('Needed')
  })

  it('the state description is "ready: <fact>", the reason, or "incomplete"', () => {
    const [addr, pay] = stages() as [ConveyCheckpointStage, ConveyCheckpointStage]
    expect(conveyCheckpointStateDescription(addr)).toBe('ready: Portland, OR')
    expect(conveyCheckpointStateDescription(pay)).toBe('Card needed')
    expect(conveyCheckpointStateDescription({ id: 'x', label: 'X', satisfied: false })).toBe('incomplete')
    // Kotlin's orEmpty: a satisfied stage with no summary reads "ready: ".
    expect(conveyCheckpointStateDescription({ id: 'x', label: 'X', satisfied: true })).toBe('ready: ')
  })

  it('open outranks satisfied outranks unmet', () => {
    const [addr, pay] = stages() as [ConveyCheckpointStage, ConveyCheckpointStage]
    expect(conveyCheckpointTone(addr, true)).toBe('open')
    expect(conveyCheckpointTone(pay, true)).toBe('open')
    expect(conveyCheckpointTone(addr, false)).toBe('satisfied')
    expect(conveyCheckpointTone(pay, false)).toBe('unmet')
  })
})

describe('<convey-checkpoint>', () => {
  function mount(): ConveyCheckpointElement[] {
    document.body.innerHTML = `
      <convey-checkpoint stage-id="addr" label="Address" satisfied summary="Portland, OR"><input name="street" /></convey-checkpoint>
      <convey-checkpoint stage-id="pay" label="Payment" missing-reason="Card needed"><input name="card" /></convey-checkpoint>`
    const els = [...document.querySelectorAll('convey-checkpoint')] as ConveyCheckpointElement[]
    const state = new ConveyCheckpointState()
    for (const el of els) el.state = state
    return els
  }
  const header = (el: ConveyCheckpointElement) => el.shadowRoot!.querySelector('.header') as HTMLButtonElement
  const body = (el: ConveyCheckpointElement) => el.shadowRoot!.querySelector('.body') as HTMLElement

  it('reads its stage from attributes and writes them from the property', () => {
    const [addr, pay] = mount() as [ConveyCheckpointElement, ConveyCheckpointElement]
    expect(addr.stage).toEqual({ id: 'addr', label: 'Address', satisfied: true, committedSummary: 'Portland, OR', missingReason: null })
    pay.stage = { id: 'pay', label: 'Payment', satisfied: true, committedSummary: 'Visa 4242' }
    expect(pay.hasAttribute('satisfied')).toBe(true)
    expect(pay.hasAttribute('missing-reason')).toBe(false)
    expect(header(pay).querySelector('.badge')!.textContent).toBe('Visa 4242')
  })

  it('shows the label and badge, a collapsed body, and describes the state', () => {
    const [addr, pay] = mount() as [ConveyCheckpointElement, ConveyCheckpointElement]
    expect(header(addr).querySelector('.label')!.textContent).toBe('Address')
    expect(header(addr).querySelector('.badge')!.textContent).toBe('Portland, OR')
    expect(header(pay).querySelector('.badge')!.textContent).toBe('Card needed')
    expect(header(addr).getAttribute('aria-expanded')).toBe('false')
    expect(body(addr).hidden).toBe(true)
    const describedBy = header(addr).getAttribute('aria-describedby')!
    expect(addr.shadowRoot!.getElementById(describedBy)!.textContent).toBe('ready: Portland, OR')
    expect(pay.shadowRoot!.getElementById(describedBy)!.textContent).toBe('Card needed')
  })

  it('opens in any order, one at a time per shared state, and never removes the content', () => {
    const [addr, pay] = mount() as [ConveyCheckpointElement, ConveyCheckpointElement]
    const typed = addr.querySelector('input')!
    header(pay).click()
    expect(pay.open).toBe(true)
    expect(header(pay).getAttribute('aria-expanded')).toBe('true')
    expect(body(pay).hidden).toBe(false)
    header(addr).click()
    expect(addr.open).toBe(true)
    expect(pay.open).toBe(false)
    expect(body(pay).hidden).toBe(true)
    // Revisiting an earlier stage discards nothing: the field is the same node and still in the page.
    typed.value = 'Main St'
    header(pay).click()
    expect(addr.querySelector('input')).toBe(typed)
    expect(typed.value).toBe('Main St')
    expect(typed.isConnected).toBe(true)
  })

  it('a click inside the open stage does not close it (only the header toggles)', () => {
    const [addr] = mount() as [ConveyCheckpointElement]
    header(addr).click()
    addr.querySelector('input')!.click()
    expect(addr.open).toBe(true)
  })

  it('follows escortToFirstUnmet on the shared state and says so with an event', () => {
    const els = mount()
    const state = els[0]!.state
    const events: Array<{ id: string; open: boolean }> = []
    document.addEventListener('convey-checkpoint-toggle', (e) => events.push((e as CustomEvent).detail))
    expect(state.escortToFirstUnmet(els.map((e) => e.stage))).toBe('pay')
    expect(els[1]!.open).toBe(true)
    state.toggle('pay')
    expect(events).toEqual([
      { id: 'pay', open: true },
      { id: 'pay', open: false },
    ])
  })

  it('keeps a private state when it is given none, and toggles itself', () => {
    document.body.innerHTML = '<convey-checkpoint stage-id="solo" label="Solo"><p>x</p></convey-checkpoint>'
    const el = document.querySelector('convey-checkpoint') as ConveyCheckpointElement
    header(el).click()
    expect(el.open).toBe(true)
    header(el).click()
    expect(el.open).toBe(false)
  })

  it('reads again whether it is the open stage when its stage-id changes', () => {
    const [addr] = mount() as [ConveyCheckpointElement]
    addr.state.open('addr')
    expect(addr.open).toBe(true)
    addr.setAttribute('stage-id', 'home')
    expect(addr.open).toBe(false)
  })
})
