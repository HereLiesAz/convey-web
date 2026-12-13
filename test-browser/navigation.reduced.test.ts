import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/tabs.js'
import '../src/rail.js'
import '../src/fab.js'
import '../src/morph-control.js'
import { ConveyGate } from '../src/escort.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyTabsElement } from '../src/tabs.js'
import type { ConveyRailElement } from '../src/rail.js'
import type { ConveyFabElement } from '../src/fab.js'
import type { ConveyMorphControlElement } from '../src/morph-control.js'

// With `prefers-reduced-motion: reduce` (ConveyMotionPolicy 'rest') nothing plays and every change
// still lands, at once: the navigation elements place themselves where their animation would have ended.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const poll = <T>(fn: () => T) => vi.waitFor(fn, { timeout: 3000, interval: 50 })
const animations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations())
    if (el.shadowRoot) out.push(...animations(el.shadowRoot))
  }
  return out
}
/** Looping animations excluded: only the ones that would move something and then stop. */
const playing = (root: Element | ShadowRoot): number => animations(root).filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).length

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string): T {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:520px">${html}</convey-system>`
  return document.querySelector(selector) as T
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const qa = <T extends Element>(el: Element, sel: string): T[] => Array.from(el.shadowRoot!.querySelectorAll(sel)) as T[]
const rect = (el: Element) => el.getBoundingClientRect()

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

const TABS = `<convey-tabs label="Studio" auto selected="1">
  <convey-tab label="Sketches"><p style="margin:0">Eleven drafts.</p></convey-tab>
  <convey-tab label="Walls" badge="4"><p style="margin:0">Four permits pending.</p></convey-tab>
  <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open"><p style="margin:0">Needs a Pro studio.</p></convey-tab>
</convey-tabs>`

describe('reduced motion: tabs', () => {
  it('a press lands the indicator and the view at once, with nothing playing, and the old panel is gone', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await frame()
    const buttons = qa<HTMLElement>(el, '.tab')
    const wrappers = qa<HTMLElement>(el, '.panel')
    expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[1]!).left)).toBeLessThan(1.5)
    await userEvent.click(buttons[0]!)
    await frame()
    expect(el.selectedIndex).toBe(0)
    expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[0]!).left)).toBeLessThan(1.5)
    expect(Math.abs(rect(wrappers[0]!).left - rect(q(el, '.view')).left)).toBeLessThan(1.5)
    expect(playing(el.shadowRoot!)).toBe(0)
    await poll(() => expect(getComputedStyle(wrappers[1]!).display).toBe('none'))
  })

  it('blocked leans at once; refused does not shake but still says why', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await frame()
    const buttons = qa<HTMLElement>(el, '.tab')
    const view = q<HTMLElement>(el, '.view')
    const wrappers = qa<HTMLElement>(el, '.panel')
    el.state = 'blocked'
    await frame()
    expect(rect(q(el, '.indicator')).left - rect(buttons[1]!).left).toBeCloseTo(12, 0)
    expect(rect(wrappers[1]!).left - rect(view).left).toBeCloseTo(-14, 0)
    expect(playing(el.shadowRoot!)).toBe(0)
    el.state = 'refused'
    expect(view.getAnimations()).toHaveLength(0)
    await poll(() => expect(q<HTMLElement>(el, 'convey-input-message').shadowRoot!.textContent).toContain('Needs a Pro studio to open'))
    expect(q(el, '.bar').getAttribute('aria-description')).toBe('Needs a Pro studio to open')
    el.state = 'rest'
    await frame()
    expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[1]!).left)).toBeLessThan(1.5)
  })
})

const RAIL = `<convey-gate-location identity="recipient"><input id="to" aria-label="To" /></convey-gate-location>
<convey-rail label="Sending" current="1" interactive auto>
  <convey-rail-step>Draft</convey-rail-step>
  <convey-rail-step>Review</convey-rail-step>
  <convey-rail-step id="send" blocked-label="Needs a recipient">Send</convey-rail-step>
  <convey-rail-step>Done</convey-rail-step>
</convey-rail>`

