import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/stepper.js'
import {
  stepperDescription,
  stepperMessage,
  stepperRangeSteps,
  stepperResolve,
  stepperRollDirection,
  type ConveyStepOutcome,
  type ConveyStepperElement,
} from '../src/stepper.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'
import type { ConveyState } from '../src/state.js'

afterEach(() => {
  document.body.innerHTML = ''
})

// convey's ConveyStepperLogicTest, ported case for case (Kotlin's Int range becomes { min, max }).

const range = { min: 0, max: 5 }
const resolve = (value: number, direction: number, state: ConveyState = 'rest', step = 1, r = range): ConveyStepOutcome =>
  stepperResolve(state, value, direction, step, r)
const land = (value: number): ConveyStepOutcome => ({ kind: 'land', value })
const refuse = (reason: 'at-minimum' | 'at-maximum' | 'blocked'): ConveyStepOutcome => ({ kind: 'refuse', reason })

describe('stepperResolve (convey: ConveyStepperLogicTest)', () => {
  it('a step inside the range lands', () => {
    expect(resolve(2, 1)).toEqual(land(3))
    expect(resolve(2, -1)).toEqual(land(1))
  })

  it('a press at the top is refused as at-maximum, at the bottom as at-minimum', () => {
    expect(resolve(5, 1)).toEqual(refuse('at-maximum'))
    expect(resolve(0, -1)).toEqual(refuse('at-minimum'))
  })

  it('the opposite direction at a limit still lands', () => {
    expect(resolve(5, -1)).toEqual(land(4))
    expect(resolve(0, 1)).toEqual(land(1))
  })

  it('a step that would overshoot lands on the limit', () => {
    expect(resolve(4, 1, 'rest', 3)).toEqual(land(5))
    expect(resolve(1, -1, 'rest', 3)).toEqual(land(0))
  })

  it('a value outside the range is pulled back to the nearest limit', () => {
    expect(resolve(9, -1, 'rest', 1)).toEqual(land(5))
    expect(resolve(9, 1)).toEqual(refuse('at-maximum'))
    expect(resolve(-4, 1, 'rest', 1)).toEqual(land(0))
    expect(resolve(-4, -1)).toEqual(refuse('at-minimum'))
  })

  it('a singleton range refuses both ways', () => {
    expect(resolve(3, 1, 'rest', 1, { min: 3, max: 3 })).toEqual(refuse('at-maximum'))
    expect(resolve(3, -1, 'rest', 1, { min: 3, max: 3 })).toEqual(refuse('at-minimum'))
  })

  it('huge steps and values do not wrap (the 32-bit extremes convey guards with Long)', () => {
    const wide = { min: -2147483648, max: 2147483647 }
    expect(resolve(2147483646, 1, 'rest', 2147483647, wide)).toEqual(land(2147483647))
    expect(resolve(-2147483647, -1, 'rest', 2147483647, wide)).toEqual(land(-2147483648))
    expect(resolve(2147483647, 1, 'rest', 1, wide)).toEqual(refuse('at-maximum'))
  })

  it('a blocked stepper refuses every press even inside the range', () => {
    expect(resolve(2, 1, 'blocked')).toEqual(refuse('blocked'))
    expect(resolve(2, -1, 'blocked')).toEqual(refuse('blocked'))
  })

  it('a yielding stepper ignores presses because a write is in flight', () => {
    expect(resolve(2, 1, 'yielding')).toEqual({ kind: 'ignore' })
    expect(resolve(5, 1, 'yielding')).toEqual({ kind: 'ignore' })
    expect(resolve(2, 1, 'residue')).toEqual({ kind: 'ignore' })
  })

  it('settled and refused still accept the next press', () => {
    expect(resolve(2, 1, 'settled')).toEqual(land(3))
    expect(resolve(2, 1, 'refused')).toEqual(land(3))
  })

  it('bad arguments are rejected', () => {
    expect(() => resolve(2, 0)).toThrow(RangeError)
    expect(() => resolve(2, 1, 'rest', 0)).toThrow(RangeError)
    expect(() => resolve(2, 1, 'rest', 1, { min: 5, max: 0 })).toThrow(RangeError)
  })
})

