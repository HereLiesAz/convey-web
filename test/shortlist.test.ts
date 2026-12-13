import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/shortlist.js'
import {
  ConveyShortlistState,
  shortlistDescription,
  ConveyShortlistJobs,
  SHORTLIST_GHOST_WINDOW_MS,
  type ConveyShortlistElement,
} from '../src/shortlist.js'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const item = (id: string, label = `Option ${id.toUpperCase()}`) => ({ id, label, value: id })

describe('ConveyShortlistState (convey shortlistConvergesToWinnerWithGhostReversal)', () => {
  it('converges to a winner with a Ghost reversal', () => {
    const state = new ConveyShortlistState<string>()
    state.add(item('a'))
    state.add(item('b'))
    expect(state.winner).toBeNull()
    expect(state.knockOut('a')).toBe(true)
    expect(state.winner?.id).toBe('b')
    expect(state.ghostItems.map((g) => g.id)).toEqual(['a'])
    expect(state.restoreGhost('a')).toBe(true)
    expect(state.winner).toBeNull()
    expect(state.activeItems).toHaveLength(2)
  })

  it('knockOut and restoreGhost report whether anything happened', () => {
    const state = new ConveyShortlistState<string>()
    state.add(item('a'))
    expect(state.knockOut('zzz')).toBe(false)
    expect(state.restoreGhost('a')).toBe(false)
  })

  it('adding an existing id does not duplicate it, and adding a Ghosted id drops the Ghost', () => {
    const state = new ConveyShortlistState<string>()
    state.add(item('a'))
    state.add(item('a'))
    expect(state.activeItems).toHaveLength(1)
    state.knockOut('a')
    state.add(item('a'))
    expect(state.ghostItems).toHaveLength(0)
    expect(state.activeItems.map((a) => a.id)).toEqual(['a'])
  })

  it('restores a Ghost at the end of the pool, and expireGhost lets it go', () => {
    const state = new ConveyShortlistState<string>()
    state.add(item('a'))
    state.add(item('b'))
    state.knockOut('a')
    state.restoreGhost('a')
    expect(state.activeItems.map((a) => a.id)).toEqual(['b', 'a'])
    state.knockOut('b')
    state.expireGhost('b')
    expect(state.ghostItems).toHaveLength(0)
  })

  it('defaults the Ghost window to 10 s', () => {
    expect(new ConveyShortlistState().ghostWindowMillis).toBe(10_000)
    expect(SHORTLIST_GHOST_WINDOW_MS).toBe(10_000)
  })

  it('describes itself as convey does', () => {
    expect(shortlistDescription(3, null)).toBe('Shortlist with 3 candidates')
    expect(shortlistDescription(1, 'Option B')).toBe('Converged on Option B')
    expect(ConveyShortlistJobs).toHaveLength(6)
  })
})

describe('<convey-shortlist>', () => {
  const mount = (attrs = '') => {
    document.body.innerHTML = `<convey-system><convey-shortlist ${attrs}></convey-shortlist></convey-system>`
    return document.querySelector('convey-shortlist') as ConveyShortlistElement<string>
  }
  const buttons = (el: ConveyShortlistElement<string>) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]
  const status = (el: ConveyShortlistElement<string>) => el.shadowRoot!.querySelector('.status')!.textContent

  it('is empty (hidden) until it holds something', () => {
    const el = mount()
    expect(el.hasAttribute('empty')).toBe(true)
    el.state.add(item('a'))
    expect(el.hasAttribute('empty')).toBe(false)
  })

  it('labels, names and announces candidates, then crowns the last one', () => {
    const el = mount()
    el.state.add(item('a'))
    el.state.add(item('b'))
    expect(buttons(el).map((b) => b.textContent)).toEqual(['Option A ×', 'Option B ×'])
    expect(buttons(el)[0]!.getAttribute('aria-label')).toBe('Option A. Press to remove from shortlist')
    expect(status(el)).toBe('Shortlist with 2 candidates')
    const events: unknown[] = []
    el.addEventListener('convey-shortlist-change', (e) => events.push((e as CustomEvent).detail.winner?.id ?? null))
    buttons(el)[0]!.click()
    expect(buttons(el).map((b) => b.textContent)).toEqual(['Option B ★', 'Undo Option A'])
    expect(buttons(el)[1]!.getAttribute('aria-label')).toBe('Restore Option A to shortlist')
    expect(status(el)).toBe('Converged on Option B')
    expect(events).toEqual(['b'])
  })

  it('restores a Ghost when its Undo is pressed, and moves focus along', () => {
    const el = mount()
    document.body.append(el)
    el.state.add(item('a'))
    el.state.add(item('b'))
    buttons(el)[0]!.click()
    expect(el.shadowRoot!.activeElement?.textContent).toBe('Undo Option A')
    buttons(el)[1]!.click()
    expect(buttons(el).map((b) => b.textContent)).toEqual(['Option B ×', 'Option A ×'])
    expect(el.shadowRoot!.activeElement?.textContent).toBe('Option A ×')
  })

  it('lets a Ghost go after its window, and not while its button holds focus', () => {
    vi.useFakeTimers()
    const el = mount('ghost-window-ms="5000"')
    el.state.add(item('a'))
    el.state.add(item('b'))
    el.state.knockOut('a')
    vi.advanceTimersByTime(4999)
    expect(el.state.ghostItems).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(el.state.ghostItems).toHaveLength(0)

    el.state.knockOut('b')
    const undo = buttons(el).find((b) => b.dataset.kind === 'ghost')!
    undo.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    vi.advanceTimersByTime(60_000)
    expect(el.state.ghostItems).toHaveLength(1)
    undo.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }))
    vi.advanceTimersByTime(5000)
    expect(el.state.ghostItems).toHaveLength(0)
  })

  it('uses a state it is given', () => {
    const el = mount()
    const shared = new ConveyShortlistState<string>(1000)
    shared.add(item('x'))
    el.state = shared
    expect(buttons(el)).toHaveLength(1)
  })
})
