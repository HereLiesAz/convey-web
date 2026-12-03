import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/shoal.js'
import '../src/offer.js'
import '../src/system.js'
import {
  ConveyShoalElement,
  ConveyShoalJobs,
  ghostThickness,
  shoalLean,
  type ConveyShoalCommitDetail,
  type ConveyShoalSelectDetail,
} from '../src/shoal.js'
import { ConveyAct } from '../src/act.js'
import type { ConveyOfferInvokeDetail } from '../src/offer.js'
import type { ConveySystemElement } from '../src/system.js'

describe('shoalLean', () => {
  const row = (y: number) => ({ x: 0, y, width: 200, height: 40 })

  it('a selection of one has nothing to lean toward', () => {
    expect(shoalLean([row(0)])).toEqual([{ dx: 0, dy: 0, tilt: 0 }])
    expect(shoalLean([])).toEqual([])
  })

  it('stacked rows gather vertically toward their centroid, without tilt', () => {
    const [a, b] = shoalLean([row(0), row(48)])
    expect(a!.dy).toBeCloseTo(4.8) // 20% of 24px
    expect(b!.dy).toBeCloseTo(-4.8)
    expect(a!.dx).toBeCloseTo(0)
    expect(a!.tilt).toBeCloseTo(0)
  })

  it('never moves more than max, however far apart', () => {
    const [a, b] = shoalLean([row(0), row(1000)])
    expect(a!.dy).toBeCloseTo(10)
    expect(b!.dy).toBeCloseTo(-10)
  })

  it('items side by side tilt toward the mass, the left one clockwise', () => {
    const left = { x: 0, y: 0, width: 100, height: 100 }
    const right = { x: 300, y: 0, width: 100, height: 100 }
    const [l, r] = shoalLean([left, right])
    expect(l!.dx).toBeCloseTo(10)
    expect(l!.tilt).toBeCloseTo(1.5)
    expect(r!.dx).toBeCloseTo(-10)
    expect(r!.tilt).toBeCloseTo(-1.5)
  })

  it('the middle of three in a line stays where it is; the outer two come in', () => {
    const leans = shoalLean([row(0), row(48), row(96)])
    expect(leans[1]).toEqual({ dx: 0, dy: 0, tilt: 0 })
    expect(leans[0]!.dy).toBeGreaterThan(0)
    expect(leans[2]!.dy).toBeLessThan(0)
  })

  it('takes its pull, max and tilt as options', () => {
    const [a] = shoalLean([row(0), row(48)], { pull: 0.5, max: 100 })
    expect(a!.dy).toBeCloseTo(12)
  })
})

describe('ghostThickness', () => {
  it('is the single residue height for one item and grows one stratum per further item', () => {
    expect(ghostThickness(1)).toBe(40)
    expect(ghostThickness(2)).toBe(44)
    expect(ghostThickness(5)).toBe(56)
  })

  it('is capped, so a large batch does not push the page away', () => {
    expect(ghostThickness(16)).toBe(100)
    expect(ghostThickness(500)).toBe(100)
  })

  it('treats nonsense counts as one, and takes its scale as options', () => {
    expect(ghostThickness(0)).toBe(40)
    expect(ghostThickness(Number.NaN)).toBe(40)
    expect(ghostThickness(3, { base: 10, step: 2, maxStrata: 1 })).toBe(12)
  })
})

function mount(selected = ''): ConveyShoalElement {
  document.body.innerHTML = `
    <convey-shoal label="Messages"${selected ? ` selected="${selected}"` : ''}>
      <div data-id="a">Lunch?</div>
      <div data-id="b"><a href="#b" id="link-b">Invoice 41</a></div>
      <div data-id="c">Standup notes</div>
      <div data-id="d">Flight</div>
      <convey-offer slot="acts" purpose="Delete selected"><span slot="invite">Delete</span></convey-offer>
    </convey-shoal>`
  return document.querySelector('convey-shoal') as ConveyShoalElement
}

const item = (id: string) => document.querySelector(`[data-id="${id}"]`) as HTMLElement

/** Records convey-select and, like a controlled caller, writes the selection back. */
function control(shoal: ConveyShoalElement, writeBack = true): ConveyShoalSelectDetail[] {
  const seen: ConveyShoalSelectDetail[] = []
  shoal.addEventListener('convey-select', (e) => {
    const detail = (e as CustomEvent<ConveyShoalSelectDetail>).detail
    seen.push(detail)
    if (writeBack) shoal.selected = detail.selected
  })
  return seen
}

const key = (el: Element, k: string, init: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }))

