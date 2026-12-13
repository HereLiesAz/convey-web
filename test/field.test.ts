import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/field.js'
import { conveyFieldAcceptsInput, conveyFieldLook, type ConveyFieldElement } from '../src/field.js'
import { ConveyStates, conveyFieldSubmit, conveyInPlaceReason, conveyStateDescription } from '../src/state.js'
import { ConveyEscortRegistry, ConveyGate, provideEscortRegistry } from '../src/escort.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

// convey's ConveyFieldTest, ported case for case. The look and the input rule live in field.ts; the
// submit rule, the reason and the state description are state.ts's and are pinned here again as convey pins them.

describe('conveyFieldLook (convey: ConveyFieldTest)', () => {
  it('rest with nothing typed keeps the label down and the bar empty', () => {
    const look = conveyFieldLook('rest', false, false)
    expect(look.labelFloated).toBe(false)
    expect(look.barFilled).toBe(false)
    expect(look.markShown).toBe(false)
    expect(look.pulsing).toBe(false)
  })

  it('focus or a value floats the label', () => {
    expect(conveyFieldLook('rest', true, false).labelFloated).toBe(true)
    expect(conveyFieldLook('rest', false, true).labelFloated).toBe(true)
  })

  it('only focus fills the bar at rest', () => {
    expect(conveyFieldLook('rest', true, false).barFilled).toBe(true)
    expect(conveyFieldLook('rest', false, true).barFilled).toBe(false)
  })

  it('yielding fills and pulses the bar without focus', () => {
    const look = conveyFieldLook('yielding', false, true)
    expect(look.barFilled).toBe(true)
    expect(look.pulsing).toBe(true)
    expect(look.labelFloated).toBe(true)
    expect(look.markShown).toBe(false)
  })

  it('settled shows the mark and keeps the label up even empty', () => {
    const look = conveyFieldLook('settled', false, false)
    expect(look.markShown).toBe(true)
    expect(look.labelFloated).toBe(true)
    expect(look.barFilled).toBe(true)
    expect(look.barDanger).toBe(false)
  })

  it('refused turns the bar to danger and shows no mark', () => {
    const look = conveyFieldLook('refused', false, false)
    expect(look.barDanger).toBe(true)
    expect(look.barFilled).toBe(true)
    expect(look.labelFloated).toBe(true)
    expect(look.markShown).toBe(false)
  })

  it('blocked does not fill the bar by itself', () => {
    const look = conveyFieldLook('blocked', false, false)
    expect(look.barFilled).toBe(false)
    expect(look.barDanger).toBe(false)
  })
})

describe('conveyFieldAcceptsInput, submit, reason and description (convey: ConveyFieldTest)', () => {
  it('blocked and yielding take no edits, everything else does', () => {
    for (const s of ConveyStates) {
      expect(conveyFieldAcceptsInput(s), s).toBe(s !== 'blocked' && s !== 'yielding')
    }
  })

  it('submit refuses when blocked, ignores when working and submits otherwise', () => {
    expect(conveyFieldSubmit('blocked')).toBe('refuse')
    expect(conveyFieldSubmit('yielding')).toBe('ignore')
    expect(conveyFieldSubmit('rest')).toBe('submit')
    expect(conveyFieldSubmit('refused')).toBe('submit')
    expect(conveyFieldSubmit('settled')).toBe('submit')
  })

  it('the in-place reason is only for blocked and refused, refused preferring its own', () => {
    const labels = { rest: 'Email', blocked: 'Locked while verified elsewhere.', yielding: 'Checking', settled: 'Done' }
    expect(conveyInPlaceReason('blocked', labels)).toBe('Locked while verified elsewhere.')
    expect(conveyInPlaceReason('refused', labels)).toBe('Locked while verified elsewhere.')
    expect(conveyInPlaceReason('rest', labels)).toBeNull()
    expect(conveyInPlaceReason('yielding', labels)).toBeNull()
    expect(conveyInPlaceReason('settled', labels)).toBeNull()
    expect(conveyInPlaceReason('refused', { blocked: 'Locked.', refused: 'Needs an @.' })).toBe('Needs an @.')
    expect(conveyInPlaceReason('blocked', {})).toBeNull()
    expect(conveyInPlaceReason('refused', { refused: '  ' })).toBeNull()
  })

  it('the state description is the label or a fallback, and null at rest', () => {
    const labels = { blocked: 'Locked while verified.', yielding: 'Checking the address', settled: 'Address accepted' }
    expect(conveyStateDescription('blocked', labels)).toBe('Locked while verified.')
    expect(conveyStateDescription('yielding', labels)).toBe('Checking the address')
    expect(conveyStateDescription('settled', labels)).toBe('Address accepted')
    expect(conveyStateDescription('refused', labels)).toBe('Locked while verified.')
    expect(conveyStateDescription('rest', labels)).toBeNull()
    expect(conveyStateDescription('focused', labels)).toBeNull()
    expect(conveyStateDescription('blocked', {})).toBe('locked')
    expect(conveyStateDescription('refused', {})).toBe('refused')
    expect(conveyStateDescription('yielding', {})).toBe('checking')
    expect(conveyStateDescription('settled', {})).toBe('accepted')
  })
})

