import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import {
  railBlockedReason,
  railClampCurrent,
  railFirstBlocker,
  railNodeDescription,
  railNodeRole,
  railNodeState,
  railPressDecision,
  railSegmentFilled,
  railSummary,
  type ConveyRailElement,
  type ConveyRailRole,
} from '../src/rail.js'
import { ConveyGate, ConveyEscortRegistry, provideEscortRegistry } from '../src/escort.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveyState } from '../src/state.js'
import type { ConveySystemElement } from '../src/system.js'

const flush = () => new Promise<void>((r) => setTimeout(r, 0))

afterEach(() => {
  document.body.innerHTML = ''
})

// convey's ConveyRailLogicTest, ported case for case.

describe('the rail logic (convey: ConveyRailLogicTest)', () => {
  it('roles follow the current step', () => {
    expect(railNodeRole(0, 2)).toBe('done')
    expect(railNodeRole(1, 2)).toBe('done')
    expect(railNodeRole(2, 2)).toBe('current')
    expect(railNodeRole(3, 2)).toBe('upcoming')
  })

  it('current is held to the valid range', () => {
    expect(railClampCurrent(-3, 4)).toBe(0)
    expect(railClampCurrent(2, 4)).toBe(2)
    expect(railClampCurrent(99, 4)).toBe(3)
    expect(railClampCurrent(5, 1)).toBe(0)
    expect(() => railClampCurrent(0, 0)).toThrow(RangeError)
  })

  it('a line is filled once its earlier step is done', () => {
    expect(railSegmentFilled(0, 1)).toBe(true)
    expect(railSegmentFilled(1, 1)).toBe(false)
    expect(railSegmentFilled(2, 1)).toBe(false)
  })

  it('done nodes settle, the current one is selected, later ones rest or lean', () => {
    expect(railNodeState(0, 2, false, 'rest', null)).toBe('settled')
    expect(railNodeState(2, 2, false, 'rest', null)).toBe('selected')
    expect(railNodeState(3, 2, false, 'rest', null)).toBe('rest')
    expect(railNodeState(3, 2, true, 'rest', null)).toBe('blocked')
  })

  it("the rail's own state lands on the current node only", () => {
    expect(railNodeState(1, 1, false, 'yielding', null)).toBe('yielding')
    expect(railNodeState(1, 1, false, 'refused', null)).toBe('refused')
    expect(railNodeState(1, 1, false, 'blocked', null)).toBe('blocked')
    expect(railNodeState(1, 1, false, 'settled', null)).toBe('selected')
    expect(railNodeState(0, 1, false, 'yielding', null)).toBe('settled')
    expect(railNodeState(2, 1, false, 'yielding', null)).toBe('rest')
  })

  it('a pressed blocked node shakes whatever else it is', () => {
    expect(railNodeState(2, 0, true, 'rest', 2)).toBe('refused')
    expect(railNodeState(2, 0, true, 'rest', 3)).toBe('blocked')
    expect(railNodeState(0, 1, false, 'rest', 3)).toBe('settled')
  })

  it('the first blocker is the nearest gate in the way', () => {
    const blocked = [false, false, true, false, true]
    expect(railFirstBlocker(blocked, 0, 2)).toBe(2)
    expect(railFirstBlocker(blocked, 0, 3)).toBe(2)
    expect(railFirstBlocker(blocked, 0, 4)).toBe(2)
    expect(railFirstBlocker(blocked, 2, 4)).toBe(4)
    expect(railFirstBlocker(blocked, 0, 1)).toBeNull()
    expect(railFirstBlocker(blocked, 3, 3)).toBeNull()
  })

  it('going backwards is never blocked and the current step is not its own blocker', () => {
    const blocked = [true, true, true]
    expect(railFirstBlocker(blocked, 2, 0)).toBeNull()
    expect(railFirstBlocker(blocked, 1, 1)).toBeNull()
  })

  it('an index past the end of the flags is treated as the end', () => {
    expect(railFirstBlocker([false, true], 0, 7)).toBe(1)
    expect(railFirstBlocker([false, false], 0, 7)).toBeNull()
  })

  it('press decisions', () => {
    const blocked = [false, false, true, false]
    expect(railPressDecision(1, 1, blocked)).toEqual({ kind: 'ignore' })
    expect(railPressDecision(0, 1, blocked)).toEqual({ kind: 'select' })
    expect(railPressDecision(3, 1, [false, false, false, false])).toEqual({ kind: 'select' })
    expect(railPressDecision(2, 1, blocked)).toEqual({ kind: 'refuse', blocker: 2 })
    expect(railPressDecision(3, 1, blocked)).toEqual({ kind: 'refuse', blocker: 2 })
    expect(railPressDecision(3, 2, blocked)).toEqual({ kind: 'select' })
  })

  it("the blocked reason prefers the step's own words", () => {
    const labels = { blocked: 'Not yet' }
    expect(railBlockedReason({ label: 'Send', blockedLabel: 'Needs a recipient' }, labels)).toBe('Needs a recipient')
    expect(railBlockedReason({ label: 'Send' }, labels)).toBe('Not yet')
    expect(railBlockedReason({ label: 'Send' }, {})).toBeNull()
    expect(railBlockedReason({ label: 'Send', blockedLabel: ' ' }, {})).toBeNull()
  })

  it('the summary names the current step', () => {
    expect(railSummary(1, ['Draft', 'Review', 'Send', 'Done'])).toBe('Step 2 of 4: Review')
    expect(railSummary(10, ['Draft', 'Review', 'Send', 'Done'])).toBe('Step 4 of 4: Done')
  })

  it('node descriptions say where a step stands and why it is blocked', () => {
    const names = ['Draft', 'Review', 'Send', 'Done']
    const describe = (
      index: number,
      role: ConveyRailRole,
      state: ConveyState,
      blocked = false,
      reason: string | null = null,
      yielding: string | null = null,
    ) => railNodeDescription(index, 4, names[index]!, role, state, blocked, reason, yielding)

    expect(describe(0, 'done', 'settled')).toBe('Step 1 of 4, Draft, done')
    expect(describe(1, 'current', 'selected')).toBe('Step 2 of 4, Review, current')
    expect(describe(3, 'upcoming', 'rest')).toBe('Step 4 of 4, Done, upcoming')
    expect(describe(2, 'upcoming', 'blocked', true, 'Needs a recipient')).toBe(
      'Step 3 of 4, Send, upcoming. Blocked: Needs a recipient',
    )
    expect(describe(2, 'upcoming', 'blocked', true)).toBe('Step 3 of 4, Send, upcoming. Blocked')
    expect(describe(1, 'current', 'yielding', false, null, 'Sending')).toBe('Step 2 of 4, Review, current. Sending')
    // A yielding label is only spoken for the current node while it is actually yielding.
    expect(describe(1, 'current', 'selected', false, null, 'Sending')).toBe('Step 2 of 4, Review, current')
  })
})