describe('<convey-shoal> semantics', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('is a multi-select listbox of options, named by label, with a roving tab stop', () => {
    const shoal = mount('b')
    const listbox = shoal.shadowRoot!.querySelector('[role="listbox"]')!
    expect(listbox.getAttribute('aria-multiselectable')).toBe('true')
    expect(listbox.getAttribute('aria-label')).toBe('Messages')
    for (const id of ['a', 'b', 'c', 'd']) expect(item(id).getAttribute('role')).toBe('option')
    expect(item('b').getAttribute('aria-selected')).toBe('true')
    expect(item('a').getAttribute('aria-selected')).toBe('false')
    expect(['a', 'b', 'c', 'd'].map((id) => item(id).getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1'])
    // The shared act is not an option.
    expect(shoal.querySelector('convey-offer')!.hasAttribute('role')).toBe(false)
  })

  it('selected is a property and a space-separated attribute; the setter rewrites the attribute', () => {
    const shoal = mount()
    expect(shoal.selected).toEqual([])
    shoal.selected = ['c', 'a', 'c']
    expect(shoal.getAttribute('selected')).toBe('c a')
    expect(item('a').getAttribute('aria-selected')).toBe('true')
    shoal.selected = []
    expect(shoal.hasAttribute('selected')).toBe(false)
  })

  it('registers its jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-shoal><div data-id="a">a</div></convey-shoal></convey-system>'
    expect(ConveyShoalJobs).toEqual(['group', 'identify', 'invite', 'report', 'receive'])
    expect((document.querySelector('convey-system') as ConveySystemElement).employmentRegistry.underEmployedCount).toBe(0)
  })
})

describe('<convey-shoal> selection gestures (controlled)', () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('a plain click with nothing selected belongs to the item', () => {
    const shoal = mount()
    const seen = control(shoal)
    const own = vi.fn()
    item('a').addEventListener('click', own)
    item('a').click()
    expect(seen).toEqual([])
    expect(own).toHaveBeenCalledTimes(1)
  })

  it('Ctrl- or Cmd-click starts a selection without reaching the item', () => {
    const shoal = mount()
    const seen = control(shoal)
    const own = vi.fn()
    item('b').addEventListener('click', own)
    item('b').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
    expect(seen.at(-1)).toEqual({ selected: ['b'], reason: 'toggle', id: 'b' })
    item('c').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }))
    expect(seen.at(-1)!.selected).toEqual(['b', 'c'])
    expect(own).not.toHaveBeenCalled()
  })

  it('once selecting, a plain click toggles and does not follow the item\'s link', () => {
    const shoal = mount('a')
    const seen = control(shoal)
    const link = document.getElementById('link-b')!
    const navigated = vi.fn()
    link.addEventListener('click', navigated)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    expect(navigated).not.toHaveBeenCalled()
    expect(seen.at(-1)!.selected).toEqual(['a', 'b'])
    item('a').click()
    expect(seen.at(-1)!.selected).toEqual(['b'])
  })

  it('Shift-click extends from the last item touched', () => {
    const shoal = mount()
    const seen = control(shoal)
    item('a').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
    item('c').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    expect(seen.at(-1)).toEqual({ selected: ['a', 'b', 'c'], reason: 'range', id: 'c' })
  })

  it('a long press starts a selection, and its release click does not toggle it straight back', () => {
    vi.useFakeTimers()
    const shoal = mount()
    const seen = control(shoal)
    item('c').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, button: 0 }))
    vi.advanceTimersByTime(599)
    expect(seen).toEqual([])
    vi.advanceTimersByTime(1)
    expect(seen.at(-1)).toEqual({ selected: ['c'], reason: 'toggle', id: 'c' })
    item('c').dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    item('c').click()
    expect(seen).toHaveLength(1)
    expect(shoal.selected).toEqual(['c'])
  })

  it('a press that wanders is a drag, not a long press', () => {
    vi.useFakeTimers()
    const shoal = mount()
    const seen = control(shoal)
    item('c').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, button: 0 }))
    item('c').dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 30, clientY: 10 }))
    vi.advanceTimersByTime(1000)
    expect(seen).toEqual([])
  })

  it('changes nothing itself: without a write-back the selection stays as the caller left it', () => {
    const shoal = mount('a')
    const seen = control(shoal, false)
    item('b').click()
    expect(seen.at(-1)!.selected).toEqual(['a', 'b'])
    expect(shoal.selected).toEqual(['a'])
    expect(item('b').getAttribute('aria-selected')).toBe('false')
  })

  it('Space toggles, arrows rove, Shift+Arrow extends, Escape clears, Ctrl+A selects all', () => {
    const shoal = mount()
    const seen = control(shoal)
    item('a').focus()
    key(item('a'), ' ')
    expect(shoal.selected).toEqual(['a'])
    key(item('a'), 'ArrowDown')
    expect(document.activeElement).toBe(item('b'))
    expect(item('b').getAttribute('tabindex')).toBe('0')
    expect(item('a').getAttribute('tabindex')).toBe('-1')
    expect(shoal.selected).toEqual(['a'])
    key(item('b'), 'ArrowDown', { shiftKey: true })
    expect(document.activeElement).toBe(item('c'))
    expect(shoal.selected).toEqual(['a', 'b', 'c'])
    key(item('c'), 'Escape')
    expect(seen.at(-1)!.reason).toBe('clear')
    expect(shoal.selected).toEqual([])
    key(item('c'), 'a', { ctrlKey: true })
    expect(shoal.selected).toEqual(['a', 'b', 'c', 'd'])
    key(item('c'), 'End')
    expect(document.activeElement).toBe(item('d'))
    key(item('d'), 'Home')
    expect(document.activeElement).toBe(item('a'))
  })

  it('announces how many are selected', () => {
    const shoal = mount()
    control(shoal)
    const status = shoal.shadowRoot!.querySelector('.status')!
    expect(status.textContent).toBe('')
    shoal.selected = ['a', 'b']
    expect(status.textContent).toBe('2 selected')
    shoal.selected = []
    expect(status.textContent).toBe('None selected')
  })

  it('shared acts exist only while something is selected', () => {
    const shoal = mount()
    const acts = shoal.shadowRoot!.querySelector('.acts') as HTMLElement
    expect(acts.style.display).not.toBe('block')
    shoal.selected = ['b']
    expect(acts.style.display).toBe('block')
    shoal.selected = []
    expect(acts.style.display).toBe('none')
  })
})

