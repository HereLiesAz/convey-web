import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/enter.js'
import '../src/notice.js'
import '../src/sheet.js'
import '../src/menu.js'
import '../src/disclosure.js'
import type { ConveyNoticeElement } from '../src/notice.js'
import type { ConveySheetElement } from '../src/sheet.js'
import type { ConveyMenuElement } from '../src/menu.js'
import type { ConveyDisclosureElement } from '../src/disclosure.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

// With `prefers-reduced-motion: reduce` every change still lands and nothing plays: the overlays open,
// close and arrive at once, with the same end state as the animated twin.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const wait = { timeout: 3000, interval: 50 }
const allAnimations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity))
    if (el.shadowRoot) out.push(...allAnimations(el.shadowRoot))
  }
  return out
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const height = (el: Element): number => el.getBoundingClientRect().height
const num = (el: Element, prop: string): number => Number.parseFloat(getComputedStyle(el).getPropertyValue(prop))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string, style = 'display:block;padding:24px;width:420px'): T {
  document.body.innerHTML = `<convey-system style="${style}">${html}</convey-system>`
  return document.querySelector(selector) as T
}

describe('overlays under reduced motion', () => {
  it('the policy is rest', () => {
    expect(ConveyMotionPolicy.current).toBe('rest')
  })

  it('a notice opens and closes at once and its fill lands', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice labels='{"blocked":"Off","settled":"On"}' action-label="Fix"></convey-notice>`, 'convey-notice')
    await frame()
    expect(height(el)).toBeLessThan(1)
    el.state = 'blocked'
    await vi.waitFor(() => expect(height(el)).toBeGreaterThanOrEqual(48), wait)
    expect(allAnimations(document.body)).toHaveLength(0)
    const pending = getComputedStyle(q(el, '.msg')).backgroundColor
    el.state = 'settled'
    await vi.waitFor(() => expect(getComputedStyle(q(el, '.msg')).backgroundColor).not.toBe(pending), wait)
    expect(allAnimations(document.body)).toHaveLength(0)
    el.state = 'rest'
    await vi.waitFor(() => expect(height(el)).toBeLessThan(1), wait)
  })

  it('a notice with a dot shows it at once when it closes', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice state="blocked" reopenable dot-label="1" labels='{"blocked":"Off"}'></convey-notice>`, 'convey-notice')
    await frame()
    el.state = 'rest'
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.dot').getBoundingClientRect().width).toBeCloseTo(48, 0), wait)
    expect(num(q(el, '.dot'), 'opacity')).toBe(1)
  })

  it('a sheet covers its box the moment it opens, all items arrived, and is gone the moment it closes', async () => {
    const el = mount<ConveySheetElement>(
      `<convey-sheet heading="Write note"><p>Body</p><button slot="actions" data-convey-dismiss>CLOSE</button></convey-sheet>`,
      'convey-sheet',
      'display:block;position:relative;width:400px;height:300px',
    )
    expect(getComputedStyle(el).display).toBe('none')
    el.open = true
    await frame()
    expect(num(el, '--cv-sheet-p')).toBe(1)
    expect(allAnimations(document.body)).toHaveLength(0)
    for (const sel of ['.head', '.bodyslot', '.actions']) expect(num(q(el, sel), 'opacity')).toBe(1)
    expect(el.getBoundingClientRect().width).toBeCloseTo(400, 0)
    el.open = false
    await frame()
    expect(getComputedStyle(el).display).toBe('none')
  })

  it('a blocked sheet still refuses a dismissal, without a shake', async () => {
    const el = mount<ConveySheetElement>(
      `<convey-sheet heading="x" state="blocked" labels='{"blocked":"Not yet"}'><p>Body</p></convey-sheet>`,
      'convey-sheet',
      'display:block;position:relative;width:400px;height:300px',
    )
    el.open = true
    await frame()
    expect(el.dismiss()).toBe(false)
    expect(el.open).toBe(true)
    expect(q(el, '.caption').textContent).toBe('Not yet')
    expect(allAnimations(document.body)).toHaveLength(0)
  })

  it('a menu opens its items in place at once and the trigger is a round close button', async () => {
    const el = mount<ConveyMenuElement>(
      `<div style="height:260px"></div><convey-menu label="ACTIONS" auto><convey-menu-item label="One"></convey-menu-item><convey-menu-item label="Two"></convey-menu-item></convey-menu>`,
      'convey-menu',
    )
    await frame()
    el.trigger.click()
    await frame()
    expect(el.expanded).toBe(true)
    expect(allAnimations(document.body)).toHaveLength(0)
    expect(q<HTMLElement>(el, '.popup').matches(':popover-open')).toBe(true)
    expect(el.trigger.getBoundingClientRect().width).toBeCloseTo(52, 0)
    for (const item of el.items) {
      expect(num(q(item, '.row'), 'opacity')).toBe(1)
      expect(new DOMMatrix(getComputedStyle(q(item, '.row')).transform).f).toBeCloseTo(0, 3)
    }
    const [a, b] = el.items.map((i) => i.getBoundingClientRect()) as [DOMRect, DOMRect]
    expect(a.bottom).toBeLessThanOrEqual(el.trigger.getBoundingClientRect().top - 7)
    expect(a.bottom).toBeGreaterThan(b.bottom)
    el.trigger.click()
    await frame()
    expect(el.expanded).toBe(false)
    expect(q<HTMLElement>(el, '.popup').matches(':popover-open')).toBe(false)
  })

  it('a settled menu item lands its tone and check at once', async () => {
    const el = mount<ConveyMenuElement>(
      `<convey-menu label="A" expanded><convey-menu-item label="One"></convey-menu-item></convey-menu>`,
      'convey-menu',
    )
    await frame()
    const item = el.items[0]!
    const before = getComputedStyle(item.button).backgroundColor
    item.state = 'settled'
    await vi.waitFor(() => expect(getComputedStyle(item.button).backgroundColor).not.toBe(before), wait)
    expect(q<SVGElement>(item, '.glyph').getBoundingClientRect().width).toBeCloseTo(16, 0)
    expect(allAnimations(document.body)).toHaveLength(0)
  })

  it('a disclosure opens to its natural height at once and a yielding one runs a resting load bar', async () => {
    const el = mount<ConveyDisclosureElement>(
      `<convey-disclosure heading="W" auto><p style="margin:0;height:80px">x</p></convey-disclosure>`,
      'convey-disclosure',
    )
    await frame()
    expect(height(q(el, '.room'))).toBeLessThan(1)
    q<HTMLButtonElement>(el, '.header').click()
    await vi.waitFor(() => expect(height(q(el, '.room'))).toBeCloseTo(98, 0), wait)
    expect(allAnimations(document.body)).toHaveLength(0)
    expect(num(q(el, '.content'), 'opacity')).toBe(1)
    el.expanded = false
    el.state = 'yielding'
    await vi.waitFor(() => expect(height(q(el, '.load'))).toBeCloseTo(4, 0), wait)
    const fill = q<HTMLElement>(el, '.loadfill')
    // A load bar that may not loop rests full width at half opacity: a tint that claims no fraction done.
    expect(fill.getBoundingClientRect().width).toBeCloseTo(q<HTMLElement>(el, '.load').getBoundingClientRect().width, 0)
    expect(Number.parseFloat(getComputedStyle(fill).opacity)).toBeCloseTo(0.5, 2)
    expect(num(q(el, '.content'), 'opacity')).toBe(0)
  })

  it('a blocked disclosure shows its lock and reason at once', async () => {
    const el = mount<ConveyDisclosureElement>(
      `<convey-disclosure heading="W" state="blocked" labels='{"blocked":"Needs Pro"}'><p>x</p></convey-disclosure>`,
      'convey-disclosure',
    )
    await frame()
    expect(num(q(el, '.lockg'), 'opacity')).toBe(1)
    expect(q(el, '.caption').textContent).toBe('Needs Pro')
    expect(height(q(el, '.captionbox'))).toBeGreaterThan(10)
  })
})