describe('the roll, the words and the range steps (convey: ConveyStepperLogicTest)', () => {
  it('the roll follows the direction of the change', () => {
    expect(stepperRollDirection(2, 3)).toBe(1)
    expect(stepperRollDirection(3, 2)).toBe(-1)
    expect(stepperRollDirection(3, 3)).toBe(0)
    expect(stepperRollDirection(-2147483648, 2147483647)).toBe(1)
  })

  it('only blocked and refused show a message, and refused falls back to blocked', () => {
    const labels = { rest: 'Quantity', blocked: 'Locked', refused: 'Five is the most.' }
    expect(stepperMessage('blocked', labels)).toBe('Locked')
    expect(stepperMessage('refused', labels)).toBe('Five is the most.')
    expect(stepperMessage('refused', { blocked: 'Locked' })).toBe('Locked')
    expect(stepperMessage('rest', labels)).toBeNull()
    expect(stepperMessage('yielding', labels)).toBeNull()
    expect(stepperMessage('refused', { refused: '  ' })).toBeNull()
    expect(stepperMessage('blocked', {})).toBeNull()
  })

  it('the description carries the reason or what is happening', () => {
    const labels = { blocked: 'Locked', refused: 'Five is the most.', yielding: 'Saving', settled: 'Saved' }
    expect(stepperDescription('2', 'rest', labels)).toBe('2')
    expect(stepperDescription('5', 'refused', labels)).toBe('5. Five is the most.')
    expect(stepperDescription('5', 'blocked', labels)).toBe('5. Locked')
    expect(stepperDescription('3', 'yielding', labels)).toBe('3. Saving')
    expect(stepperDescription('3', 'settled', labels)).toBe('3. Saved')
    expect(stepperDescription('3', 'settled', {})).toBe('3')
  })

  it('range steps counts the positions between the ends', () => {
    expect(stepperRangeSteps({ min: 0, max: 5 }, 1)).toBe(4)
    expect(stepperRangeSteps({ min: 0, max: 1 }, 1)).toBe(0)
    expect(stepperRangeSteps({ min: 3, max: 3 }, 1)).toBe(0)
    expect(stepperRangeSteps({ min: 0, max: 9 }, 3)).toBe(2)
    expect(stepperRangeSteps({ min: 0, max: 100 }, 1000)).toBe(0)
  })
})

