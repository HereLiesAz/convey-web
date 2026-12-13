import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/baton.js'
import {
  ConveyBatonElement,
  ConveyBatonJobs,
  ConveyBatonState,
  conveyBatonAnnouncement,
  conveyBatonInterpolatedRect,
  isConveyBatonDocked,
  type ConveyBatonItem,
  type ConveyBatonItemDetail,
} from '../src/baton.js'
import { ConveyAct } from '../src/act.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  vi.useRealTimers()
  ConveyMotionPolicy.clear('test')
  document.body.innerHTML = ''
})

const item = (over: Partial<ConveyBatonItem>): ConveyBatonItem => ({
  id: 'x',
  label: 'Export PDF',
  originKey: 'o',
  phase: 'in-place',
  progress: null,
  detail: null,
  ...over,
})

describe('ConveyBatonState (ConveyBatonTest)', () => {
  it('fast work completing in place creates no docked baton', () => {
    const state = new ConveyBatonState(1200)
    state.start('exp-1', 'Export PDF', 'export.btn')
    expect(state.item('exp-1')?.phase).toBe('in-place')
    expect(state.dockedItems).toEqual([])

    state.complete('exp-1', 'PDF ready')
    expect(state.item('exp-1')).toBeNull()
    expect(state.dockedItems).toEqual([])
  })

  it('handed-off work becomes a docked subject through done and dismiss', () => {
    const state = new ConveyBatonState()
    state.start('exp-2', 'Export PDF', 'export.btn')
    state.handoff('exp-2')
    expect(state.item('exp-2')?.phase).toBe('handing-off')
    expect(isConveyBatonDocked(state.item('exp-2')!)).toBe(false)

    state.finishHandoff('exp-2')
    expect(state.item('exp-2')?.phase).toBe('running')
    expect(isConveyBatonDocked(state.item('exp-2')!)).toBe(true)

    state.progress('exp-2', 0.6)
    expect(state.item('exp-2')?.progress).toBe(0.6)
    expect(conveyBatonAnnouncement(state.item('exp-2')!)).toBe('Export PDF running 60 percent')

    state.complete('exp-2', 'report.pdf')
    expect(state.item('exp-2')?.phase).toBe('done')
    expect(state.item('exp-2')?.progress).toBe(1)
    expect(conveyBatonAnnouncement(state.item('exp-2')!)).toBe('Export PDF finished: report.pdf. Press to open')

    state.dismiss('exp-2')
    expect(state.item('exp-2')).toBeNull()
  })

  it('failure holds the reason in place', () => {
    const state = new ConveyBatonState()
    state.start('sync-1', 'Sync', 'sync.btn')
    state.handoff('sync-1')
    state.finishHandoff('sync-1')
    state.fail('sync-1', 'Server unreachable')

    const failed = state.item('sync-1')!
    expect(failed.phase).toBe('failed')
    expect(failed.detail).toBe('Server unreachable')
    expect(conveyBatonAnnouncement(failed)).toBe('Sync failed: Server unreachable. Press to retry')
  })

  it('blank inputs are refused', () => {
    const state = new ConveyBatonState()
    expect(() => state.start('', 'Export', 'origin')).toThrow(ConveyViolationError)
    expect(() => state.start('id', '  ', 'origin')).toThrow(ConveyViolationError)
    expect(() => state.start('id', 'Export', '')).toThrow(ConveyViolationError)
    expect(() => new ConveyBatonState(-1)).toThrow(ConveyViolationError)
    expect(() => new ConveyBatonState(NaN)).toThrow(ConveyViolationError)
    state.start('id', 'Export', 'origin')
    expect(() => state.fail('id', ' ')).toThrow(ConveyViolationError)
  })

  it('its default hand-off delay is 1200 ms and Infinity is allowed', () => {
    expect(new ConveyBatonState().handoffAfterMillis).toBe(1200)
    expect(new ConveyBatonState(Infinity).handoffAfterMillis).toBe(Infinity)
    expect(new ConveyBatonState(0).handoffAfterMillis).toBe(0)
  })

  it('handoff only moves an in-place item, finishHandoff only a handing-off one', () => {
    const state = new ConveyBatonState()
    state.start('a', 'A', 'o')
    state.finishHandoff('a')
    expect(state.item('a')!.phase).toBe('in-place')
    state.handoff('a')
    state.handoff('a')
    expect(state.item('a')!.phase).toBe('handing-off')
    state.finishHandoff('a')
    state.handoff('a')
    expect(state.item('a')!.phase).toBe('running')
  })

  it('start replaces an item with the same id, keeps its place, trims the label and keeps the act id as detail', () => {
    const state = new ConveyBatonState()
    state.start('a', ' A ', 'o')
    state.start('b', 'B', 'o')
    const act = ConveyAct.send({ id: 'export.send', subject: 'report', to: 'inbox' })
    state.start('a', 'A2', 'o2', act)
    expect(state.items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(state.item('a')).toMatchObject({ label: 'A2', originKey: 'o2', phase: 'in-place', detail: 'export.send' })
    state.start('c', ' C ', 'o')
    expect(state.item('c')!.label).toBe('C')
  })

  it('progress clamps into 0..1 and null is indeterminate; unknown ids are ignored', () => {
    const state = new ConveyBatonState()
    state.start('a', 'A', 'o')
    state.progress('a', 4)
    expect(state.item('a')!.progress).toBe(1)
    state.progress('a', -1)
    expect(state.item('a')!.progress).toBe(0)
    state.progress('a', null)
    expect(state.item('a')!.progress).toBeNull()
    expect(() => state.progress('nope', 0.5)).not.toThrow()
    expect(() => state.complete('nope')).not.toThrow()
    expect(() => state.handoff('nope')).not.toThrow()
    expect(() => state.dismiss('nope')).not.toThrow()
  })

  it('complete after handoff clears an earlier detail when given none', () => {
    const state = new ConveyBatonState()
    state.start('a', 'A', 'o', { id: 'act-id' })
    state.handoff('a')
    state.complete('a')
    expect(state.item('a')).toMatchObject({ phase: 'done', progress: 1, detail: null })
  })

  it('fail trims the reason; items it hands out are copies that do not change under you', () => {
    const state = new ConveyBatonState()
    state.start('a', 'A', 'o')
    const before = state.item('a')!
    state.fail('a', '  boom  ')
    expect(before.phase).toBe('in-place')
    expect(state.item('a')!.detail).toBe('boom')
    ;(state.items as unknown as unknown[]).length = 0
    expect(state.items).toHaveLength(1)
  })

  it('listeners hear real changes only', () => {
    const state = new ConveyBatonState()
    let n = 0
    state.subscribe(() => n++)
    state.handoff('nope')
    state.dismiss('nope')
    expect(n).toBe(0)
    state.start('a', 'A', 'o')
    state.finishHandoff('a')
    expect(n).toBe(1)
    state.handoff('a')
    expect(n).toBe(2)
  })
})

describe('conveyBatonInterpolatedRect (ConveyBatonTest.interpolatedRectTracksOriginToDock)', () => {
  const origin = { left: 10, top: 20, right: 110, bottom: 60 }
  const dock = { left: 210, top: 220, right: 310, bottom: 260 }

  it('tracks origin to dock', () => {
    expect(conveyBatonInterpolatedRect(origin, dock, 0)).toEqual(origin)
    expect(conveyBatonInterpolatedRect(origin, dock, 1)).toEqual(dock)
    expect(conveyBatonInterpolatedRect(origin, dock, 0.5)).toEqual({ left: 110, top: 120, right: 210, bottom: 160 })
  })

  it('clamps t into 0..1', () => {
    expect(conveyBatonInterpolatedRect(origin, dock, -3)).toEqual(origin)
    expect(conveyBatonInterpolatedRect(origin, dock, 9)).toEqual(dock)
    expect(conveyBatonInterpolatedRect(origin, dock, NaN)).toEqual(origin)
  })
})

describe('conveyBatonAnnouncement', () => {
  it('says each phase in Kotlin\'s words', () => {
    expect(conveyBatonAnnouncement(item({ phase: 'in-place' }))).toBe('Export PDF working')
    expect(conveyBatonAnnouncement(item({ phase: 'handing-off' }))).toBe('Export PDF moved to active work')
    expect(conveyBatonAnnouncement(item({ phase: 'running' }))).toBe('Export PDF running')
    expect(conveyBatonAnnouncement(item({ phase: 'done' }))).toBe('Export PDF finished. Press to open')
    expect(conveyBatonAnnouncement(item({ phase: 'done', detail: '   ' }))).toBe('Export PDF finished. Press to open')
    expect(conveyBatonAnnouncement(item({ phase: 'failed' }))).toBe('Export PDF failed. Press to retry')
  })

  it('truncates the percent from a 32-bit float product, as Kotlin does', () => {
    const pct = (p: number) => conveyBatonAnnouncement(item({ phase: 'running', progress: p }))
    expect(pct(0)).toBe('Export PDF running 0 percent')
    expect(pct(1)).toBe('Export PDF running 100 percent')
    expect(pct(0.6)).toBe('Export PDF running 60 percent')
    // A double gives 28 and 56 here; Kotlin's Float gives 29 and 57.
    expect(Math.trunc(0.29 * 100)).toBe(28)
    expect(Math.trunc(0.57 * 100)).toBe(56)
    expect(pct(0.29)).toBe('Export PDF running 29 percent')
    expect(pct(0.57)).toBe('Export PDF running 57 percent')
    expect(pct(0.999)).toBe('Export PDF running 99 percent')
    expect(pct(7)).toBe('Export PDF running 100 percent')
  })
})

describe('ConveyBatonJobs', () => {
  it('are the seven Kotlin names', () => {
    expect([...ConveyBatonJobs].sort()).toEqual(['confirm', 'identify', 'interrupt', 'invite', 'progress', 'receive', 'report'])
  })
})

function mount(attrs = ''): ConveyBatonElement {
  document.body.innerHTML = `<convey-baton ${attrs}><button id="go">Export</button></convey-baton>`
  return document.querySelector('convey-baton') as ConveyBatonElement
}
const pills = (el: ConveyBatonElement) => [...el.shadowRoot!.querySelectorAll('.pill')] as HTMLButtonElement[]
const status = (el: ConveyBatonElement) => el.shadowRoot!.querySelector('[role=status]')!.textContent

describe('<convey-baton>', () => {
  beforeEach(() => {
    // Nothing flies in jsdom; at rest a handed-off item docks at once, which is what is checked here.
    ConveyMotionPolicy.set('test', 'rest')
  })

  it('work that finishes before the delay settles in place and never docks', () => {
    vi.useFakeTimers()
    const el = mount()
    el.state.start('a', 'Export PDF', 'export.btn')
    expect(status(el)).toBe('Export PDF working')
    vi.advanceTimersByTime(1199)
    el.state.complete('a', 'done')
    vi.advanceTimersByTime(5000)
    expect(pills(el)).toHaveLength(0)
    expect(el.state.items).toEqual([])
    expect(status(el)).toBe('')
  })

  it('work that outlives the delay hands off by itself and docks as a running pill', () => {
    vi.useFakeTimers()
    const el = mount()
    el.state.start('a', 'Export PDF', 'export.btn')
    vi.advanceTimersByTime(1200)
    expect(el.state.item('a')!.phase).toBe('running')
    expect(pills(el)).toHaveLength(1)
    expect(pills(el)[0]!.getAttribute('aria-label')).toBe('Export PDF running')
    expect(pills(el)[0]!.getAttribute('aria-description')).toBe('in progress')
    const yieldEl = el.shadowRoot!.querySelector('convey-yield')!
    expect(yieldEl.getAttribute('state')).toBe('indeterminate')

    el.state.progress('a', 0.6)
    expect(pills(el)[0]!.getAttribute('aria-label')).toBe('Export PDF running 60 percent')
    expect(yieldEl.getAttribute('state')).toBe('determinate')
    expect(yieldEl.getAttribute('progress')).toBe('0.6')
    expect(status(el)).toBe('Export PDF running 60 percent')
  })

  it('handoff-after-ms sets the delay; "none" waits for an explicit handoff', () => {
    vi.useFakeTimers()
    const quick = mount('handoff-after-ms="100"')
    quick.state.start('a', 'A', 'o')
    vi.advanceTimersByTime(100)
    expect(quick.state.item('a')!.phase).toBe('running')

    const manual = mount('handoff-after-ms="none"')
    manual.state.start('a', 'A', 'o')
    vi.advanceTimersByTime(10 * 60_000)
    expect(manual.state.item('a')!.phase).toBe('in-place')
    manual.state.handoff('a')
    expect(manual.state.item('a')!.phase).toBe('running')
  })

  it('a delay past what a timer can keep means never, not at once', () => {
    vi.useFakeTimers()
    const el = mount()
    el.state = new ConveyBatonState(2 ** 40)
    el.state.start('a', 'A', 'o')
    vi.advanceTimersByTime(60_000)
    expect(el.state.item('a')!.phase).toBe('in-place')
  })

  it('done: the pill says what finished; pressing opens it and dismisses it', () => {
    const el = mount()
    const opened: ConveyBatonItemDetail[] = []
    el.addEventListener('convey-baton-open', (e) => opened.push((e as CustomEvent<ConveyBatonItemDetail>).detail))
    el.state.start('a', 'Export PDF', 'o')
    el.state.handoff('a')
    el.state.complete('a', 'report.pdf')
    expect(pills(el)[0]!.textContent).toBe('report.pdf')
    expect(pills(el)[0]!.getAttribute('aria-label')).toBe('Export PDF finished: report.pdf. Press to open')
    expect(pills(el)[0]!.getAttribute('aria-description')).toBe('finished')
    pills(el)[0]!.click()
    expect(opened.map((o) => o.item.id)).toEqual(['a'])
    expect(opened[0]!.item.detail).toBe('report.pdf')
    expect(el.state.item('a')).toBeNull()
    expect(pills(el)).toHaveLength(0)
  })

  it('failed: the pill holds the reason; pressing asks to retry and keeps it', () => {
    const el = mount()
    let retried = 0
    el.addEventListener('convey-baton-retry', () => retried++)
    el.state.start('a', 'Sync', 'o')
    el.state.handoff('a')
    el.state.fail('a', 'Server unreachable')
    expect(pills(el)[0]!.getAttribute('aria-label')).toBe('Sync failed: Server unreachable. Press to retry')
    expect(pills(el)[0]!.querySelector('.reason')!.textContent).toBe('Server unreachable')
    pills(el)[0]!.click()
    expect(retried).toBe(1)
    expect(el.state.item('a')!.phase).toBe('failed')
  })

  it('running: a press cancels only when the host is cancellable', () => {
    const el = mount()
    let cancelled = 0
    el.addEventListener('convey-baton-cancel', () => cancelled++)
    el.state.start('a', 'A', 'o')
    el.state.handoff('a')
    pills(el)[0]!.click()
    expect(cancelled).toBe(0)
    el.setAttribute('cancellable', '')
    pills(el)[0]!.click()
    expect(cancelled).toBe(1)
  })

  it('keeps the dock in start order and removes a dismissed pill', () => {
    const el = mount()
    for (const id of ['a', 'b', 'c']) {
      el.state.start(id, id.toUpperCase(), 'o')
      el.state.handoff(id)
    }
    expect(pills(el).map((p) => p.textContent)).toEqual(['A', 'B', 'C'])
    el.state.dismiss('b')
    expect(pills(el).map((p) => p.textContent)).toEqual(['A', 'C'])
  })

  it('announces the latest item in a polite live region', () => {
    const el = mount()
    const region = el.shadowRoot!.querySelector('[role=status]')!
    expect(region.getAttribute('aria-live')).toBe('polite')
    el.state.start('a', 'A', 'o')
    el.state.start('b', 'B', 'o')
    expect(region.textContent).toBe('B working')
    el.state.dismiss('b')
    expect(region.textContent).toBe('A working')
  })

  it('with no recorded origin a handed-off item still waits the flight before it docks', () => {
    ConveyMotionPolicy.clear('test')
    ConveyMotionPolicy.set('test', 'full')
    vi.useFakeTimers()
    const el = mount('handoff-after-ms="none"')
    el.state.start('a', 'A', 'missing.key')
    el.state.handoff('a')
    // jsdom has no Web Animations: nothing to draw, so the capsule is skipped but the time is kept.
    expect(el.state.item('a')!.phase).toBe('handing-off')
    expect(el.shadowRoot!.querySelector('.dock')!.hasAttribute('data-landing')).toBe(true)
    vi.advanceTimersByTime(5000)
    expect(el.state.item('a')!.phase).toBe('running')
    expect(el.shadowRoot!.querySelector('.dock')!.hasAttribute('data-landing')).toBe(false)
  })

  it('a policy change to rest docks a flight at once', () => {
    ConveyMotionPolicy.clear('test')
    ConveyMotionPolicy.set('test', 'full')
    vi.useFakeTimers()
    const el = mount('handoff-after-ms="none"')
    el.state.start('a', 'A', 'missing.key')
    el.state.handoff('a')
    expect(el.state.item('a')!.phase).toBe('handing-off')
    ConveyMotionPolicy.set('test', 'rest')
    expect(el.state.item('a')!.phase).toBe('running')
  })

  it('an item that is dismissed mid-flight never docks', () => {
    ConveyMotionPolicy.clear('test')
    ConveyMotionPolicy.set('test', 'full')
    vi.useFakeTimers()
    const el = mount('handoff-after-ms="none"')
    el.state.start('a', 'A', 'missing.key')
    el.state.handoff('a')
    el.state.dismiss('a')
    vi.advanceTimersByTime(5000)
    expect(el.state.item('a')).toBeNull()
    expect(pills(el)).toHaveLength(0)
  })

  it('a new delay keeps what the host holds', () => {
    const el = mount('handoff-after-ms="none"')
    el.state.start('a', 'A', 'o')
    el.state.handoff('a')
    el.state.progress('a', 0.5)
    el.setAttribute('handoff-after-ms', '50')
    expect(el.state.handoffAfterMillis).toBe(50)
    expect(el.state.item('a')).toMatchObject({ phase: 'running', progress: 0.5 })
    expect(pills(el)).toHaveLength(1)
  })

  it('registers its seven jobs with the surface', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const el = document.createElement('convey-baton')
    system.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(ConveyBatonJobs))
  })
})
