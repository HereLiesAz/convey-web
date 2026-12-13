import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/prose.js'
import {
  ConveyProseJobs, conveyProsePlainText, conveyProseStepQuantity, proseAction, proseChoice, proseLiteral,
  proseQuantity, type ConveyProseElement, type ConveyProseToken,
} from '../src/prose.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const money = (v: number) => `$${Math.trunc(v)}`
function sentence(onAmount: (v: number) => void = () => undefined): ConveyProseToken[] {
  return [
    proseAction('send', 'Send'),
    proseQuantity('amt', 450, { range: { start: 50, end: 1000 }, step: 50, format: money, onChange: onAmount }),
    proseLiteral('to'),
    proseChoice('who', ['Maya', 'Devon'], 0),
    proseLiteral('every'),
    proseChoice('when', ['Friday', 'Monday'], 0),
  ]
}

describe('convey ConveyChemistryHabitProseTest.proseRendersPlainTextAndStepsQuantitiesCleanly', () => {
  it('renders plain text and steps quantities cleanly', () => {
    expect(conveyProsePlainText(sentence())).toBe('Send $450 to Maya every Friday')
    expect(conveyProseStepQuantity(450, 2, { start: 50, end: 1000 }, 50)).toBe(550)
    expect(conveyProseStepQuantity(950, 5, { start: 50, end: 1000 }, 50)).toBe(1000)
  })
})

describe('conveyProseStepQuantity', () => {
  const range = { start: 0, end: 10 }
  it('snaps to the step grid from the range start', () => {
    expect(conveyProseStepQuantity(3.2, 0, range, 2)).toBe(4)
    expect(conveyProseStepQuantity(3, 1, { start: 1, end: 11 }, 2)).toBe(5)
  })
  it('steps backwards and clamps at both ends', () => {
    expect(conveyProseStepQuantity(2, -5, range, 1)).toBe(0)
    expect(conveyProseStepQuantity(9, 5, range, 1)).toBe(10)
  })
  it('works in 32-bit float like Kotlin (0.1 steps)', () => {
    const v = conveyProseStepQuantity(0.3, 1, { start: 0, end: 1 }, 0.1)
    expect(v).toBe(Math.fround(Math.fround(4) * Math.fround(0.1)))
    expect(v).toBeCloseTo(0.4, 6)
  })
})

describe('tokens', () => {
  it('a choice needs options, shows its selected one (index coerced) and advances with wrap', () => {
    expect(() => proseChoice('x', [], 0)).toThrow("Choice 'x' must have at least one option")
    const c = proseChoice('who', ['A', 'B', 'C'], 2)
    expect(conveyProsePlainText([c])).toBe('C')
    expect(conveyProsePlainText([proseChoice('w', ['A', 'B'], 9)])).toBe('B')
    expect(conveyProsePlainText([proseChoice('w', ['A', 'B'], -4)])).toBe('A')
  })

  it('a quantity needs a positive step, formats its coerced value and rounds by default', () => {
    expect(() => proseQuantity('q', 1, { range: { start: 0, end: 1 }, step: 0 })).toThrow('step must be positive')
    expect(conveyProsePlainText([proseQuantity('q', 99, { range: { start: 0, end: 10 }, format: money })])).toBe('$10')
    expect(conveyProsePlainText([proseQuantity('q', 2.5, { range: { start: 0, end: 10 } })])).toBe('3')
  })

  it('plain text trims literals and collapses double spaces', () => {
    expect(conveyProsePlainText([proseLiteral('  hello  '), proseLiteral('a  b'), proseAction('a', 'Go')])).toBe('hello a b Go')
    expect(conveyProsePlainText([])).toBe('')
  })
})