const make = (attrs = ''): ConveyStepperElement => {
  document.body.innerHTML = `<convey-system><convey-stepper label="Quantity" value="2" min="0" max="5" ${attrs}></convey-stepper></convey-system>`
  return document.querySelector('convey-stepper') as ConveyStepperElement
}
const parts = (el: ConveyStepperElement) => ({
  number: el.shadowRoot!.querySelector('.number') as HTMLElement,
  minus: el.shadowRoot!.querySelector('.minus') as HTMLButtonElement,
  plus: el.shadowRoot!.querySelector('.plus') as HTMLButtonElement,
  shown: el.shadowRoot!.querySelector('.shown') as HTMLElement,
  from: el.shadowRoot!.querySelector('.from') as HTMLElement,
  message: el.shadowRoot!.querySelector('convey-input-message') as HTMLElement,
  said: el.shadowRoot!.querySelector('.said') as HTMLElement,
})
const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('<convey-stepper>', () => {
  it('is a spin button with the value, the range and the words in aria-valuetext', () => {
    const el = make(`labels='{"yielding":"Saving"}'`)
    const { number, minus, plus } = parts(el)
    expect(number.getAttribute('role')).toBe('spinbutton')
    expect(number.getAttribute('aria-label')).toBe('Quantity')
    expect(number.getAttribute('aria-valuenow')).toBe('2')
    expect(number.getAttribute('aria-valuemin')).toBe('0')
    expect(number.getAttribute('aria-valuemax')).toBe('5')
    expect(number.getAttribute('aria-valuetext')).toBe('2')
    expect(number.tabIndex).toBe(0)
    expect(minus.getAttribute('aria-label')).toBe('Fewer')
    expect(plus.getAttribute('aria-label')).toBe('More')
    el.state = 'yielding'
    expect(number.getAttribute('aria-valuetext')).toBe('2. Saving')
    expect(number.getAttribute('aria-busy')).toBe('true')
  })

  it('formats the value for the display and for assistive technology, and the buttons are named by attributes', () => {
    const el = make(`decrease-label="Remove one" increase-label="Add one"`)
    el.format = (n) => `${n} kg`
    const { shown, number, minus, plus } = parts(el)
    expect(shown.textContent).toBe('2 kg')
    expect(number.getAttribute('aria-valuetext')).toBe('2 kg')
    expect(minus.getAttribute('aria-label')).toBe('Remove one')
    expect(plus.getAttribute('aria-label')).toBe('Add one')
  })

  it('a press asks for the next value and does not change its own, unless it has auto', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail))
    parts(el).plus.click()
    expect(seen).toEqual([{ value: 3, previous: 2 }])
    expect(el.value).toBe(2)
    el.setAttribute('auto', '')
    parts(el).minus.click()
    expect(seen.at(-1)).toEqual({ value: 1, previous: 2 })
    expect(el.value).toBe(1)
    expect(parts(el).shown.textContent).toBe('1')
  })

  it('rolls the number the way it was pushed and says the new value', () => {
    const el = make()
    const { shown, from, said } = parts(el)
    el.value = 3
    expect(from.textContent).toBe('2')
    expect(shown.textContent).toBe('3')
    expect(said.textContent).toBe('3')
    el.value = 1
    expect(from.textContent).toBe('3')
    expect(shown.textContent).toBe('1')
    expect(parts(el).number.getAttribute('aria-valuenow')).toBe('1')
  })

  it('the keyboard: arrows step, page keys step by ten steps, Home and End go to the limits', () => {
    const el = make('auto')
    const { number } = parts(el)
    key(number, 'ArrowUp')
    expect(el.value).toBe(3)
    key(number, 'ArrowDown')
    key(number, 'ArrowDown')
    expect(el.value).toBe(1)
    key(number, 'End')
    expect(el.value).toBe(5)
    key(number, 'Home')
    expect(el.value).toBe(0)
    key(number, 'PageUp')
    expect(el.value).toBe(5)
    key(number, 'PageDown')
    expect(el.value).toBe(0)
  })

  it('refuses at a limit: shakes (refused), says the limit in place and fires convey-refuse with the limit', async () => {
    const el = make(`labels='{"refused":"Five is the most per order."}'`)
    el.setAttribute('value', '5')
    const { plus, message } = parts(el)
    const details: unknown[] = []
    el.addEventListener('convey-refuse', (e) => details.push((e as CustomEvent).detail))
    plus.click()
    expect(details).toEqual([{ reason: 'Five is the most per order.', limit: 'at-maximum' }])
    expect(el.state).toBe('refused')
    expect(message.getAttribute('text')).toBe('Five is the most per order.')
    expect(parts(el).number.getAttribute('aria-valuetext')).toBe('5. Five is the most per order.')
    await new Promise((r) => setTimeout(r, 300))
    expect(el.state).toBe('rest')
    expect(message.hasAttribute('text')).toBe(false)
    el.setAttribute('value', '0')
    parts(el).minus.click()
    expect((details.at(-1) as { limit: string }).limit).toBe('at-minimum')
  })

  it('a blocked stepper refuses every press and a yielding one ignores them; neither is disabled', () => {
    const el = make(`state="blocked" labels='{"blocked":"Locked."}'`)
    const seen: string[] = []
    el.addEventListener('convey-refuse', (e) => seen.push((e as CustomEvent).detail.limit))
    el.addEventListener('convey-change', () => seen.push('change'))
    parts(el).plus.click()
    expect(seen).toEqual(['blocked'])
    expect(parts(el).minus.disabled).toBe(false)
    expect(el.hasAttribute('aria-disabled')).toBe(false)
    el.state = 'yielding'
    parts(el).plus.click()
    expect(seen).toEqual(['blocked'])
  })

  it('keeps the minus and plus out of the tab order (the spin button does the keyboard) but real buttons', () => {
    const el = make()
    expect(parts(el).minus.tagName).toBe('BUTTON')
    expect(parts(el).minus.tabIndex).toBe(-1)
    expect(parts(el).plus.tabIndex).toBe(-1)
  })

  it('reads min, max and step with defaults and clamps what it shows to the range for aria', () => {
    document.body.innerHTML = '<convey-stepper></convey-stepper>'
    const el = document.querySelector('convey-stepper') as ConveyStepperElement
    expect([el.min, el.max, el.step, el.value]).toEqual([0, 10, 1, 0])
    el.setAttribute('step', '-3')
    expect(el.step).toBe(1)
    el.setAttribute('max', '5')
    el.setAttribute('value', '9')
    expect(parts(el).number.getAttribute('aria-valuenow')).toBe('5')
    expect(parts(el).shown.textContent).toBe('9')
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
    const el = document.createElement('convey-stepper')
    system.append(el)
    expect(registered).toEqual([['confirm', 'invite', 'progress', 'report']])
    el.remove()
    expect(unregistered).toEqual([el])
  })
})
