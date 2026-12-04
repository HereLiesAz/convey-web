import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/dog-ear.js'
import {
  ConveyDogEarElement,
  ConveyDogEarJobs,
  TEAR_PX,
  cloneDraft,
  dogEarSize,
  type ConveyDogEarChangeDetail,
  type ConveyDogEarDetail,
} from '../src/dog-ear.js'
import { ConveyAct } from '../src/act.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

function mount(attrs = ''): ConveyDogEarElement {
  document.body.innerHTML = `
    <convey-dog-ear ${attrs}>
      <a data-id="n1" href="#1">Groceries</a>
      <a data-id="n2" href="#2">Letter to Ada</a>
    </convey-dog-ear>`
  return document.querySelector('convey-dog-ear') as ConveyDogEarElement
}

function record(el: ConveyDogEarElement): Array<{ type: string; detail: ConveyDogEarDetail }> {
  const events: Array<{ type: string; detail: ConveyDogEarDetail }> = []
  for (const type of ['convey-commit', 'convey-dog-ear-discard']) {
    el.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent<ConveyDogEarDetail>).detail }))
  }
  return events
}

const cornerOf = (el: ConveyDogEarElement, id: string) =>
  el.shadowRoot!.querySelector(`.corner[data-id="${id}"]`) as HTMLButtonElement | null
const statusOf = (el: ConveyDogEarElement) => el.shadowRoot!.querySelector('.status')!.textContent ?? ''

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('dogEarSize', () => {
  it('is 30% of the shorter side, from 12 to 28px', () => {
    expect(dogEarSize({ width: 300, height: 60 })).toBe(18)
    expect(dogEarSize({ width: 300, height: 20 })).toBe(12)
    expect(dogEarSize({ width: 300, height: 200 })).toBe(28)
  })
})