function mount(tokens: ConveyProseToken[], controlled = false): ConveyProseElement {
  document.body.innerHTML = `<convey-system><convey-prose${controlled ? ' controlled' : ''}></convey-prose></convey-system>`
  const el = document.querySelector('convey-prose') as ConveyProseElement
  el.tokens = tokens
  return el
}
const part = (el: Element, id: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-token="${id}"]`)!

describe('<convey-prose>', () => {
  it('draws the sentence in order, nouns as buttons with convey\'s names, the verb as an act', () => {
    const el = mount(sentence())
    const text = [...el.shadowRoot!.querySelectorAll('.sentence > *')].map((n) => n.textContent)
    expect(text).toEqual(['Send', '$450', 'to', 'Maya', 'every', 'Friday'])
    expect(part(el, 'who').getAttribute('aria-label')).toBe('Maya, press to change')
    expect(part(el, 'amt').getAttribute('aria-label')).toBe('$450, drag or press to adjust')
    expect(part(el, 'send').getAttribute('aria-description')).toBe('invite')
    expect(el.shadowRoot!.querySelector('.sentence')!.getAttribute('aria-label')).toBe('Send $450 to Maya every Friday')
  })

  it('a press cycles a choice, calls back, and announces the new sentence', () => {
    const el = mount(sentence())
    const onSelect = vi.fn()
    const tokens = [proseChoice('who', ['Maya', 'Devon'], 0, onSelect), proseLiteral('ok')]
    el.tokens = tokens
    const changes: unknown[] = []
    el.addEventListener('convey-prose-change', (e) => changes.push((e as CustomEvent).detail))
    part(el, 'who').click()
    expect(onSelect).toHaveBeenCalledWith(1)
    expect(changes).toEqual([{ id: 'who', index: 1 }])
    expect(part(el, 'who').textContent).toBe('Devon')
    expect(el.shadowRoot!.querySelector('.live')!.textContent).toBe('Devon ok')
    part(el, 'who').click()
    expect(part(el, 'who').textContent).toBe('Maya')
  })

  it('a press steps a quantity once; arrows step it either way and keep focus', () => {
    const seen: number[] = []
    const el = mount(sentence((v) => seen.push(v)))
    part(el, 'amt').click()
    expect(seen).toEqual([500])
    expect(part(el, 'amt').textContent).toBe('$500')
    part(el, 'amt').focus()
    part(el, 'amt').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
    part(el, 'amt').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))
    expect(seen).toEqual([500, 450, 400])
    expect(el.shadowRoot!.activeElement).toBe(part(el, 'amt'))
  })

  it('a controlled sentence leaves every value to its owner', () => {
    const el = mount(sentence(), true)
    part(el, 'who').click()
    part(el, 'amt').click()
    expect(part(el, 'who').textContent).toBe('Maya')
    expect(part(el, 'amt').textContent).toBe('$450')
    el.tokens = sentence().map((t) => (t.kind === 'choice' && t.id === 'who' ? { ...t, selectedIndex: 1 } : t))
    expect(part(el, 'who').textContent).toBe('Devon')
  })

  it('the verb invokes, and shows its phase in place: progress yields, failure and success outline', () => {
    const onInvoke = vi.fn()
    const el = mount([proseAction('go', 'Go', { onInvoke })])
    const events: string[] = []
    el.addEventListener('convey-prose-invoke', (e) => events.push((e as CustomEvent).detail.id))
    part(el, 'go').click()
    expect(onInvoke).toHaveBeenCalledOnce()
    expect(events).toEqual(['go'])

    el.tokens = [proseAction('go', 'Go', { phase: 'progress' })]
    expect(part(el, 'go').getAttribute('aria-busy')).toBe('true')
    expect(part(el, 'go').closest('convey-yield')!.getAttribute('state')).toBe('indeterminate')

    el.tokens = [proseAction('go', 'Go', { phase: 'failure' })]
    expect(part(el, 'go').dataset.phase).toBe('failure')
    expect(part(el, 'go').closest('convey-yield')!.getAttribute('state')).toBe('idle')
    el.tokens = [proseAction('go', 'Go', { phase: 'success' })]
    expect(part(el, 'go').dataset.phase).toBe('success')
  })

  it('does not announce the first render', () => {
    const el = mount(sentence())
    expect(el.shadowRoot!.querySelector('.live')!.textContent).toBe('')
  })

  it('registers the five prose jobs with the employment registry, and releases them', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as unknown as { employmentRegistry: ConveyEmploymentRegistry }
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const unregister = vi.spyOn(system.employmentRegistry, 'unregister')
    const el = document.createElement('convey-prose')
    document.querySelector('convey-system')!.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyProseJobs))
    expect(ConveyProseJobs).toHaveLength(5)
    el.remove()
    expect(unregister).toHaveBeenCalledWith(el)
  })
})