describe('<convey-shoal> bulk destroy: one Ghost for the batch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const bulkDelete = () =>
    ConveyAct.destroy({
      id: 'messages.delete',
      subject: 'selection',
      target: 'inbox',
      scope: 'collection',
      inverse: ConveyAct.create({ id: 'messages.restore', subject: 'selection', into: 'inbox' }),
    })

  function wire(shoal: ConveyShoalElement) {
    const offer = shoal.querySelector('convey-offer') as HTMLElement & { act: ConveyAct | null }
    offer.act = bulkDelete()
    const invoked: ConveyOfferInvokeDetail[] = []
    offer.addEventListener('convey-invoke', (e) => {
      const detail = (e as CustomEvent<ConveyOfferInvokeDetail>).detail
      invoked.push(detail)
      const host = detail.reversal as ConveyShoalElement
      host.state.destroy(host.item)
    })
    const commits: ConveyShoalCommitDetail[] = []
    shoal.addEventListener('convey-commit', (e) => commits.push((e as CustomEvent<ConveyShoalCommitDetail>).detail))
    const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
    return { offer, invoked, commits, press: () => box.click() }
  }

  const ghostOf = (shoal: ConveyShoalElement) => shoal.shadowRoot!.querySelector('.ghost') as HTMLElement

  it('an offered reversible destroy finds the shoal as its reversal and takes its window from the scope', () => {
    const shoal = mount('b c')
    control(shoal)
    const { invoked, press } = wire(shoal)
    expect(shoal.getAttribute('window-ms')).toBe('30000')
    press()
    expect(invoked[0]!.reversal).toBe(shoal)
  })

  it('collapses the whole selection into one Ghost where the first item was, as thick as the count', () => {
    const shoal = mount('b c d')
    const seen = control(shoal)
    const { press } = wire(shoal)
    press()
    const ghost = ghostOf(shoal)
    expect(ghost.style.display).toBe('flex')
    expect(ghost.style.height).toBe(`${ghostThickness(3)}px`)
    expect(ghost.getAttribute('aria-label')).toBe('Restore 3 items')
    expect(ghost.dataset.count).toBe('3')
    for (const id of ['b', 'c', 'd']) expect(item(id).hasAttribute('data-convey-ghosted')).toBe(true)
    expect(item('a').hasAttribute('data-convey-ghosted')).toBe(false)
    // Placed by order: items before the batch stay ahead of the Ghost (order 1), the rest after it.
    expect(item('a').style.order).toBe('')
    expect(item('b').style.order).toBe('2')
    // The destroyed items leave the selection, so the shared acts go with it.
    expect(seen.at(-1)).toEqual({ selected: [], reason: 'destroy' })
    expect(shoal.selected).toEqual([])
    expect(shoal.shadowRoot!.querySelector('.status')!.textContent).toBe('3 removed. Undo available.')
  })

  it('restoring brings every item back, selected again; no commit fires', () => {
    const shoal = mount('a c')
    const seen = control(shoal)
    const { press, commits } = wire(shoal)
    press()
    ghostOf(shoal).click()
    expect(ghostOf(shoal).style.display).toBe('none')
    for (const id of ['a', 'c']) expect(item(id).hasAttribute('data-convey-ghosted')).toBe(false)
    expect(seen.at(-1)).toEqual({ selected: ['a', 'c'], reason: 'restore' })
    expect(shoal.selected).toEqual(['a', 'c'])
    vi.advanceTimersByTime(60_000)
    expect(commits).toEqual([])
  })

  it('Enter on the Ghost restores, and focus returns to the first restored item', () => {
    const shoal = mount('b c')
    control(shoal)
    const { press } = wire(shoal)
    press()
    const ghost = ghostOf(shoal)
    ghost.focus()
    key(ghost, 'Enter')
    expect(item('b').hasAttribute('data-convey-ghosted')).toBe(false)
    expect(document.activeElement).toBe(item('b'))
  })

  it('letting the window pass commits once, with the ids; the items stay gone for the caller to remove', () => {
    const shoal = mount('a b')
    control(shoal)
    const { press, commits } = wire(shoal)
    press()
    vi.advanceTimersByTime(29_999)
    expect(commits).toEqual([])
    vi.advanceTimersByTime(1)
    expect(commits).toEqual([{ ids: ['a', 'b'] }])
    expect(ghostOf(shoal).style.display).toBe('none')
    expect(item('a').hasAttribute('data-convey-ghosted')).toBe(true)
    expect(item('a').style.order).toBe('')
  })

  it('the window holds while the Ghost has focus', () => {
    const shoal = mount('a')
    control(shoal)
    const { press, commits } = wire(shoal)
    press()
    ghostOf(shoal).dispatchEvent(new FocusEvent('focusin'))
    vi.advanceTimersByTime(120_000)
    expect(commits).toEqual([])
    ghostOf(shoal).dispatchEvent(new FocusEvent('focusout'))
    vi.advanceTimersByTime(30_000)
    expect(commits).toHaveLength(1)
  })

  it('a second batch commits the first', () => {
    const shoal = mount('a')
    control(shoal)
    const { press, commits } = wire(shoal)
    press()
    shoal.selected = ['c', 'd']
    press()
    expect(commits).toEqual([{ ids: ['a'] }])
    expect(ghostOf(shoal).dataset.count).toBe('2')
  })

  it('leaving the page commits a pending batch', async () => {
    const shoal = mount('a')
    control(shoal)
    const { press, commits } = wire(shoal)
    press()
    shoal.remove()
    await Promise.resolve()
    expect(commits).toEqual([{ ids: ['a'] }])
  })

  it('an offer inside an item\'s own <convey-reversal> still finds that reversal, not the shoal', () => {
    document.body.innerHTML = `
      <convey-shoal>
        <convey-reversal data-id="a" id="r"><div slot="content"><convey-offer id="o"><span slot="invite">x</span></convey-offer></div></convey-reversal>
      </convey-shoal>`
    const offer = document.getElementById('o') as HTMLElement & { act: ConveyAct | null }
    offer.act = ConveyAct.destroy({
      id: 'm.delete',
      subject: 'm',
      target: 'inbox',
      inverse: ConveyAct.create({ id: 'm.restore', subject: 'm', into: 'inbox' }),
    })
    let detail: ConveyOfferInvokeDetail | undefined
    offer.addEventListener('convey-invoke', (e) => (detail = (e as CustomEvent<ConveyOfferInvokeDetail>).detail))
    ;(offer.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(detail!.reversal).toBe(document.getElementById('r'))
  })

  it('a selection set before upgrade reaches the accessor', () => {
    const el = document.createElement('x-shoal-before-upgrade')
    el.innerHTML = '<div data-id="a">a</div><div data-id="b">b</div>'
    ;(el as unknown as { selected: string[] }).selected = ['b']
    document.body.append(el)
    customElements.define('x-shoal-before-upgrade', class extends ConveyShoalElement {})
    expect(Object.prototype.hasOwnProperty.call(el, 'selected')).toBe(false)
    expect(el.getAttribute('selected')).toBe('b')
    expect(el.querySelector('[data-id="b"]')!.getAttribute('aria-selected')).toBe('true')
  })
})
