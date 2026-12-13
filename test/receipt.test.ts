import { afterEach, describe, expect, it } from 'vitest'
import '../src/receipt.js'
import {
  ConveyReceiptElement,
  ConveyReceiptState,
  conveyReceiptDescription,
  conveyReceiptShowsUndo,
} from '../src/receipt.js'

// Kotlin's receiptTransitionsFromDraftingThroughSealedToSettledOrReversed, then the element.

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyReceiptState', () => {
  it('goes from drafting through sealed to reversed, and back with reset (Kotlin\'s test)', () => {
    const receipt = new ConveyReceiptState()
    expect(receipt.phase).toBe('drafting')
    receipt.seal('Dispatching wire...')
    expect(receipt.phase).toBe('sealed')
    expect(receipt.statusLine).toBe('Dispatching wire...')
    receipt.reverse('Wire cancelled')
    expect(receipt.phase).toBe('reversed')
    expect(receipt.statusLine).toBe('Wire cancelled')
    receipt.reset()
    expect(receipt.phase).toBe('drafting')
    expect(receipt.statusLine).toBe('')
  })

  it('settles, and reverses with "Reversed" by default', () => {
    const receipt = new ConveyReceiptState()
    receipt.seal('Sending')
    receipt.settle('Delivered')
    expect(receipt.phase).toBe('settled')
    expect(receipt.statusLine).toBe('Delivered')
    receipt.reverse()
    expect(receipt.statusLine).toBe('Reversed')
  })

  it('can start in any phase and tells listeners about each change', () => {
    expect(new ConveyReceiptState('settled').phase).toBe('settled')
    const receipt = new ConveyReceiptState()
    let calls = 0
    const off = receipt.onChange(() => calls++)
    receipt.seal('a')
    receipt.settle('b')
    off()
    receipt.reset()
    expect(calls).toBe(2)
  })
})

describe('the receipt\'s words', () => {
  it('describes as "title: status"', () => {
    expect(conveyReceiptDescription('Wire transfer', 'Dispatching wire...')).toBe('Wire transfer: Dispatching wire...')
  })

  it('shows Undo only while sealed and reversible', () => {
    expect(conveyReceiptShowsUndo('sealed', true)).toBe(true)
    expect(conveyReceiptShowsUndo('sealed', false)).toBe(false)
    expect(conveyReceiptShowsUndo('drafting', true)).toBe(false)
    expect(conveyReceiptShowsUndo('settled', true)).toBe(false)
    expect(conveyReceiptShowsUndo('reversed', true)).toBe(false)
  })
})

describe('<convey-receipt>', () => {
  function mount(attrs = 'label="Wire transfer" reversible'): { el: ConveyReceiptElement; state: ConveyReceiptState } {
    document.body.innerHTML = `<convey-receipt ${attrs}><form><input name="amount" /></form></convey-receipt>`
    const el = document.querySelector('convey-receipt') as ConveyReceiptElement
    const state = new ConveyReceiptState()
    el.state = state
    return { el, state }
  }
  const drafting = (el: ConveyReceiptElement) => el.shadowRoot!.querySelector('.drafting') as HTMLElement
  const card = (el: ConveyReceiptElement) => el.shadowRoot!.querySelector('.card') as HTMLElement
  const undo = (el: ConveyReceiptElement) => el.shadowRoot!.querySelector('.undo') as HTMLButtonElement
  const live = (el: ConveyReceiptElement) => el.shadowRoot!.querySelector('.live')!

  it('shows the drafting surface until it is sealed, then folds into the card in place', () => {
    const { el, state } = mount()
    expect(drafting(el).hidden).toBe(false)
    expect(card(el).hidden).toBe(true)
    state.seal('Dispatching wire...')
    expect(drafting(el).hidden).toBe(true)
    expect(card(el).hidden).toBe(false)
    expect(card(el).querySelector('.title')!.textContent).toBe('Wire transfer')
    expect(card(el).querySelector('.status')!.textContent).toBe('Dispatching wire...')
    expect(card(el).dataset.phase).toBe('sealed')
  })

  it('keeps what was typed in the drafting surface, hidden, and returns it on reset', () => {
    const { el, state } = mount()
    const input = el.querySelector('input')!
    input.value = '250'
    state.seal('Sent')
    expect(input.isConnected).toBe(true)
    state.reset()
    expect(drafting(el).hidden).toBe(false)
    expect(el.querySelector('input')).toBe(input)
    expect(input.value).toBe('250')
  })

  it('announces "title: status" in a polite live region, and its phase as the description', () => {
    const { el, state } = mount()
    expect(live(el).getAttribute('role')).toBe('status')
    expect(live(el).getAttribute('aria-live')).toBe('polite')
    expect(live(el).textContent).toBe('')
    state.seal('Dispatching wire...')
    expect(live(el).textContent).toBe('Wire transfer: Dispatching wire...')
    const phaseId = card(el).getAttribute('aria-describedby')!
    expect(el.shadowRoot!.getElementById(phaseId)!.textContent).toBe('sealed')
    state.settle('Wire delivered')
    expect(live(el).textContent).toBe('Wire transfer: Wire delivered')
    expect(el.shadowRoot!.getElementById(phaseId)!.textContent).toBe('settled')
    expect(card(el).getAttribute('role')).toBe('group')
    expect(card(el).getAttribute('aria-label')).toBe('Wire transfer')
  })

  it('offers Undo only while sealed and reversible; pressing it reverses and tells the caller', () => {
    const { el, state } = mount()
    const reversed: number[] = []
    el.addEventListener('convey-reverse', () => reversed.push(1))
    expect(undo(el).hidden).toBe(true)
    state.seal('Dispatching wire...')
    expect(undo(el).hidden).toBe(false)
    expect(undo(el).getAttribute('aria-label')).toBe('Undo Wire transfer')
    undo(el).click()
    expect(reversed).toHaveLength(1)
    expect(state.phase).toBe('reversed')
    expect(state.statusLine).toBe('Reversed')
    expect(undo(el).hidden).toBe(true)
    expect(card(el).dataset.phase).toBe('reversed')
  })

  it('has no Undo without the reversible attribute, and one that appears when it is added', () => {
    const { el, state } = mount('label="Order"')
    state.seal('Placed')
    expect(undo(el).hidden).toBe(true)
    el.setAttribute('reversible', '')
    expect(undo(el).hidden).toBe(false)
  })

  it('refuses a state that is not a ConveyReceiptState', () => {
    const { el } = mount()
    expect(() => {
      el.state = {} as ConveyReceiptState
    }).toThrow(TypeError)
  })
})