describe('cloneDraft', () => {
  it('copies by value', () => {
    const draft = { title: 'Groceries', items: ['eggs'] }
    const copy = cloneDraft(draft)
    draft.items.push('milk')
    expect(copy).toEqual({ title: 'Groceries', items: ['eggs'] })
  })

  it('refuses what cannot be copied, and undefined', () => {
    expect(() => cloneDraft(() => 1)).toThrow(ConveyViolationError)
    expect(() => cloneDraft(document.createElement('p'))).toThrow(ConveyViolationError)
    expect(() => cloneDraft(undefined)).toThrow(ConveyViolationError)
    expect(cloneDraft('')).toBe('')
    expect(cloneDraft(null)).toBeNull()
  })

  it('refuses shared memory, which a clone would share rather than copy', () => {
    expect(() => cloneDraft(new SharedArrayBuffer(4))).toThrow(ConveyViolationError)
    expect(() => cloneDraft({ samples: new Uint8Array(new SharedArrayBuffer(4)) })).toThrow(ConveyViolationError)
    expect(() => cloneDraft({ m: new Map([['k', [new Int16Array(new SharedArrayBuffer(4))]]]) })).toThrow(ConveyViolationError)
    expect([...cloneDraft({ samples: new Uint8Array([1, 2]) }).samples]).toEqual([1, 2])
  })

  it('without structuredClone, refuses what a JSON round trip would change', () => {
    vi.stubGlobal('structuredClone', undefined)
    try {
      expect(cloneDraft({ title: 'a', items: [1, 'b', null, { ok: true }] })).toEqual({ title: 'a', items: [1, 'b', null, { ok: true }] })
      expect(() => cloneDraft({ when: new Date(0) })).toThrow(ConveyViolationError)
      expect(() => cloneDraft({ gone: undefined })).toThrow(ConveyViolationError)
      expect(() => cloneDraft({ n: Number.NaN })).toThrow(ConveyViolationError)
      expect(() => cloneDraft(new Map())).toThrow(ConveyViolationError)
      const loop: Record<string, unknown> = {}
      loop.self = loop
      expect(() => cloneDraft(loop)).toThrow(ConveyViolationError)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('<convey-dog-ear>', () => {
  it('fold keeps the draft by value and folds the row\'s corner', () => {
    const el = mount()
    const draft = { body: 'eggs' }
    el.fold('n1', draft)
    draft.body = 'changed after leaving'
    expect(el.stateOf('n1')).toBe('folded')
    expect(el.stateOf('n2')).toBe('flat')
    expect(el.draftOf('n1')).toEqual({ body: 'eggs' })
    const corner = cornerOf(el, 'n1')!
    expect(corner.dataset.state).toBe('folded')
    expect(corner.getAttribute('aria-label')).toBe('Draft kept for “Groceries”. Press to save it, Delete to discard it')
    expect(statusOf(el)).toBe('Draft kept for “Groceries”')
  })

  it('refuses a bad id, a draft that cannot be copied and a destroy act', () => {
    const el = mount()
    expect(() => el.fold('', 'x')).toThrow(ConveyViolationError)
    expect(() => el.fold('n1', () => 1)).toThrow(ConveyViolationError)
    const destroy = ConveyAct.destroy({
      id: 'n1.delete',
      subject: 'n1',
      target: 'notes',
      inverse: ConveyAct.create({ id: 'n1.create', subject: 'n1', into: 'notes' }),
    })
    expect(() => el.fold('n1', 'x', { act: destroy })).toThrow(ConveyViolationError)
    expect(() => el.fold('n1', 'x', { act: {} as ConveyAct })).toThrow(ConveyViolationError)
    // Only acts with words for pressing a draft flat: alter, create, send.
    expect(() => el.fold('n1', 'x', { act: ConveyAct.reveal({ id: 'n1.open', subject: 'n1', target: 'notes' }) })).toThrow(
      ConveyViolationError,
    )
    expect(el.stateOf('n1')).toBe('flat')
  })

  it('resume hands the draft back and opens the fold', () => {
    const el = mount()
    el.fold('n1', { body: 'eggs' })
    expect(el.resume('n1')).toEqual({ body: 'eggs' })
    expect(el.stateOf('n1')).toBe('flat')
    expect(el.resume('n1')).toBeUndefined()
    expect(cornerOf(el, 'n1')).toBeNull()
  })

  it('folding again replaces the draft', () => {
    const el = mount()
    el.fold('n1', 'a')
    el.fold('n1', 'b')
    expect(el.draftOf('n1')).toBe('b')
    expect(el.shadowRoot!.querySelectorAll('.corner')).toHaveLength(1)
  })

  it('pressing the fold commits: convey-commit carries the draft, worded by the act', () => {
    const el = mount()
    const events = record(el)
    const act = ConveyAct.send({ id: 'n1.send', subject: 'n1', to: 'ada' })
    el.fold('n1', { body: 'eggs' }, { act })
    cornerOf(el, 'n1')!.click()
    expect(el.stateOf('n1')).toBe('flat')
    expect(events).toEqual([{ type: 'convey-commit', detail: { id: 'n1', draft: { body: 'eggs' }, act } }])
    expect(statusOf(el)).toBe('Draft sent')
    el.fold('n2', 'x')
    el.commit('n2')
    expect(statusOf(el)).toBe('Draft saved')
  })

  it('Delete tears the fold off; the torn corner undoes; the window discards', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000" label="note"')
    const events = record(el)
    el.fold('n1', 'eggs')
    const corner = cornerOf(el, 'n1')!
    corner.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    expect(el.stateOf('n1')).toBe('torn')
    expect(corner.dataset.state).toBe('torn')
    expect(corner.getAttribute('aria-label')).toBe('Note for “Groceries” discarded. Press to undo')
    expect(statusOf(el)).toBe('Note discarded')
    expect(el.drafts).toEqual({})

    corner.click()
    expect(el.stateOf('n1')).toBe('folded')
    expect(statusOf(el)).toBe('Note back')
    expect(el.draftOf('n1')).toBe('eggs')

    el.tear('n1')
    vi.advanceTimersByTime(999)
    expect(events).toEqual([])
    vi.advanceTimersByTime(1)
    expect(events).toEqual([{ type: 'convey-dog-ear-discard', detail: { id: 'n1', draft: 'eggs', act: null } }])
    expect(el.stateOf('n1')).toBe('flat')
    expect(cornerOf(el, 'n1')).toBeNull()
  })

  it('the window does not pass while the torn corner has focus', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.fold('n1', 'eggs')
    const corner = cornerOf(el, 'n1')!
    corner.focus()
    el.tear('n1')
    vi.advanceTimersByTime(5000)
    expect(events).toEqual([])
    corner.blur()
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-dog-ear-discard'])
  })

  it('resuming a torn draft lets the discard stand', () => {
    const el = mount()
    const events = record(el)
    el.fold('n1', 'eggs')
    el.tear('n1')
    expect(el.resume('n1')).toBeUndefined()
    expect(events.map((e) => e.type)).toEqual(['convey-dog-ear-discard'])
  })

  it('dragging the fold past TEAR_PX tears it; a shorter drag does not, and neither click commits', () => {
    const el = mount()
    const events = record(el)
    el.fold('n1', 'eggs')
    const corner = cornerOf(el, 'n1')!
    const pointer = (type: string, x: number, y: number) =>
      corner.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1 }))
    pointer('pointerdown', 0, 0)
    pointer('pointermove', 10, -10)
    pointer('pointerup', 10, -10)
    corner.click()
    expect(el.stateOf('n1')).toBe('folded')
    pointer('pointerdown', 0, 0)
    pointer('pointermove', TEAR_PX, -10)
    pointer('pointerup', TEAR_PX, -10)
    corner.click()
    expect(el.stateOf('n1')).toBe('torn')
    expect(events).toEqual([])
  })

  it('drafts reads and restores every kept draft; change fires on every change', () => {
    const el = mount()
    const changes: Array<Readonly<Record<string, unknown>>> = []
    el.addEventListener('convey-dog-ear-change', (e) => changes.push((e as CustomEvent<ConveyDogEarChangeDetail>).detail.drafts))
    el.fold('n1', 'a')
    el.fold('n2', { b: 1 })
    expect(el.drafts).toEqual({ n1: 'a', n2: { b: 1 } })
    const saved = el.drafts

    const next = mount()
    next.drafts = saved
    expect(next.stateOf('n1')).toBe('folded')
    expect(next.draftOf('n2')).toEqual({ b: 1 })
    expect(statusOf(next)).toBe('')
    expect(changes).toEqual([{ n1: 'a' }, { n1: 'a', n2: { b: 1 } }])
  })

  it('drafts keeps a row whose id is __proto__ as its own property', () => {
    document.body.innerHTML = '<convey-dog-ear><p data-id="__proto__">odd</p></convey-dog-ear>'
    const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
    const changes: Array<Readonly<Record<string, unknown>>> = []
    el.addEventListener('convey-dog-ear-change', (e) => changes.push((e as CustomEvent<ConveyDogEarChangeDetail>).detail.drafts))
    el.fold('__proto__', 'x')
    expect(Object.keys(el.drafts)).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(el.drafts)).toBe(Object.prototype)
    expect(Object.keys(changes[0]!)).toEqual(['__proto__'])
    const next = mount()
    next.drafts = el.drafts
    expect(next.stateOf('__proto__')).toBe('folded')
  })

  it('a window-ms past the timer limit is held to it, not fired at once', () => {
    vi.useFakeTimers()
    const el = mount(`window-ms="${2 ** 40}"`)
    const events = record(el)
    el.fold('n1', 'eggs')
    el.tear('n1')
    vi.advanceTimersByTime(1000)
    expect(events).toEqual([])
    vi.advanceTimersByTime(2 ** 31 - 1)
    expect(events.map((e) => e.type)).toEqual(['convey-dog-ear-discard'])
  })

  it('a torn corner moved while focused starts its window again', async () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.fold('n1', 'eggs')
    cornerOf(el, 'n1')!.focus()
    el.tear('n1')
    document.body.append(el) // a move: focus is lost without a blur
    await Promise.resolve()
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-dog-ear-discard'])
  })

  it('a cancelled drag does not swallow the next press; a second pointer does not take the drag', () => {
    const el = mount()
    const events = record(el)
    el.fold('n1', 'eggs')
    const corner = cornerOf(el, 'n1')!
    const pointer = (type: string, id: number, x: number, y: number) =>
      corner.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: id }))
    pointer('pointerdown', 1, 0, 0)
    pointer('pointermove', 2, 0, 0)
    pointer('pointerdown', 2, 100, 100) // ignored: the first pointer still drags
    pointer('pointermove', 1, TEAR_PX, -10)
    pointer('pointerup', 1, TEAR_PX, -10)
    expect(el.stateOf('n1')).toBe('torn')
    el.restore('n1')
    pointer('pointerdown', 3, 0, 0)
    pointer('pointermove', 3, 10, -10)
    pointer('pointercancel', 3, 10, -10)
    corner.click() // Enter or Space on the button
    expect(el.stateOf('n1')).toBe('flat')
    expect(events.map((e) => e.type)).toEqual(['convey-commit'])
  })

  it('pressing a fold flat focuses its row even when the row is not focusable', () => {
    document.body.innerHTML = '<convey-dog-ear><div data-id="n1">Groceries</div></convey-dog-ear>'
    const el = document.querySelector('convey-dog-ear') as ConveyDogEarElement
    el.fold('n1', 'eggs')
    const corner = cornerOf(el, 'n1')!
    corner.focus()
    corner.click()
    const row = document.querySelector('[data-id="n1"]') as HTMLElement
    expect(document.activeElement).toBe(row)
    expect(row.getAttribute('tabindex')).toBe('-1')
  })

  it('keeps a draft whose row is not in the DOM, and draws it when the row comes', async () => {
    const el = mount()
    el.fold('n3', 'later')
    expect(el.stateOf('n3')).toBe('folded')
    expect(cornerOf(el, 'n3')!.hidden).toBe(true)
    const row = document.createElement('a')
    row.dataset.id = 'n3'
    row.textContent = 'New'
    el.append(row)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(cornerOf(el, 'n3')!.hidden).toBe(false)
  })

  it('a row filtered out with hidden keeps its draft but shows no fold until it is back', async () => {
    const el = mount()
    el.fold('n1', 'eggs')
    const row = document.querySelector('[data-id="n1"]') as HTMLElement
    row.hidden = true
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(cornerOf(el, 'n1')!.hidden).toBe(true)
    expect(el.draftOf('n1')).toBe('eggs')
    row.hidden = false
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(cornerOf(el, 'n1')!.hidden).toBe(false)
  })

  it('leaving the page lets a torn draft\'s discard stand; a move does not', async () => {
    const el = mount()
    const events = record(el)
    el.fold('n1', 'a')
    el.tear('n1')
    document.body.append(el) // a move: disconnect and reconnect in one run
    await Promise.resolve()
    expect(events).toEqual([])
    el.remove()
    await Promise.resolve()
    expect(events.map((e) => e.type)).toEqual(['convey-dog-ear-discard'])
  })

  it('drafts assigned before the element upgrades still fold', () => {
    const tag = 'x-dog-ear-upgrade'
    const el = document.createElement(tag) as ConveyDogEarElement
    el.innerHTML = '<a data-id="n1" href="#1">Groceries</a>'
    ;(el as unknown as { drafts: unknown }).drafts = { n1: 'eggs' }
    document.body.append(el)
    customElements.define(tag, class extends ConveyDogEarElement {})
    expect(Object.prototype.hasOwnProperty.call(el, 'drafts')).toBe(false)
    expect(el.stateOf('n1')).toBe('folded')
    expect(el.resume('n1')).toBe('eggs')
  })

  it('registers its four jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-dog-ear><p data-id="a">x</p></convey-dog-ear></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyDogEarJobs).toEqual(['report', 'locate', 'confirm', 'receive'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
