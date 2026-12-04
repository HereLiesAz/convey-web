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

  it('registers its five jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-palimpsest><p data-field="a">x</p></convey-palimpsest></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyPalimpsestJobs).toEqual(['separate', 'identify', 'confirm', 'report', 'locate'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
