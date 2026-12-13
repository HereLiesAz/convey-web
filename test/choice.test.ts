import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/choice.js'
import {
  conveyChoiceCoerceSelection,
  conveyChoiceOptionBlocked,
  conveyChoiceOptionReason,
  conveyChoiceRowMotion,
  conveyChoiceTap,
  type ConveyChoiceElement,
  type ConveyChoiceOption,
} from '../src/choice.js'
import { ConveyEscortRegistry, ConveyGate, provideEscortRegistry } from '../src/escort.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

// convey's ConveyChoiceTest, ported case for case.

const print: ConveyChoiceOption = { key: 'print', label: 'Print' }
const poster: ConveyChoiceOption = { key: 'poster', label: 'Poster' }
const sticker: ConveyChoiceOption = { key: 'sticker', label: 'Sticker', blockedReason: 'Needs Pro' }
const options = [print, poster, sticker]
const set = (...keys: string[]) => new Set(keys)

describe('blocked and reasons (convey: ConveyChoiceTest)', () => {
  it('an option is blocked by its reason, its gate or the group', () => {
    expect(conveyChoiceOptionBlocked(print, 'rest')).toBe(false)
    expect(conveyChoiceOptionBlocked(sticker, 'rest')).toBe(true)
    expect(conveyChoiceOptionBlocked(print, 'blocked')).toBe(true)
    const shut = { key: 'x', label: 'X', gate: new ConveyGate('g', () => false) }
    const open = { key: 'y', label: 'Y', gate: new ConveyGate('g', () => true) }
    expect(conveyChoiceOptionBlocked(shut, 'rest')).toBe(true)
    expect(conveyChoiceOptionBlocked(open, 'rest')).toBe(false)
  })

  it('the reason is the option\'s own, else the group\'s blocked label', () => {
    const labels = { blocked: 'Not yet' }
    expect(conveyChoiceOptionReason(sticker, 'rest', labels)).toBe('Needs Pro')
    expect(conveyChoiceOptionReason(print, 'rest', labels)).toBeNull()
    expect(conveyChoiceOptionReason(print, 'blocked', labels)).toBe('Not yet')
    expect(conveyChoiceOptionReason(sticker, 'blocked', labels)).toBe('Needs Pro')
    const shut = { key: 'x', label: 'X', gate: new ConveyGate('g', () => false) }
    expect(conveyChoiceOptionReason(shut, 'rest', labels)).toBe('Not yet')
  })

  it('a blocked option with no words has no reason text', () => {
    expect(conveyChoiceOptionReason(print, 'blocked', {})).toBeNull()
    expect(conveyChoiceOptionReason({ key: 'a', label: 'A', blockedReason: ' ' }, 'rest', {})).toBeNull()
  })
})

describe('taps (convey: ConveyChoiceTest)', () => {
  it('many toggles an option into and out of the selection', () => {
    expect(conveyChoiceTap(set('print'), poster, 'many', false, 'rest')).toEqual({ kind: 'select', selection: set('print', 'poster') })
    expect(conveyChoiceTap(set('print', 'poster'), print, 'many', false, 'rest')).toEqual({ kind: 'select', selection: set('poster') })
  })

  it('many can empty the selection', () => {
    expect(conveyChoiceTap(set('print'), print, 'many', false, 'rest')).toEqual({ kind: 'select', selection: set() })
  })

  it('one replaces the selection', () => {
    expect(conveyChoiceTap(set('print'), poster, 'one', false, 'rest')).toEqual({ kind: 'select', selection: set('poster') })
    expect(conveyChoiceTap(set(), print, 'one', false, 'rest')).toEqual({ kind: 'select', selection: set('print') })
  })

  it('one: pressing the only selected option again changes nothing', () => {
    expect(conveyChoiceTap(set('print'), print, 'one', false, 'rest')).toEqual({ kind: 'ignore' })
  })

  it('one with several selected collapses to the pressed one', () => {
    expect(conveyChoiceTap(set('print', 'poster'), print, 'one', false, 'rest')).toEqual({ kind: 'select', selection: set('print') })
  })

  it('a blocked option refuses in either mode', () => {
    expect(conveyChoiceTap(set(), sticker, 'many', true, 'rest')).toEqual({ kind: 'refuse' })
    expect(conveyChoiceTap(set(), sticker, 'one', true, 'rest')).toEqual({ kind: 'refuse' })
  })

  it('a yielding group takes no choices, not even a refusal', () => {
    expect(conveyChoiceTap(set(), print, 'many', false, 'yielding')).toEqual({ kind: 'ignore' })
    expect(conveyChoiceTap(set(), sticker, 'many', true, 'yielding')).toEqual({ kind: 'ignore' })
  })
})

