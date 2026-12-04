import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/palimpsest.js'
import {
  ConveyPalimpsestElement,
  ConveyPalimpsestJobs,
  palimpsestDiff,
  palimpsestOffsets,
  type ConveyPalimpsestDetail,
} from '../src/palimpsest.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

function mount(attrs = ''): ConveyPalimpsestElement {
  document.body.innerHTML = `
    <convey-palimpsest ${attrs}>
      <h2 data-field="title" data-label="Title">Dinner</h2>
      <p data-field="time" data-label="Time">7 pm</p>
      <p data-field="place">Ada's</p>
    </convey-palimpsest>`
  return document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
}

const ours = { label: 'Yours', values: { title: 'Dinner', time: '7 pm', place: "Ada's" } }
const theirs = { label: 'Ada’s', values: { title: 'Dinner ', time: '8 pm', place: 'The pier' } }

function record(el: ConveyPalimpsestElement): Array<{ type: string; detail: ConveyPalimpsestDetail }> {
  const events: Array<{ type: string; detail: ConveyPalimpsestDetail }> = []
  for (const type of ['convey-palimpsest-choose', 'convey-commit']) {
    el.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent<ConveyPalimpsestDetail>).detail }))
  }
  return events
}

const field = (key: string) => document.querySelector(`[data-field="${key}"]`) as HTMLElement
const impression = (el: ConveyPalimpsestElement, key: string, side: string) =>
  el.shadowRoot!.querySelector(`.layer[data-field="${key}"] .impression[data-side="${side}"]`) as HTMLButtonElement
const statusOf = (el: ConveyPalimpsestElement) => el.shadowRoot!.querySelector('.status')!.textContent ?? ''

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('palimpsestDiff', () => {
  it('lists keys whose values differ once whitespace is collapsed; a missing key is empty', () => {
    expect(palimpsestDiff({ a: 'x  y', b: '1', c: '' }, { a: ' x y', b: '2', d: 'new' })).toEqual(['b', 'd'])
    expect(palimpsestDiff({}, {})).toEqual([])
  })
  it('a key missing on one side is empty even when Object.prototype has it', () => {
    expect(palimpsestDiff({ constructor: 'Alice', toString: '' }, {})).toEqual(['constructor'])
  })
})

describe('palimpsestOffsets', () => {
  it('at rest the impressions sit out of register, opposite each other', () => {
    expect(palimpsestOffsets(20, 30, false)).toEqual({ ours: { x: -2.4, y: -1.6 }, theirs: { x: 2.4, y: 1.6 } })
  })
  it('separated they are one line apart, half a line each way', () => {
    expect(palimpsestOffsets(20, 30, true)).toEqual({ ours: { x: 0, y: -15 }, theirs: { x: 0, y: 15 } })
  })
})