const make = (attrs = ''): ConveyFieldElement => {
  document.body.innerHTML = `<convey-system><convey-field label="Email" ${attrs}></convey-field></convey-system>`
  return document.querySelector('convey-field') as ConveyFieldElement
}
const parts = (el: ConveyFieldElement) => ({
  input: el.shadowRoot!.querySelector('input') as HTMLInputElement,
  label: el.shadowRoot!.querySelector('label') as HTMLLabelElement,
  surface: el.shadowRoot!.querySelector('.surface') as HTMLElement,
  message: el.shadowRoot!.querySelector('convey-input-message') as HTMLElement,
  live: el.shadowRoot!.querySelector('[role="status"]:not(convey-input-message)') as HTMLElement,
})
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('<convey-field>', () => {
  it('is a real input named by its label, with the label travelling up on focus or a value', () => {
    const el = make()
    const { input, label, surface } = parts(el)
    expect(label.textContent).toBe('Email')
    expect(label.htmlFor).toBe(input.id)
    expect(surface.hasAttribute('data-floated')).toBe(false)
    input.dispatchEvent(new Event('focus'))
    expect(surface.hasAttribute('data-floated')).toBe(true)
    expect(surface.hasAttribute('data-bar')).toBe(true)
    input.dispatchEvent(new Event('blur'))
    expect(surface.hasAttribute('data-floated')).toBe(false)
    el.value = 'a@b.c'
    expect(surface.hasAttribute('data-floated')).toBe(true)
    expect(surface.hasAttribute('data-bar')).toBe(false)
    expect(el.value).toBe('a@b.c')
  })

  it('reads the label from labels.rest when it has no label attribute, and the value attribute as its default text', () => {
    document.body.innerHTML = `<convey-field value="x@y.z" labels='{"rest":"Work email"}'></convey-field>`
    const el = document.querySelector('convey-field') as ConveyFieldElement
    expect(el.labelText).toBe('Work email')
    expect(parts(el).label.textContent).toBe('Work email')
    expect(el.value).toBe('x@y.z')
    el.setAttribute('value', 'new@y.z')
    expect(el.value).toBe('new@y.z')
  })

  it('passes input attributes through to the real input', () => {
    const el = make('type="email" autocomplete="email" inputmode="email" maxlength="40"')
    const { input } = parts(el)
    expect(input.type).toBe('email')
    expect(input.getAttribute('autocomplete')).toBe('email')
    expect(input.getAttribute('inputmode')).toBe('email')
    expect(input.getAttribute('maxlength')).toBe('40')
    el.setAttribute('type', 'text')
    expect(input.type).toBe('text')
  })

  it('a blocked field is read-only, not disabled, stays in the tab order and says why in place', () => {
    const el = make(`state="blocked" labels='{"blocked":"Locked while verified."}'`)
    const { input, message } = parts(el)
    expect(input.readOnly).toBe(true)
    expect(input.disabled).toBe(false)
    expect(input.hasAttribute('aria-disabled')).toBe(false)
    expect(el.hasAttribute('disabled')).toBe(false)
    expect(input.tabIndex).toBe(0)
    expect(input.getAttribute('aria-description')).toBe('Locked while verified.')
    expect(message.getAttribute('text')).toBe('Locked while verified.')
    expect(message.getAttribute('aria-hidden')).toBe('true')
    el.state = 'rest'
    expect(input.readOnly).toBe(false)
    expect(message.hasAttribute('text')).toBe(false)
    expect(input.hasAttribute('aria-description')).toBe(false)
  })

  it('a yielding field takes no edits and is busy; a refused one takes edits and is invalid', () => {
    const el = make()
    const { input } = parts(el)
    el.state = 'yielding'
    expect(input.readOnly).toBe(true)
    expect(input.getAttribute('aria-busy')).toBe('true')
    expect(input.getAttribute('aria-description')).toBe('checking')
    el.state = 'refused'
    expect(input.readOnly).toBe(false)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.hasAttribute('aria-busy')).toBe(false)
    el.state = 'settled'
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    expect(input.getAttribute('aria-description')).toBe('accepted')
    expect(parts(el).surface.hasAttribute('data-mark')).toBe(true)
  })

  it('the bar goes danger and the mark shows from the state', () => {
    const el = make()
    const { surface } = parts(el)
    el.state = 'refused'
    expect(surface.hasAttribute('data-danger')).toBe(true)
    expect(surface.hasAttribute('data-bar')).toBe(true)
    el.state = 'settled'
    expect(surface.hasAttribute('data-danger')).toBe(false)
    expect(surface.hasAttribute('data-mark')).toBe(true)
  })

  it('speaks the reason once: the base live region says it and the message is hidden from the tree', () => {
    const el = make(`labels='{"blocked":"Locked."}'`)
    const { live, message } = parts(el)
    el.state = 'blocked'
    expect(live.textContent).toBe('Locked.')
    expect(message.getAttribute('aria-hidden')).toBe('true')
  })

  it('a press on a blocked field refuses, fires convey-refuse and escorts to its gate', async () => {
    const el = make(`state="blocked" labels='{"blocked":"Verify first."}'`)
    const registry = new ConveyEscortRegistry()
    const system = document.querySelector('convey-system') as ConveySystemElement
    provideEscortRegistry(system, registry)
    const travelled: string[] = []
    registry.register('verify', () => void travelled.push('verify'))
    el.gate = new ConveyGate('verify', () => false)
    const reasons: unknown[] = []
    el.addEventListener('convey-refuse', (e) => reasons.push((e as CustomEvent).detail.reason))
    parts(el).surface.click()
    expect(el.state).toBe('refused')
    expect(reasons).toEqual(['Verify first.'])
    await tick()
    expect(travelled).toEqual(['verify'])
    await new Promise((r) => setTimeout(r, 300))
    expect(el.state).toBe('blocked')
  })

  it('Enter submits when it can act, refuses when blocked and does nothing while yielding', () => {
    const el = make()
    const { input } = parts(el)
    const events: string[] = []
    el.addEventListener('convey-submit', (e) => events.push(`submit:${(e as CustomEvent).detail.value}`))
    el.addEventListener('convey-refuse', () => events.push('refuse'))
    el.value = 'a@b.c'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(events).toEqual(['submit:a@b.c'])
    el.state = 'yielding'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(events).toEqual(['submit:a@b.c'])
    el.state = 'blocked'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(events).toEqual(['submit:a@b.c', 'refuse'])
  })

  it('re-dispatches change and keeps native input events, and moves its state back when the page asks', () => {
    const el = make()
    const { input } = parts(el)
    const seen: string[] = []
    el.addEventListener('input', () => seen.push('input'))
    el.addEventListener('change', () => seen.push('change'))
    input.value = 'abc'
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(seen).toEqual(['input', 'change'])
    expect(parts(el).surface.hasAttribute('data-floated')).toBe(true)
  })

  it('registers at least four jobs with the surface and unregisters on removal', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registry = system.employmentRegistry as ConveyEmploymentRegistry
    const registered: string[][] = []
    const unregistered: unknown[] = []
    const register = registry.register.bind(registry)
    registry.register = (id, jobs, ambient) => {
      registered.push([...jobs].sort())
      register(id, jobs, ambient)
    }
    registry.unregister = (id) => void unregistered.push(id)
    const el = document.createElement('convey-field')
    system.append(el)
    expect(registered).toEqual([['confirm', 'invite', 'progress', 'report', 'warn']])
    expect(registry.underEmployedCount).toBe(0)
    el.remove()
    expect(unregistered).toEqual([el])
  })

  it('upgrades properties assigned before it was defined and survives attributes before connect', () => {
    const el = document.createElement('convey-field') as ConveyFieldElement
    el.setAttribute('label', 'Name')
    el.setAttribute('state', 'blocked')
    el.setAttribute('value', 'Ada')
    document.body.append(el)
    expect(parts(el).label.textContent).toBe('Name')
    expect(parts(el).input.value).toBe('Ada')
    expect(parts(el).input.readOnly).toBe(true)
  })
})