const make = (attrs = '', steps?: string): ConveyRailElement => {
  document.body.innerHTML = `<convey-system><convey-rail label="Sending" ${attrs}>${
    steps ??
    `<convey-rail-step>Draft</convey-rail-step><convey-rail-step>Review</convey-rail-step>
     <convey-rail-step blocked-label="Needs a recipient">Send</convey-rail-step><convey-rail-step>Done</convey-rail-step>`
  }</convey-rail></convey-system>`
  return document.querySelector('convey-rail') as ConveyRailElement
}
const items = (el: ConveyRailElement) => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.step'))
const nodes = (el: ConveyRailElement) => Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.node'))

describe('<convey-rail>', () => {
  it('is a list of steps, the current one marked, each with its place, name and standing', () => {
    const el = make('current="1"')
    const list = el.shadowRoot!.querySelector('.rail')!
    expect(list.getAttribute('role')).toBe('list')
    expect(list.getAttribute('aria-label')).toBe('Sending')
    expect(list.getAttribute('aria-description')).toBe('Step 2 of 4: Review')
    expect(items(el)).toHaveLength(4)
    expect(nodes(el).map((n) => n.getAttribute('aria-current'))).toEqual([null, 'step', null, null])
    const sr = nodes(el).map((n) => n.querySelector('.sr')!.textContent)
    expect(sr).toEqual([
      'Step 1 of 4, Draft, done',
      'Step 2 of 4, Review, current',
      'Step 3 of 4, Send, upcoming',
      'Step 4 of 4, Done, upcoming',
    ])
    // The visible mark is hidden from assistive technology: the description says it once.
    expect(nodes(el)[0]!.querySelector('.pill')!.getAttribute('aria-hidden')).toBe('true')
    expect(nodes(el)[0]!.querySelector('.mark')!.textContent).toBe('✓')
    expect(nodes(el)[3]!.querySelector('.mark')!.textContent).toBe('4')
    // The lines between the steps are decoration.
    expect(el.shadowRoot!.querySelectorAll('.segment[aria-hidden="true"]')).toHaveLength(3)
  })

  it('without interactive the nodes are not buttons; with it they are named buttons that carry the description', () => {
    const plain = make('current="1"')
    expect(plain.shadowRoot!.querySelectorAll('button')).toHaveLength(0)
    const el = make('current="1" interactive')
    const buttons = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.node'))
    expect(buttons).toHaveLength(4)
    expect(buttons[2]!.getAttribute('aria-label')).toBe('Send')
    expect(buttons[2]!.getAttribute('aria-description')).toBe('Step 3 of 4, Send, upcoming')
    for (const b of buttons) expect(b.disabled).toBe(false)
  })

  it('a gate in the way makes a later step blocked: its reason is in its description, it is never disabled', () => {
    const el = make('current="0" interactive')
    const send = el.querySelector<HTMLElement & { gate: ConveyGate | null }>('convey-rail-step:nth-child(3)')!
    let to = ''
    send.gate = new ConveyGate('recipient', () => to !== '')
    expect(el.blocked).toEqual([false, false, true, false])
    const button = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.node'))[2]!
    expect(button.getAttribute('aria-description')).toBe('Step 3 of 4, Send, upcoming. Blocked: Needs a recipient')
    expect(button.disabled).toBe(false)
    to = 'a@b.c'
    el.refresh()
    expect(button.getAttribute('aria-description')).toBe('Step 3 of 4, Send, upcoming')
  })

  it('a press on a reachable step asks for it and does not move the current step, unless auto', () => {
    const el = make('current="0" interactive')
    const seen: unknown[] = []
    el.addEventListener('convey-step-select', (e) => seen.push((e as CustomEvent).detail))
    const buttons = () => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.node'))
    buttons()[1]!.click()
    expect(seen).toEqual([{ index: 1, previous: 0 }])
    expect(el.current).toBe(0)
    buttons()[0]!.click()
    expect(seen).toHaveLength(1)
    el.setAttribute('auto', '')
    buttons()[1]!.click()
    expect(el.current).toBe(1)
    expect(el.shadowRoot!.querySelector('.rail')!.getAttribute('aria-description')).toBe('Step 2 of 4: Review')
  })

  it('a press on a blocked step, or one beyond it, refuses, says why and escorts to the first gate', async () => {
    const el = make('current="0" interactive')
    const registry = new ConveyEscortRegistry()
    provideEscortRegistry(el.parentElement!, registry)
    const send = el.querySelector<HTMLElement & { gate: ConveyGate | null }>('convey-rail-step:nth-child(3)')!
    send.gate = new ConveyGate('recipient', () => false)
    let escorted = 0
    registry.register('recipient', () => void escorted++)
    const refusals: unknown[] = []
    const selects: unknown[] = []
    el.addEventListener('convey-refuse', (e) => refusals.push((e as CustomEvent).detail))
    el.addEventListener('convey-step-select', (e) => selects.push((e as CustomEvent).detail))
    const buttons = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.node'))
    buttons[3]!.click()
    expect(refusals).toEqual([{ index: 3, blocker: 2, reason: 'Needs a recipient' }])
    expect(selects).toEqual([])
    expect(escorted).toBe(1)
    expect(el.shadowRoot!.querySelector('.said')!.textContent).toBe('Needs a recipient')
    expect(el.current).toBe(0)
  })

  it('says the new step in a polite live region when it changes, but not when it first appears', () => {
    const el = make('current="0"')
    const said = el.shadowRoot!.querySelector('.said')!
    expect(said.textContent).toBe('')
    el.current = 2
    expect(said.textContent).toBe('Step 3 of 4: Send')
  })

  it('yielding is busy and is spoken with the current step', () => {
    const el = make('current="1"')
    el.labels = { yielding: 'Sending' }
    el.state = 'yielding'
    const list = el.shadowRoot!.querySelector('.rail')!
    expect(list.getAttribute('aria-busy')).toBe('true')
    expect(nodes(el)[1]!.querySelector('.sr')!.textContent).toBe('Step 2 of 4, Review, current. Sending')
    expect(nodes(el)[0]!.querySelector('.sr')!.textContent).toBe('Step 1 of 4, Draft, done')
  })

  it('a current step out of range is held to the nearest step', () => {
    expect(make('current="9"').current).toBe(3)
    expect(make('current="-2"').current).toBe(0)
  })

  it('reads the steps again when one is added or its words change', async () => {
    const el = make('current="0"')
    const added = document.createElement('convey-rail-step')
    added.textContent = 'Archive'
    el.appendChild(added)
    await flush()
    expect(items(el)).toHaveLength(5)
    added.textContent = 'Filed'
    await flush()
    expect(nodes(el)[4]!.querySelector('.sr')!.textContent).toBe('Step 5 of 5, Filed, upcoming')
  })

  it('registers four jobs with the surface and unregisters on removal', () => {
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
    const el = document.createElement('convey-rail')
    system.append(el)
    expect(registered).toEqual([['locate', 'navigate', 'progress', 'report']])
    el.remove()
    expect(unregistered).toEqual([el])
  })
})
