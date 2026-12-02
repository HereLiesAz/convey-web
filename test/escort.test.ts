import { describe, expect, it, vi } from 'vitest'
import '../src/escort.js'
import '../src/system.js'
import { ConveyEscortRegistry, ConveyGate } from '../src/escort.js'
import type { ConveyEscortedElement, ConveyGateLocationElement } from '../src/escort.js'

describe('ConveyEscortRegistry', () => {
  it('calls the registered travel function for an identity', async () => {
    const registry = new ConveyEscortRegistry()
    const travel = vi.fn()
    registry.register('email', travel)
    await registry.escortTo('email')
    expect(travel).toHaveBeenCalledOnce()
  })

  it('is a no-op for an unregistered identity', async () => {
    const registry = new ConveyEscortRegistry()
    await expect(registry.escortTo('nope')).resolves.toBeUndefined()
  })

  it('unregister removes the travel function', async () => {
    const registry = new ConveyEscortRegistry()
    const travel = vi.fn()
    registry.register('email', travel)
    registry.unregister('email')
    await registry.escortTo('email')
    expect(travel).not.toHaveBeenCalled()
  })
})

describe('convey-gate-location', () => {
  it('registers into the nearest escort registry on connect', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & {
      escortRegistry: ConveyEscortRegistry
    }
    const registerSpy = vi.spyOn(system.escortRegistry, 'register')
    const location = document.createElement('convey-gate-location') as ConveyGateLocationElement
    location.setAttribute('identity', 'email')
    system.appendChild(location)
    expect(registerSpy).toHaveBeenCalledWith('email', expect.any(Function))
  })

  it('unregisters on disconnect', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & {
      escortRegistry: ConveyEscortRegistry
    }
    const location = document.createElement('convey-gate-location') as ConveyGateLocationElement
    location.setAttribute('identity', 'email')
    system.appendChild(location)
    const unregisterSpy = vi.spyOn(system.escortRegistry, 'unregister')
    location.remove()
    expect(unregisterSpy).toHaveBeenCalledWith('email', expect.any(Function))
  })
})

describe('convey-escorted', () => {
  it('dispatches convey-click directly when the gate is satisfied', () => {
    document.body.innerHTML = '<convey-escorted><button>Submit</button></convey-escorted>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => true)

    let fired = false
    el.addEventListener('convey-click', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(true)
  })

  it('dispatches convey-click directly when there is no gate at all', () => {
    document.body.innerHTML = '<convey-escorted><button>Submit</button></convey-escorted>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement

    let fired = false
    el.addEventListener('convey-click', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(true)
  })

  it('does not dispatch convey-click when the gate is unsatisfied, and escorts instead', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="email"><input /></convey-gate-location>
        <convey-escorted><button>Submit</button></convey-escorted>
      </convey-system>
    `
    const system = document.querySelector('convey-system') as HTMLElement & {
      escortRegistry: ConveyEscortRegistry
    }
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => false)

    const escortSpy = vi.spyOn(system.escortRegistry, 'escortTo')
    let fired = false
    el.addEventListener('convey-click', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()

    // The shake-then-escort sequence is async (awaits the shake animation's .finished).
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(fired).toBe(false)
    expect(escortSpy).toHaveBeenCalledWith('email')
  })
})

describe('ConveyEscortRegistry ownership', () => {
  it('unregister(identity, travel) leaves a newer registration at the same identity alone', async () => {
    const registry = new ConveyEscortRegistry()
    const oldTravel = vi.fn()
    const newTravel = vi.fn()
    registry.register('email', oldTravel)
    registry.register('email', newTravel) // the replacement connects first
    registry.unregister('email', oldTravel) // then the old one disconnects
    await registry.escortTo('email')
    expect(newTravel).toHaveBeenCalledOnce()
    expect(oldTravel).not.toHaveBeenCalled()
  })

  it('unregister(identity, travel) removes it when that travel is still the owner', async () => {
    const registry = new ConveyEscortRegistry()
    const travel = vi.fn()
    registry.register('email', travel)
    registry.unregister('email', travel)
    await registry.escortTo('email')
    expect(travel).not.toHaveBeenCalled()
  })

  it('a replaced <convey-gate-location> disconnecting does not drop its replacement', async () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { escortRegistry: ConveyEscortRegistry }
    const first = document.createElement('convey-gate-location') as ConveyGateLocationElement
    first.setAttribute('identity', 'email')
    first.innerHTML = '<input id="one" />'
    const second = document.createElement('convey-gate-location') as ConveyGateLocationElement
    second.setAttribute('identity', 'email')
    second.innerHTML = '<input id="two" />'
    system.appendChild(first)
    system.appendChild(second)
    first.remove()
    await system.escortRegistry.escortTo('email')
    expect(document.activeElement?.id).toBe('two')
  })

  it('changing the identity attribute moves the registration', async () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { escortRegistry: ConveyEscortRegistry }
    const loc = document.createElement('convey-gate-location') as ConveyGateLocationElement
    loc.setAttribute('identity', 'a')
    loc.innerHTML = '<input id="field" />'
    system.appendChild(loc)
    loc.setAttribute('identity', 'b')
    await system.escortRegistry.escortTo('a')
    expect(document.activeElement?.id).not.toBe('field')
    await system.escortRegistry.escortTo('b')
    expect(document.activeElement?.id).toBe('field')
  })
})

describe('convey-escorted blocks the act, not just the wrapper', () => {
  function mount(satisfied: boolean) {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="email"><input id="email" /></convey-gate-location>
        <form id="form"><convey-escorted><button id="go" type="submit">Submit</button></convey-escorted></form>
      </convey-system>`
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => satisfied)
    return {
      el,
      button: document.getElementById('go') as HTMLButtonElement,
      form: document.getElementById('form') as HTMLFormElement,
    }
  }

  it('a click on the slotted button never reaches the button\'s own handler while blocked', () => {
    const { button } = mount(false)
    const handler = vi.fn()
    button.addEventListener('click', handler)
    button.click()
    expect(handler).not.toHaveBeenCalled()
  })

  it('a blocked click does not submit the enclosing form', () => {
    const { button, form } = mount(false)
    const submit = vi.fn((e: Event) => e.preventDefault())
    form.addEventListener('submit', submit)
    button.click()
    expect(submit).not.toHaveBeenCalled()
  })

  it('a satisfied gate lets the click through to the button and the form', () => {
    const { button, form, el } = mount(true)
    const handler = vi.fn()
    const submit = vi.fn((e: Event) => e.preventDefault())
    const convey = vi.fn()
    button.addEventListener('click', handler)
    form.addEventListener('submit', submit)
    el.addEventListener('convey-click', convey)
    button.click()
    expect(handler).toHaveBeenCalledOnce()
    expect(submit).toHaveBeenCalledOnce()
    expect(convey).toHaveBeenCalledOnce()
  })

  it('a blocked click escorts focus to the gate\'s location', async () => {
    const { button } = mount(false)
    button.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(document.activeElement?.id).toBe('email')
  })

  it('the gate is re-read on each click, so satisfying it unblocks the act', () => {
    document.body.innerHTML = '<convey-escorted><button id="go">Go</button></convey-escorted>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    let ok = false
    el.gate = new ConveyGate('x', () => ok)
    const handler = vi.fn()
    const button = document.getElementById('go') as HTMLButtonElement
    button.addEventListener('click', handler)
    button.click()
    expect(handler).not.toHaveBeenCalled()
    ok = true
    button.click()
    expect(handler).toHaveBeenCalledOnce()
  })
})
