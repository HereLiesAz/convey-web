import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import {
  conveyTabBlocked,
  tabPress,
  tabsBlockedTarget,
  tabsClampSelected,
  tabsIndicatorLeanDp,
  tabsLeanDirection,
  tabsPanelLeanDp,
  tabsVisiblePanels,
  tabsWhy,
  type ConveyTabItem,
  type ConveyTabsElement,
} from '../src/tabs.js'
import { ConveyState, ConveyStates } from '../src/state.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'

const flush = () => new Promise<void>((r) => setTimeout(r, 0))

afterEach(() => {
  document.body.innerHTML = ''
})

// convey's ConveyTabsTest, ported case for case.

const tabs: ConveyTabItem[] = [
  { label: 'Sketches' },
  { label: 'Walls', badge: '4' },
  { label: 'Archive', blockedReason: 'Needs a Pro studio to open' },
]

describe('the tab logic (convey: ConveyTabsTest)', () => {
  it('a tab is blocked exactly when it has a reason', () => {
    expect(tabs.map(conveyTabBlocked)).toEqual([false, false, true])
  })

  it('pressing an available unselected tab selects it', () => {
    expect(tabPress(tabs, 1, 0)).toEqual({ kind: 'select', index: 1 })
  })

  it('pressing the selected tab does nothing', () => {
    expect(tabPress(tabs, 0, 0)).toEqual({ kind: 'ignore' })
  })

  it('pressing a blocked tab refuses and never selects', () => {
    expect(tabPress(tabs, 2, 0)).toEqual({ kind: 'refuse', index: 2 })
    // Even when it is the selected one: a blocked tab is refused, not ignored.
    expect(tabPress(tabs, 2, 2)).toEqual({ kind: 'refuse', index: 2 })
  })

  it('pressing out of range does nothing', () => {
    expect(tabPress(tabs, 3, 0)).toEqual({ kind: 'ignore' })
    expect(tabPress(tabs, -1, 0)).toEqual({ kind: 'ignore' })
  })

  it('the selected index is clamped', () => {
    expect(tabsClampSelected(-4, 3)).toBe(0)
    expect(tabsClampSelected(9, 3)).toBe(2)
    expect(tabsClampSelected(1, 3)).toBe(1)
    expect(tabsClampSelected(5, 0)).toBe(0)
  })

  it('the blocked target is the explicit one, else the first blocked other tab', () => {
    expect(tabsBlockedTarget(tabs, 0, null)).toBe(2)
    expect(tabsBlockedTarget(tabs, 0, 1)).toBe(1)
    expect(tabsBlockedTarget(tabs, 0, 7)).toBe(2)
    expect(tabsBlockedTarget(tabs.slice(0, 2), 0, null)).toBeNull()
  })

  it('the selected tab is never its own blocked target', () => {
    const onlyBlockedIsSelected: ConveyTabItem[] = [{ label: 'A', blockedReason: 'no' }, { label: 'B' }]
    expect(tabsBlockedTarget(onlyBlockedIsSelected, 0, null)).toBeNull()
  })

  it('the lean direction points from selected to target', () => {
    expect(tabsLeanDirection(0, 2)).toBe(1)
    expect(tabsLeanDirection(2, 0)).toBe(-1)
    expect(tabsLeanDirection(1, 1)).toBe(0)
    expect(tabsLeanDirection(1, null)).toBe(0)
  })

  it('the indicator leans toward the tab and the view is pulled the same way its content slides', () => {
    expect(tabsIndicatorLeanDp(1)).toBe(12)
    expect(tabsIndicatorLeanDp(-1)).toBe(-12)
    expect(tabsIndicatorLeanDp(0)).toBe(0)
    expect(tabsPanelLeanDp(1)).toBe(-14)
    expect(tabsPanelLeanDp(-1)).toBe(14)
    // Never a negative zero: it would write "-0px" into a transform.
    expect(Object.is(tabsPanelLeanDp(0), 0)).toBe(true)
    expect(Object.is(tabsIndicatorLeanDp(0), 0)).toBe(true)
  })

  it('the reason comes from the target tab first, then the labels', () => {
    const labels = { blocked: 'Not yet', refused: 'Still not' }
    expect(tabsWhy(tabs, 2, labels, ConveyState.Blocked)).toBe('Needs a Pro studio to open')
    expect(tabsWhy(tabs, 2, labels, ConveyState.Refused)).toBe('Needs a Pro studio to open')
    expect(tabsWhy(tabs, 1, labels, ConveyState.Blocked)).toBe('Not yet')
    expect(tabsWhy(tabs, 1, labels, ConveyState.Refused)).toBe('Still not')
    expect(tabsWhy(tabs, null, { blocked: 'Not yet' }, ConveyState.Refused)).toBe('Not yet')
  })

  it('no reason is given outside blocked and refused', () => {
    const labels = { rest: 'Tabs', blocked: 'Not yet', refused: 'Still not' }
    for (const state of ConveyStates.filter((s) => s !== ConveyState.Blocked && s !== ConveyState.Refused)) {
      expect(tabsWhy(tabs, 2, labels, state), `${state} must not carry a reason`).toBeNull()
    }
    expect(tabsWhy(tabs.slice(0, 2), 1, {}, ConveyState.Blocked)).toBeNull()
  })

  it('only panels within one panel-width of the indicator are laid out', () => {
    expect(tabsVisiblePanels(0, 3, null)).toEqual([0])
    expect(tabsVisiblePanels(0.5, 3, null)).toEqual([0, 1])
    expect(tabsVisiblePanels(1, 3, null)).toEqual([1])
    expect(tabsVisiblePanels(1.4, 3, null)).toEqual([1, 2])
  })

  it('a leaned-toward target is laid out so it can peek', () => {
    expect(tabsVisiblePanels(0, 3, 2)).toEqual([0, 2])
    expect(tabsVisiblePanels(0, 3, 7)).toEqual([0])
  })

  it('an overshoot past the last panel stays in range', () => {
    expect(tabsVisiblePanels(2.05, 3, null).every((i) => i >= 0 && i <= 2)).toBe(true)
  })
})

