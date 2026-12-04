import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/escort.js'
import '../src/offer.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/list-item.js'
import { ConveyGate, refusalReason } from '../src/escort.js'
import type { ConveyEscortRegistry, ConveyEscortedElement } from '../src/escort.js'
import type { ConveyOfferElement } from '../src/offer.js'
import type { ConveySwitchElement } from '../src/components/switch.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('refusalReason', () => {
  it('is the given reason, else "needs <identity>" as Kotlin ConveyEscorted says it', () => {
    expect(refusalReason('Add a recipient first', 'recipient')).toBe('Add a recipient first')
    expect(refusalReason(null, 'recipient')).toBe('needs recipient')
    expect(refusalReason('  ', 'recipient')).toBe('needs recipient')
  })
})

describe('a refused act says why', () => {
  it('<convey-escorted> announces its reason in a polite live region', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="email"><input /></convey-gate-location>
        <convey-escorted reason="Enter an email address first"><button>Submit</button></convey-escorted>
      </convey-system>`
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => false)
    el.querySelector('button')!.click()
    await settle()
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('Enter an email address first')
  })

  it('<convey-escorted> announces nothing when the gate is met', async () => {
    document.body.innerHTML = '<convey-system><convey-escorted><button>Submit</button></convey-escorted></convey-system>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => true)
    el.querySelector('button')!.click()
    await settle()
    expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('')
  })

  it('<convey-offer> announces "<purpose>: <reason>" on a refused press', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="recipient"><input /></convey-gate-location>
        <convey-offer purpose="Send"><span slot="invite">Send</span></convey-offer>
      </convey-system>`
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.gate = new ConveyGate('recipient', () => false)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    await settle()
    expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('Send: needs recipient')
  })
})

describe('<convey-switch gate>', () => {
  it('while the gate is unmet a toggle refuses and escorts: nothing changes, nothing fires, it stays alive', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="plan"><select><option>Free</option></select></convey-gate-location>
        <convey-switch auto aria-label="Sync" reason="Choose a plan first"></convey-switch>
      </convey-system>`
    const system = document.querySelector('convey-system') as HTMLElement & { escortRegistry: ConveyEscortRegistry }
    const sw = document.querySelector('convey-switch') as ConveySwitchElement
    sw.gate = new ConveyGate('plan', () => false)
    const escort = vi.spyOn(system.escortRegistry, 'escortTo')
    const changes: unknown[] = []
    sw.addEventListener('convey-change', (e) => changes.push((e as CustomEvent).detail))

    sw.click()
    await settle()

    expect(sw.checked).toBe(false)
    expect(changes).toEqual([])
    expect(escort).toHaveBeenCalledWith('plan')
    expect(sw.getAttribute('aria-disabled')).toBe('false')
    expect(sw.getAttribute('tabindex')).toBe('0')
    expect(document.querySelector('[data-convey-announcer]')!.textContent).toBe('Choose a plan first')
  })

  it('toggles once the gate is met', () => {
    document.body.innerHTML = '<convey-system><convey-switch auto aria-label="Sync"></convey-switch></convey-system>'
    const sw = document.querySelector('convey-switch') as ConveySwitchElement
    let ok = false
    sw.gate = new ConveyGate('plan', () => ok)
    ok = true
    sw.click()
    expect(sw.checked).toBe(true)
  })
})

describe('clickable surfaces leave nested controls their own clicks', () => {
  for (const tag of ['convey-card', 'convey-list-item']) {
    it(`<${tag} clickable> does not also activate for a click on a slotted button, but does for its own body`, () => {
      const slot = tag === 'convey-list-item' ? ' slot="trailing"' : ''
      const title = tag === 'convey-list-item' ? '<span slot="title" id="body">Row</span>' : '<span id="body">Card</span>'
      document.body.innerHTML = `<${tag} clickable>${title}<button${slot} id="action">Archive</button></${tag}>`
      const el = document.querySelector(tag)!
      let activations = 0
      el.addEventListener('convey-click', () => activations++)
      ;(document.querySelector('#action') as HTMLElement).click()
      expect(activations).toBe(0)
      ;(document.querySelector('#body') as HTMLElement).click()
      expect(activations).toBe(1)
    })
  }
})