describe('reduced motion: rail', () => {
  it('a step change lands the unfolded name, the tick and the filled line at once with nothing playing', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await frame()
    const lines = qa<HTMLElement>(el, '.line')
    const fills = qa<HTMLElement>(el, '.linefill')
    expect(rect(fills[0]!).width).toBeCloseTo(rect(lines[0]!).width, 0)
    expect(rect(qa<HTMLElement>(el, '.unfold')[1]!).width).toBeGreaterThan(30)
    el.current = 2
    await frame()
    expect(rect(fills[1]!).width).toBeCloseTo(rect(lines[1]!).width, 0)
    expect(qa<HTMLElement>(el, '.mark')[1]!.textContent).toBe('✓')
    expect(rect(qa<HTMLElement>(el, '.unfold')[2]!).width).toBeGreaterThan(30)
    expect(rect(qa<HTMLElement>(el, '.unfold')[1]!).width).toBe(0)
    expect(playing(el.shadowRoot!)).toBe(0)
  })

  it('a blocked step leans at once; pressing it does not shake but still escorts and says why', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    el.querySelector<HTMLElement & { gate: ConveyGate }>('#send')!.gate = new ConveyGate('recipient', () => false)
    await frame()
    const nodes = qa<HTMLElement>(el, '.node')
    expect(parseFloat(getComputedStyle(nodes[2]!).translate)).toBe(6)
    await userEvent.click(nodes[3]!)
    expect(playing(el.shadowRoot!)).toBe(0)
    await poll(() => expect(document.activeElement).toBe(document.getElementById('to')))
    expect(q(el, '.said').textContent).toBe('Needs a recipient')
    expect(el.current).toBe(1)
  })

  it('yielding rests as a tint along the bottom edge: no looping fill, nothing claimed done', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await frame()
    el.state = 'yielding'
    await frame()
    const fill = qa<HTMLElement>(el, '.node')[1]!.querySelector<HTMLElement>('.nfill')!
    expect(fill.getAnimations()).toHaveLength(0)
    expect(getComputedStyle(fill).opacity).toBe('0.5')
    expect(rect(fill).width).toBeCloseTo(rect(qa<HTMLElement>(el, '.nfillbox')[1]!).width, 0)
  })
})

describe('reduced motion: fab', () => {
  const FAB = `<convey-fab label="Create" auto>
    <convey-fab-action label="New note" icon="N"></convey-fab-action>
    <convey-fab-action label="New folder" icon="F"></convey-fab-action>
  </convey-fab>`

  it('expands at once to its full size, shape and actions, and collapses back at once', async () => {
    const el = mount<ConveyFabElement>(FAB, 'convey-fab')
    await frame()
    const surface = q<HTMLElement>(el, '.surface')
    expect(rect(surface).width).toBeCloseTo(56, 0)
    await userEvent.click(q(el, '.toggle'))
    await frame()
    expect(rect(surface).width).toBeCloseTo(240, 0)
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe('28px')
    expect(rect(qa<HTMLElement>(el, '.item')[1]!).height).toBeGreaterThan(30)
    expect(getComputedStyle(q(el, '.menu')).opacity).toBe('1')
    expect(playing(el.shadowRoot!)).toBe(0)
    await userEvent.click(qa<HTMLElement>(el, '.item')[0]!)
    await frame()
    expect(rect(surface).width).toBeCloseTo(56, 0)
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe('28px')
    expect(playing(el.shadowRoot!)).toBe(0)
  })
})

describe('reduced motion: morph control', () => {
  it('becomes the slider at once and back, nothing playing', async () => {
    const el = mount<ConveyMorphControlElement>(
      `<convey-morph-control label="Volume" value="50" auto>Set volume</convey-morph-control>`,
      'convey-morph-control',
    )
    await frame()
    const surface = q<HTMLElement>(el, '.surface')
    expect(rect(surface).width).toBeCloseTo(150, 0)
    await userEvent.click(q(el, '.face'))
    await frame()
    expect(rect(surface).width).toBeCloseTo(230, 0)
    expect(rect(surface).height).toBeCloseTo(44, 0)
    expect(playing(el.shadowRoot!)).toBe(0)
    await userEvent.click(q(el, '.badge'))
    await frame()
    expect(rect(surface).width).toBeCloseTo(150, 0)
  })
})