const make = (attrs = ''): ConveyTabsElement => {
  document.body.innerHTML = `<convey-system><convey-tabs label="Studio" ${attrs}>
    <convey-tab label="Sketches">Eleven drafts.</convey-tab>
    <convey-tab label="Walls" badge="4">Four permits.</convey-tab>
    <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open">Needs Pro.</convey-tab>
  </convey-tabs></convey-system>`
  return document.querySelector('convey-tabs') as ConveyTabsElement
}
const tabButtons = (el: ConveyTabsElement) => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.tab'))
const panels = (el: ConveyTabsElement) => Array.from(el.querySelectorAll<HTMLElement>('convey-tab'))
const key = (target: HTMLElement, k: string) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('<convey-tabs>', () => {
  it('is a tab list of tabs and tab panels, the badge in the tab name and the blocked reason its description', () => {
    const el = make()
    const bar = el.shadowRoot!.querySelector('.bar')!
    expect(bar.getAttribute('role')).toBe('tablist')
    expect(bar.getAttribute('aria-label')).toBe('Studio')
    const [sketches, walls, archive] = tabButtons(el)
    expect(tabButtons(el).map((b) => b.getAttribute('role'))).toEqual(['tab', 'tab', 'tab'])
    expect(sketches!.getAttribute('aria-selected')).toBe('true')
    expect(walls!.getAttribute('aria-selected')).toBe('false')
    expect(walls!.getAttribute('aria-label')).toBe('Walls 4')
    expect(walls!.querySelector('.pip')!.textContent).toBe('4')
    expect(sketches!.querySelector<HTMLElement>('.pip')!.hidden).toBe(true)
    expect(archive!.getAttribute('aria-description')).toBe('Needs a Pro studio to open')
    // Never disabled, never aria-disabled: a blocked tab is a live control.
    for (const b of tabButtons(el)) {
      expect(b.disabled).toBe(false)
      expect(b.hasAttribute('aria-disabled')).toBe(false)
    }
    const [p0, p1] = panels(el)
    expect(p0!.getAttribute('role')).toBe('tabpanel')
    expect(p0!.getAttribute('aria-label')).toBe('Sketches')
    expect(p0!.hasAttribute('inert')).toBe(false)
    expect(p1!.hasAttribute('inert')).toBe(true)
  })

  it('roving tabindex: only the selected tab is a tab stop', () => {
    const el = make('selected="1"')
    expect(tabButtons(el).map((b) => b.tabIndex)).toEqual([-1, 0, -1])
    expect(el.selectedIndex).toBe(1)
  })

  it('lays out only the panels near the indicator', () => {
    const el = make()
    const wrappers = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.panel'))
    expect(wrappers.map((w) => w.style.display)).toEqual(['', 'none', 'none'])
  })

  it('a press on an available tab asks to select it and does not select it itself, unless it has auto', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-select', (e) => seen.push((e as CustomEvent).detail))
    tabButtons(el)[1]!.click()
    expect(seen).toEqual([{ index: 1, previous: 0 }])
    expect(el.selectedIndex).toBe(0)
    el.setAttribute('auto', '')
    tabButtons(el)[1]!.click()
    expect(el.selectedIndex).toBe(1)
    expect(tabButtons(el)[1]!.getAttribute('aria-selected')).toBe('true')
    expect(panels(el)[1]!.hasAttribute('inert')).toBe(false)
    // The selected tab is not selected again.
    tabButtons(el)[1]!.click()
    expect(seen).toHaveLength(2)
  })

  it('a press on a blocked tab fires convey-blocked-press with its reason and never selects it', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-blocked-press', (e) => seen.push((e as CustomEvent).detail))
    el.addEventListener('convey-select', () => seen.push('selected'))
    tabButtons(el)[2]!.click()
    expect(seen).toEqual([{ index: 2, reason: 'Needs a Pro studio to open' }])
    expect(el.selectedIndex).toBe(0)
  })

  it('blocked says why, in the bar and to assistive technology, and rest says nothing', () => {
    const el = make('blocked-index="2"')
    const bar = el.shadowRoot!.querySelector('.bar')!
    expect(bar.hasAttribute('aria-description')).toBe(false)
    el.state = 'blocked'
    expect(bar.getAttribute('aria-description')).toBe('Needs a Pro studio to open')
    expect(el.reason).toBe('Needs a Pro studio to open')
    expect(el.shadowRoot!.querySelector('convey-input-message')!.getAttribute('text')).toBe('Needs a Pro studio to open')
    el.state = 'rest'
    expect(bar.hasAttribute('aria-description')).toBe(false)
  })

  it('a reason with no tab words falls back to the labels', () => {
    const el = make('blocked-index="1"')
    el.labels = { blocked: 'Not yet', refused: 'Still not' }
    el.state = 'blocked'
    expect(el.reason).toBe('Not yet')
    el.state = 'refused'
    expect(el.reason).toBe('Still not')
  })

  it('with auto, a blocked press leans (blocked) and then refuses back to rest', async () => {
    const el = make('auto')
    tabButtons(el)[2]!.click()
    expect(el.blockedIndex).toBe(2)
    expect(el.state).toBe('blocked')
    await new Promise((r) => setTimeout(r, 450))
    expect(['refused', 'rest']).toContain(el.state)
    await new Promise((r) => setTimeout(r, 900))
    expect(el.state).toBe('rest')
    expect(el.selectedIndex).toBe(0)
  })

  it('the keyboard: arrows, Home and End move focus (and wrap) without selecting', () => {
    const el = make()
    const [a, b, c] = tabButtons(el) as [HTMLButtonElement, HTMLButtonElement, HTMLButtonElement]
    document.body.appendChild(el.parentElement!)
    a.focus()
    key(a, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(b)
    key(b, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(c)
    key(c, 'ArrowRight')
    expect(el.shadowRoot!.activeElement).toBe(a)
    key(a, 'ArrowLeft')
    expect(el.shadowRoot!.activeElement).toBe(c)
    key(c, 'Home')
    expect(el.shadowRoot!.activeElement).toBe(a)
    key(a, 'End')
    expect(el.shadowRoot!.activeElement).toBe(c)
    expect(el.selectedIndex).toBe(0)
  })

  it('reads the tabs again when a tab is added or its words change', async () => {
    const el = make()
    const extra = document.createElement('convey-tab')
    extra.setAttribute('label', 'Notes')
    el.appendChild(extra)
    await flush()
    expect(tabButtons(el)).toHaveLength(4)
    extra.setAttribute('label', 'Roofs')
    await flush()
    expect(tabButtons(el)[3]!.querySelector('.text')!.textContent).toBe('Roofs')
    extra.remove()
    await flush()
    expect(tabButtons(el)).toHaveLength(3)
  })

  it('a selected index out of range is held to the nearest tab', () => {
    expect(make('selected="9"').selectedIndex).toBe(2)
    expect(make('selected="-3"').selectedIndex).toBe(0)
  })

  it('registers its five jobs with the surface and unregisters on removal', () => {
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
    const el = document.createElement('convey-tabs')
    system.append(el)
    expect(registered).toEqual([['group', 'invite', 'locate', 'navigate', 'report']])
    el.remove()
    expect(unregistered).toEqual([el])
  })
})