describe('drawn selection and row motion (convey: ConveyChoiceTest)', () => {
  it('many draws the selection as is', () => {
    expect(conveyChoiceCoerceSelection(set('poster', 'print'), 'many', options)).toEqual(set('poster', 'print'))
  })

  it('one draws the first selected option in option order', () => {
    expect(conveyChoiceCoerceSelection(set('poster', 'print'), 'one', options)).toEqual(set('print'))
    expect(conveyChoiceCoerceSelection(set('nope'), 'one', options)).toEqual(set())
    expect(conveyChoiceCoerceSelection(set(), 'one', options)).toEqual(set())
  })

  it('row motion prefers refused, then blocked, then pressed', () => {
    expect(conveyChoiceRowMotion(true, true, true)).toBe('refused')
    expect(conveyChoiceRowMotion(true, false, true)).toBe('blocked')
    expect(conveyChoiceRowMotion(false, false, true)).toBe('pressed')
    expect(conveyChoiceRowMotion(false, false, false)).toBe('rest')
  })
})

const MARKUP = (attrs = '') => `<convey-system><convey-choice label="Formats" ${attrs}>
  <convey-option key="print">Print</convey-option>
  <convey-option key="poster">Poster</convey-option>
  <convey-option key="sticker" blocked-reason="Needs Pro">Sticker</convey-option>
</convey-choice></convey-system>`
const make = (attrs = ''): ConveyChoiceElement => {
  document.body.innerHTML = MARKUP(attrs)
  return document.querySelector('convey-choice') as ConveyChoiceElement
}
const rows = (el: ConveyChoiceElement) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('.row')]
const press = (row: HTMLElement) => row.click()
const key = (row: HTMLElement, k: string) => row.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('<convey-choice>', () => {
  it('many-of: a group of checkboxes named by its label, with square marks', () => {
    const el = make('value="print"')
    expect(el.getAttribute('role')).toBe('group')
    expect(el.getAttribute('aria-label')).toBe('Formats')
    const r = rows(el)
    expect(r.map((x) => x.querySelector('.text')!.textContent)).toEqual(['Print', 'Poster', 'Sticker'])
    expect(r.map((x) => x.getAttribute('role'))).toEqual(['checkbox', 'checkbox', 'checkbox'])
    expect(r.map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(r.map((x) => x.getAttribute('data-mode'))).toEqual(['many', 'many', 'many'])
    expect(r.every((x) => x.tabIndex === 0)).toBe(true)
  })

  it('one-of: a radio group with round marks and one tab stop (the chosen row)', () => {
    const el = make('mode="one" value="poster"')
    expect(el.getAttribute('role')).toBe('radiogroup')
    const r = rows(el)
    expect(r.map((x) => x.getAttribute('role'))).toEqual(['radio', 'radio', 'radio'])
    expect(r.map((x) => x.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(r.map((x) => x.tabIndex)).toEqual([-1, 0, -1])
    expect(r.every((x) => x.getAttribute('data-mode') === 'one')).toBe(true)
    el.mode = 'many'
    expect(el.getAttribute('role')).toBe('group')
    expect(rows(el).every((x) => x.getAttribute('role') === 'checkbox')).toBe(true)
  })

  it('draws only the first selected option in one-of even when several are selected', () => {
    const el = make('mode="one"')
    el.selection = ['poster', 'print']
    expect(rows(el).map((x) => x.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
  })

  it('a blocked option carries its reason on the row, with a lock, and is never disabled', () => {
    const el = make()
    const [, , sticker] = rows(el)
    expect(sticker!.hasAttribute('data-blocked')).toBe(true)
    expect(sticker!.querySelector('.reason')!.textContent).toBe('Needs Pro')
    expect(sticker!.getAttribute('aria-description')).toBe('Needs Pro')
    expect(sticker!.hasAttribute('aria-disabled')).toBe(false)
    expect(sticker!.tabIndex).toBe(0)
    expect(rows(el)[0]!.hasAttribute('aria-description')).toBe(false)
  })

  it('a press asks for the next selection and does not change its own, unless it has auto', () => {
    const el = make('value="print"')
    const seen: unknown[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail))
    press(rows(el)[1]!)
    expect(seen).toEqual([{ selection: ['print', 'poster'], previous: ['print'] }])
    expect(el.selection).toEqual(['print'])
    el.setAttribute('auto', '')
    press(rows(el)[1]!)
    expect(el.selection).toEqual(['print', 'poster'])
    expect(rows(el)[1]!.getAttribute('aria-checked')).toBe('true')
    press(rows(el)[0]!)
    expect(el.selection).toEqual(['poster'])
  })

  it('one-of: choosing replaces, pressing the chosen one again is nothing', () => {
    const el = make('mode="one" value="print" auto')
    const seen: unknown[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail))
    press(rows(el)[0]!)
    expect(seen).toEqual([])
    press(rows(el)[1]!)
    expect(el.selection).toEqual(['poster'])
  })

  it('pressing a blocked row refuses: one shake, convey-refuse with the reason, a spoken reason, and an escort to its gate', async () => {
    document.body.innerHTML = MARKUP()
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registry = new ConveyEscortRegistry()
    provideEscortRegistry(system, registry)
    const travelled: string[] = []
    registry.register('pro', () => void travelled.push('pro'))
    const el = document.querySelector('convey-choice') as ConveyChoiceElement
    const optionEls = [...el.querySelectorAll('convey-option')] as Array<HTMLElement & { gate: ConveyGate | null }>
    optionEls[2]!.gate = new ConveyGate('pro', () => false)
    await Promise.resolve()
    const seen: unknown[] = []
    el.addEventListener('convey-refuse', (e) => seen.push((e as CustomEvent).detail))
    el.addEventListener('convey-change', () => seen.push('change'))
    press(rows(el)[2]!)
    expect(seen).toEqual([{ reason: 'Needs Pro', key: 'sticker' }])
    expect(el.shadowRoot!.querySelector('.said')!.textContent).toBe('Needs Pro')
    await Promise.resolve()
    expect(travelled).toEqual(['pro'])
    expect(el.state).toBe('rest')
  })

  it('a blocked group blocks every option, each saying its own reason or the group\'s', () => {
    const el = make(`state="blocked" labels='{"blocked":"Sign in first."}'`)
    const r = rows(el)
    expect(r.every((x) => x.hasAttribute('data-blocked'))).toBe(true)
    expect(r.map((x) => x.querySelector('.reason')!.textContent)).toEqual(['Sign in first.', 'Sign in first.', 'Needs Pro'])
    expect(el.shadowRoot!.querySelector('convey-input-message')!.getAttribute('text')).toBe('Sign in first.')
    expect(el.getAttribute('lean')).toBe('0')
  })

  it('a yielding group takes no choices; a refused group says its reason under the rows', () => {
    const el = make(`labels='{"refused":"Pick at least one."}'`)
    const seen: unknown[] = []
    el.addEventListener('convey-change', () => seen.push('change'))
    el.state = 'yielding'
    press(rows(el)[0]!)
    expect(seen).toEqual([])
    expect(el.getAttribute('aria-busy')).toBe('true')
    el.state = 'refused'
    expect(el.shadowRoot!.querySelector('convey-input-message')!.getAttribute('text')).toBe('Pick at least one.')
    expect(el.getAttribute('aria-description')).toBe('Pick at least one.')
  })

  it('the keyboard: Space and Enter choose, arrows move focus without choosing, Home and End go to the ends', () => {
    const el = make('mode="one" value="print"')
    document.body.append(el)
    const seen: unknown[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail.selection))
    const r = rows(el)
    r[0]!.focus()
    key(r[0]!, 'ArrowDown')
    expect(el.shadowRoot!.activeElement).toBe(r[1])
    expect(r.map((x) => x.tabIndex)).toEqual([-1, 0, -1])
    key(r[1]!, 'Enter')
    expect(seen).toEqual([['poster']])
    key(r[1]!, 'End')
    expect(el.shadowRoot!.activeElement).toBe(r[2])
    key(r[2]!, 'ArrowDown')
    expect(el.shadowRoot!.activeElement).toBe(r[0])
    key(r[0]!, 'ArrowUp')
    expect(el.shadowRoot!.activeElement).toBe(r[2])
    r[2]!.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true }))
    expect(seen).toHaveLength(1)
  })

  it('takes options from the options property over its children, and follows changes to its children', async () => {
    const el = make()
    el.append(Object.assign(document.createElement('convey-option'), { textContent: 'Banner' }))
    await new Promise((r) => setTimeout(r, 0))
    expect(rows(el)).toHaveLength(4)
    el.options = [{ key: 'a', label: 'Alpha' }, { key: 'b', label: 'Beta', blockedReason: 'Soon' }]
    expect(rows(el).map((x) => x.querySelector('.text')!.textContent)).toEqual(['Alpha', 'Beta'])
    el.options = undefined
    expect(rows(el)).toHaveLength(4)
  })

  it('re-reads a gate\'s fact on refresh()', () => {
    const el = make()
    let open = false
    el.options = [{ key: 'a', label: 'Alpha', gate: new ConveyGate('g', () => open) }]
    expect(rows(el)[0]!.hasAttribute('data-blocked')).toBe(true)
    open = true
    el.refresh()
    expect(rows(el)[0]!.hasAttribute('data-blocked')).toBe(false)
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
    const el = document.createElement('convey-choice')
    system.append(el)
    expect(registered).toEqual([['group', 'invite', 'report', 'warn']])
    el.remove()
    expect(unregistered).toEqual([el])
  })
})