describe('<convey-palimpsest>', () => {
  it('doubles only the fields that differ, hiding their own text', () => {
    const el = mount()
    expect(el.compare(ours, theirs)).toEqual(['time', 'place'])
    expect(el.conflicts).toEqual(['time', 'place'])
    expect(el.stateOf('title')).toBe('clear')
    expect(el.stateOf('time')).toBe('doubled')
    expect(field('title').style.visibility).toBe('')
    expect(field('time').style.visibility).toBe('hidden')
    expect(el.shadowRoot!.querySelectorAll('.layer')).toHaveLength(2)
    expect(impression(el, 'time', 'ours').getAttribute('aria-label')).toBe('Yours: 7 pm. Press to keep')
    expect(impression(el, 'time', 'theirs').getAttribute('aria-label')).toBe('Ada’s: 8 pm. Press to keep')
    expect(impression(el, 'time', 'theirs').textContent).toBe('8 pmAda’s')
    expect(statusOf(el)).toBe('2 fields differ: Time, place')
  })

  it('says when nothing differs, and refuses what is not a version', () => {
    const el = mount()
    expect(el.compare(ours, ours)).toEqual([])
    expect(statusOf(el)).toBe('No fields differ')
    expect(() => el.compare(ours, null as never)).toThrow(ConveyViolationError)
    expect(() => el.choose('nothing', 'ours')).not.toThrow()
  })

  it('pressing an impression keeps it: the field reads it and the other becomes the Ghost', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.compare(ours, theirs)
    impression(el, 'time', 'theirs').click()
    expect(el.stateOf('time')).toBe('chosen')
    expect(el.conflicts).toEqual(['place'])
    expect(field('time').textContent).toBe('8 pm')
    expect(field('time').style.visibility).toBe('')
    const ghost = impression(el, 'time', 'ours')
    expect(ghost.hasAttribute('data-ghost')).toBe(true)
    expect(ghost.getAttribute('aria-label')).toBe('Yours: 7 pm, not kept. Press to show both again')
    expect(statusOf(el)).toBe('Time: Ada’s kept')
    expect(events).toEqual([{ type: 'convey-palimpsest-choose', detail: { field: 'time', side: 'theirs', value: '8 pm' } }])

    vi.advanceTimersByTime(1000)
    expect(events[1]).toEqual({ type: 'convey-commit', detail: { field: 'time', side: 'theirs', value: '8 pm' } })
    expect(el.stateOf('time')).toBe('clear')
    expect(el.shadowRoot!.querySelector('.layer[data-field="time"]')).toBeNull()
    expect(field('time').textContent).toBe('8 pm')
  })

  it('pressing the Ghost opens the conflict again, with the text it found', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('time', 'theirs')
    impression(el, 'time', 'ours').click()
    expect(el.stateOf('time')).toBe('doubled')
    expect(field('time').textContent).toBe('7 pm')
    expect(field('time').style.visibility).toBe('hidden')
    expect(impression(el, 'time', 'theirs').hidden).toBe(false)
    expect(impression(el, 'time', 'ours').hasAttribute('data-ghost')).toBe(false)
    expect(statusOf(el)).toBe('Time: both versions shown')
    vi.advanceTimersByTime(5000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
  })

  it('the window does not pass while the Ghost has focus', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('time', 'ours')
    const ghost = impression(el, 'time', 'theirs')
    ghost.focus()
    vi.advanceTimersByTime(5000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
    ghost.blur()
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
  })

  it('comparing again commits pending Ghosts and clears the old doubles', () => {
    const el = mount()
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('time', 'theirs')
    expect(el.compare({ label: 'A', values: { title: 'Dinner' } }, { label: 'B', values: { title: 'Lunch' } })).toEqual(['title'])
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
    expect(field('time').textContent).toBe('8 pm')
    expect(field('place').textContent).toBe("Ada's")
    expect(field('place').style.visibility).toBe('')
    expect(el.conflicts).toEqual(['title'])
  })

  it('leaving the page lets a chosen field commit; a move does not', async () => {
    const el = mount()
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('place', 'ours')
    document.body.append(el)
    await Promise.resolve()
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
    el.remove()
    await Promise.resolve()
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
  })

  it('a drag back into register keeps the impression; a short one does not', () => {
    const el = mount()
    el.compare(ours, theirs)
    const theirsEl = impression(el, 'time', 'theirs')
    const pointer = (type: string, x: number, y: number) =>
      theirsEl.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1 }))
    // jsdom has no layout: the field is 16px on 19.2px lines, so separated, theirs is 9.6px below.
    pointer('pointerdown', 0, 0)
    pointer('pointermove', 0, -5)
    pointer('pointerup', 0, -5)
    theirsEl.click()
    expect(el.stateOf('time')).toBe('doubled')
    pointer('pointerdown', 0, 0)
    pointer('pointermove', 0, -8)
    pointer('pointerup', 0, -8)
    expect(el.stateOf('time')).toBe('chosen')
    expect(field('time').textContent).toBe('8 pm')
  })

  it('comparing again leaves a doubled field\'s newer text alone', () => {
    const el = mount()
    el.compare(ours, theirs)
    field('time').textContent = '9 pm' // the caller updated the record meanwhile
    expect(el.compare({ label: 'A', values: { time: '9 pm' } }, { label: 'B', values: { time: '9 pm' } })).toEqual([])
    expect(field('time').textContent).toBe('9 pm')
    expect(field('time').style.visibility).toBe('')
  })

  it('a field the caller replaces carries its conflict', async () => {
    const el = mount()
    el.compare(ours, theirs)
    const next = document.createElement('p')
    next.dataset.field = 'time'
    next.textContent = '7 pm'
    field('time').replaceWith(next)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(next.style.visibility).toBe('hidden')
    el.choose('time', 'theirs')
    expect(next.textContent).toBe('8 pm')
    expect(next.style.visibility).toBe('')
  })

  it('a drag begun on a conflict that was compared away chooses nothing', () => {
    const el = mount()
    el.compare(ours, theirs)
    const old = impression(el, 'time', 'theirs')
    const pointer = (type: string, y: number) =>
      old.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: 0, clientY: y, button: 0 }), { pointerId: 1 }))
    pointer('pointerdown', 0)
    pointer('pointermove', -8)
    el.compare(ours, theirs)
    pointer('pointerup', -8)
    expect(el.stateOf('time')).toBe('doubled')
    // And the new conflict's own drag still works.
    const fresh = impression(el, 'time', 'theirs')
    const press = (type: string, y: number) =>
      fresh.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: 0, clientY: y, button: 0 }), { pointerId: 2 }))
    press('pointerdown', 0)
    press('pointermove', -8)
    press('pointerup', -8)
    expect(el.stateOf('time')).toBe('chosen')
  })

  it('a cancelled drag does not swallow the next press; a second pointer does not take the drag', () => {
    const el = mount()
    el.compare(ours, theirs)
    const theirsEl = impression(el, 'time', 'theirs')
    const oursEl = impression(el, 'time', 'ours')
    const pointer = (target: HTMLElement, type: string, id: number, y: number) =>
      target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: 0, clientY: y, button: 0 }), { pointerId: id }))
    pointer(theirsEl, 'pointerdown', 1, 0)
    pointer(theirsEl, 'pointermove', 1, -5)
    pointer(theirsEl, 'pointercancel', 1, -5)
    theirsEl.click() // Enter or Space after the cancelled drag
    expect(field('time').textContent).toBe('8 pm')
    el.restore('time')
    pointer(oursEl, 'pointerdown', 2, 0)
    pointer(theirsEl, 'pointerdown', 3, 0) // ignored: pointer 2 is dragging ours
    pointer(oursEl, 'pointermove', 2, 8)
    pointer(oursEl, 'pointerup', 2, 8)
    expect(el.stateOf('time')).toBe('chosen')
    expect(field('time').textContent).toBe('7 pm')
  })

  it('a window-ms past the timer limit is held to it, not fired at once', () => {
    vi.useFakeTimers()
    const el = mount(`window-ms="${2 ** 40}"`)
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('time', 'ours')
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
    vi.advanceTimersByTime(2 ** 31 - 1)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
  })

  it('a Ghost moved while focused starts its window again, and its commit focuses the field', async () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.compare(ours, theirs)
    el.choose('time', 'ours')
    impression(el, 'time', 'theirs').focus()
    document.body.append(el) // a move: focus is lost without a focusout
    await Promise.resolve()
    impression(el, 'time', 'theirs').focus()
    vi.advanceTimersByTime(5000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
    impression(el, 'time', 'theirs').blur()
    impression(el, 'time', 'theirs').focus()
    document.body.append(el)
    await Promise.resolve()
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
  })

  it('a committed Ghost that had focus hands it to its field, even one that is not focusable', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    el.compare(ours, theirs)
    el.choose('time', 'ours')
    const ghost = impression(el, 'time', 'theirs')
    ghost.focus()
    el.compare(ours, ours) // commits the pending Ghost
    expect(document.activeElement).toBe(field('time'))
  })

  it('a field keyed like an Object.prototype property opens with an empty side', () => {
    document.body.innerHTML = '<convey-palimpsest><p data-field="constructor">Alice</p></convey-palimpsest>'
    const el = document.querySelector('convey-palimpsest') as ConveyPalimpsestElement
    expect(el.compare({ label: 'A', values: { constructor: 'Alice' } }, { label: 'B', values: {} })).toEqual(['constructor'])
    expect(el.shadowRoot!.querySelector('.impression[data-side="theirs"] .text')!.textContent).toBe('')
  })

  it('reopening from a focused Ghost pulls the impressions apart again', () => {
    const el = mount()
    el.compare(ours, theirs)
    el.choose('time', 'ours')
    const ghost = impression(el, 'time', 'theirs')
    ghost.focus()
    ghost.click()
    expect(el.stateOf('time')).toBe('doubled')
    expect(el.shadowRoot!.querySelector('.layer[data-field="time"]')!.hasAttribute('data-separated')).toBe(true)
  })

  it('choosing while the other impression has focus holds the window on that Ghost', () => {
    vi.useFakeTimers()
    const el = mount('window-ms="1000"')
    const events = record(el)
    el.compare(ours, theirs)
    impression(el, 'time', 'theirs').focus()
    el.choose('time', 'ours')
    vi.advanceTimersByTime(5000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose'])
    impression(el, 'time', 'theirs').blur()
    vi.advanceTimersByTime(1000)
    expect(events.map((e) => e.type)).toEqual(['convey-palimpsest-choose', 'convey-commit'])
  })

  it('a field reused for another key is let go, and nothing is written to it', async () => {
    const el = mount()
    el.compare(ours, theirs)
    const reused = field('time')
    reused.dataset.field = 'note'
    reused.textContent = 'A note'
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(reused.style.visibility).toBe('')
    expect((el.shadowRoot!.querySelector('.layer[data-field="time"]') as HTMLElement).hidden).toBe(true)
    el.choose('time', 'theirs')
    expect(reused.textContent).toBe('A note')
    expect(el.stateOf('time')).toBe('doubled')
  })

  it('registers its five jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-palimpsest><p data-field="a">x</p></convey-palimpsest></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyPalimpsestJobs).toEqual(['separate', 'identify', 'confirm', 'report', 'locate'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
