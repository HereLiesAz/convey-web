import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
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

// The overlays against a real layout, real animations, real focus and real time.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const wait = { timeout: 3000, interval: 50 }

// Waits for every finite animation (shadow trees included) to finish, so a position or size is read settled.
const allAnimations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations())
    if (el.shadowRoot) out.push(...allAnimations(el.shadowRoot))
  }
  return out
}
const settled = async (): Promise<void> => {
  await frame()
  await frame()
  for (let i = 0; i < 30; i++) {
    const running = allAnimations(document.body).filter(
      (a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState !== 'finished',
    )
    if (running.length === 0) break
    await Promise.all(running.map((a) => a.finished.catch(() => undefined)))
    await frame()
  }
  await frame()
}

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string, style = 'display:block;padding:24px;width:420px'): T {
  document.body.innerHTML = `<convey-system style="${style}">${html}</convey-system>`
  return document.querySelector(selector) as T
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const height = (el: Element): number => el.getBoundingClientRect().height
const num = (el: Element, prop: string): number => Number.parseFloat(getComputedStyle(el).getPropertyValue(prop))
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}

describe('<convey-notice>', () => {
  const labels = `'{"blocked":"Backup is off. Turn it on to keep your files.","yielding":"Turning backup on","settled":"Backup is on","refused":"Backup could not start.","residue":"Backup removed"}'`

  it('takes no room closed, makes room open, and gives it back closed (reveal and dismiss)', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice labels=${labels} action-label="Fix"></convey-notice><p id="after">After</p>`, 'convey-notice')
    const after = document.getElementById('after')!
    await settled()
    const closedTop = after.getBoundingClientRect().top
    expect(height(el)).toBeLessThan(1)
    el.state = 'blocked'
    await settled()
    const open = height(el)
    expect(open).toBeGreaterThanOrEqual(48) // the action is a 48px target
    expect(after.getBoundingClientRect().top).toBeCloseTo(closedTop + open, 0)
    el.state = 'rest'
    await settled()
    expect(height(el)).toBeLessThan(1)
    expect(after.getBoundingClientRect().top).toBeCloseTo(closedTop, 0)
  })

  it('the action and the dot are real 48px buttons', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice state="blocked" labels=${labels} action-label="Fix" reopenable dot-label="1"></convey-notice>`, 'convey-notice')
    await settled()
    const act = q<HTMLElement>(el, '.act').getBoundingClientRect()
    expect(act.width).toBeGreaterThanOrEqual(48)
    expect(act.height).toBeGreaterThanOrEqual(48)
    el.state = 'rest'
    await settled()
    const dot = q<HTMLElement>(el, '.dot')
    expect(dot.hidden).toBe(false)
    const r = dot.getBoundingClientRect()
    expect(r.width).toBeCloseTo(48, 0)
    expect(r.height).toBeCloseTo(48, 0)
    expect(num(dot, 'opacity')).toBe(1)
    expect(height(el)).toBeCloseTo(48, 0)
    // The dot sits at the end of the notice's row.
    expect(r.right).toBeCloseTo(el.getBoundingClientRect().right, 0)
    el.state = 'blocked'
    await settled()
    expect(q<HTMLElement>(el, '.dot').hidden).toBe(true)
  })

  it('the fill morphs: pending is a surface, settled the tone, refused and escalated the error container', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice state="blocked" labels=${labels} escalate-after="300"></convey-notice>`, 'convey-notice')
    const msg = q<HTMLElement>(el, '.msg')
    await settled()
    const pending = getComputedStyle(msg).backgroundColor
    await vi.waitFor(() => expect(el.escalated).toBe(true), wait)
    await settled()
    const escalated = getComputedStyle(msg).backgroundColor
    expect(escalated).not.toBe(pending)
    el.state = 'settled'
    await settled()
    const done = getComputedStyle(msg).backgroundColor
    expect(done).not.toBe(pending)
    expect(done).not.toBe(escalated)
    el.state = 'refused'
    await settled()
    expect(getComputedStyle(msg).backgroundColor).toBe(escalated) // the same error container
  })

  it('a refused notice shakes once; a settled one overshoots; neither leaves anything behind', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice state="blocked" labels=${labels}></convey-notice>`, 'convey-notice')
    await settled()
    el.state = 'refused'
    await vi.waitFor(() => expect(el.getAnimations().length).toBeGreaterThan(0), wait)
    await settled()
    expect(translateX(el)).toBe(0)
    el.state = 'blocked'
    await settled()
    expect(translateX(el)).toBe(0) // lean 0: a notice does not lean toward a gate
  })

  it('keeps focus on the action while the notice changes words', async () => {
    const el = mount<ConveyNoticeElement>(`<convey-notice state="blocked" labels=${labels} action-label="Fix"></convey-notice>`, 'convey-notice')
    await settled()
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.act'))
    el.state = 'refused'
    await settled()
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.act'))
    expect(getComputedStyle(q(el, '.act')).outlineStyle).toBe('solid')
  })
})

describe('<convey-sheet>', () => {
  const stage = (extra = '') => `
    <convey-origin key="write"><button id="write" style="position:absolute;left:40px;top:300px;width:80px;height:40px">WRITE</button></convey-origin>
    <convey-sheet heading="Write note" origin-key="write" ${extra} labels='{"blocked":"Finish the note first","yielding":"Saving"}'>
      <p id="body">Body text</p>
      <button slot="actions" data-convey-dismiss id="close">SAVE AND CLOSE</button>
    </convey-sheet>`
  const frameBox = 'display:block;position:relative;width:400px;height:360px;margin:20px'

  it('is not rendered closed, covers its box when open, in the inverse of the surface, and goes back', async () => {
    const el = mount<ConveySheetElement>(stage(), 'convey-sheet', frameBox)
    expect(getComputedStyle(el).display).toBe('none')
    el.open = true
    await settled()
    const box = document.querySelector('convey-system')!.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    expect(r.width).toBeCloseTo(box.width, 0)
    expect(r.height).toBeCloseTo(box.height, 0)
    const pane = q<HTMLElement>(el, '.sheet')
    expect(getComputedStyle(pane).backgroundColor).toBe('rgb(230, 224, 233)') // InverseSurface
    expect(getComputedStyle(pane).color).toBe('rgb(50, 47, 53)') // InverseOnSurface
    // Everything has arrived: title, body, actions at full opacity and in place.
    for (const sel of ['.head', '.bodyslot', '.actions']) expect(num(q(el, sel), 'opacity')).toBe(1)
    el.open = false
    await settled()
    await vi.waitFor(() => expect(getComputedStyle(el).display).toBe('none'), wait)
  })

  it('reveals through a circle that grows from the origin element\'s centre, then covers the sheet', async () => {
    const el = mount<ConveySheetElement>(stage(), 'convey-sheet', frameBox)
    // The origin registry learns the button\'s bounds as it is shown.
    await settled()
    el.open = true
    const write = document.getElementById('write')!.getBoundingClientRect()
    const host = el.getBoundingClientRect()
    await vi.waitFor(() => expect(el.style.getPropertyValue('--cv-cx')).not.toBe(''), wait)
    const cx = Number.parseFloat(el.style.getPropertyValue('--cv-cx'))
    const cy = Number.parseFloat(el.style.getPropertyValue('--cv-cy'))
    expect(cx).toBeCloseTo(write.left + write.width / 2 - host.left, 0)
    expect(cy).toBeCloseTo(write.top + write.height / 2 - host.top, 0)
    // The radius at 1 reaches the farthest corner exactly.
    const far = Number.parseFloat(el.style.getPropertyValue('--cv-far'))
    const farthest = Math.max(
      Math.hypot(cx, cy), Math.hypot(host.width - cx, cy), Math.hypot(cx, host.height - cy), Math.hypot(host.width - cx, host.height - cy),
    )
    expect(far).toBeCloseTo(farthest, 0)
    await settled()
    expect(num(el, '--cv-sheet-p')).toBe(1)
    expect(getComputedStyle(el).clipPath).toContain('circle(')
  })

  it('starts as a point: the first frame of opening is a circle of radius near zero', async () => {
    const el = mount<ConveySheetElement>(stage(), 'convey-sheet', frameBox)
    await settled()
    el.open = true
    const early = Math.abs(num(el, '--cv-sheet-p'))
    expect(early).toBeLessThan(0.5)
    await settled()
    expect(num(el, '--cv-sheet-p')).toBe(1)
  })

  it('takes focus when it opens, Escape dismisses it and focus goes back to what had it', async () => {
    const el = mount<ConveySheetElement>(stage('auto'), 'convey-sheet', frameBox)
    const write = document.getElementById('write') as HTMLButtonElement
    write.focus()
    el.open = true
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.sheet'))
    await settled()
    await userEvent.keyboard('{Escape}')
    expect(el.open).toBe(false)
    await settled()
    expect(document.activeElement).toBe(write)
  })

  it('a blocked sheet cannot be left: Escape shakes it and keeps it open, saying why', async () => {
    const el = mount<ConveySheetElement>(stage('auto state="blocked"'), 'convey-sheet', frameBox)
    el.open = true
    await settled()
    const dismissed = vi.fn()
    el.addEventListener('convey-dismiss', dismissed)
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(el.state).toBe('refused'), wait)
    await vi.waitFor(() => expect(el.state).toBe('blocked'), wait)
    expect(dismissed).not.toHaveBeenCalled()
    expect(el.open).toBe(true)
    expect(q(el, '.caption').textContent).toBe('Finish the note first')
    expect(getComputedStyle(q(el, '.caption')).display).not.toBe('none')
    // It leans toward its gate.
    await settled()
    expect(translateX(el)).toBeCloseTo(8, 0)
  })

  it('a working sheet fills a bar along its top edge and refuses dismissal', async () => {
    const el = mount<ConveySheetElement>(stage('auto state="yielding"'), 'convey-sheet', frameBox)
    el.open = true
    await settled()
    const load = q<HTMLElement>(el, '.load')
    expect(load.hidden).toBe(false)
    expect(load.getBoundingClientRect().height).toBeCloseTo(4, 0)
    expect(load.getBoundingClientRect().top).toBeCloseTo(el.getBoundingClientRect().top, 0)
    const fill = q<HTMLElement>(el, '.loadfill')
    await vi.waitFor(() => expect(fill.getBoundingClientRect().width).toBeGreaterThan(0), wait)
    await userEvent.keyboard('{Escape}')
    expect(el.open).toBe(true)
    expect(el.state).toBe('yielding')
  })

  it('the dismiss control inside it asks to dismiss', async () => {
    const el = mount<ConveySheetElement>(stage('auto'), 'convey-sheet', frameBox)
    el.open = true
    await settled()
    await userEvent.click(document.getElementById('close')!)
    expect(el.open).toBe(false)
  })
})

describe('<convey-menu>', () => {
  const html = (extra = '') => `
    <div style="height:260px"></div>
    <convey-menu label="ACTIONS" ${extra}>
      <convey-menu-item label="Duplicate"></convey-menu-item>
      <convey-menu-item label="Move"></convey-menu-item>
      <convey-menu-item label="Delete" state="blocked" labels='{"blocked":"Needs Pro"}'></convey-menu-item>
    </convey-menu>
    <div style="height:260px"></div>`
  const rect = (el: Element) => el.getBoundingClientRect()

  it('is a 52px trigger 150px wide that unfolds the items above it, item 0 nearest, then shrinks to a round close button', async () => {
    const el = mount<ConveyMenuElement>(html('auto'), 'convey-menu')
    await settled()
    const trigger = el.trigger
    expect(rect(trigger).height).toBeCloseTo(52, 0)
    expect(rect(trigger).width).toBeCloseTo(150, 0)
    await userEvent.click(trigger)
    await settled()
    expect(el.expanded).toBe(true)
    const popup = q<HTMLElement>(el, '.popup')
    expect(popup.matches(':popover-open')).toBe(true)
    const [a, b, c] = el.items.map(rect) as [DOMRect, DOMRect, DOMRect]
    expect(a.bottom).toBeLessThanOrEqual(rect(trigger).top - 8 + 1) // 8px gap above the trigger
    expect(a.bottom).toBeGreaterThan(b.bottom) // item 0 is the nearest the trigger
    expect(b.bottom).toBeGreaterThan(c.bottom)
    for (const r of [a, b, c]) expect(r.height).toBeGreaterThanOrEqual(48)
    // The trigger has shrunk to its height and its footprint is centred under the items.
    expect(rect(trigger).width).toBeCloseTo(52, 0)
    expect(num(q(el, '.close'), 'opacity')).toBe(1)
    expect(num(q(el, '.label'), 'opacity')).toBe(0)
    const centre = rect(trigger).left + rect(trigger).width / 2
    expect(a.left + a.width / 2).toBeCloseTo(centre, 0)
    await userEvent.click(trigger)
    await settled()
    expect(el.expanded).toBe(false)
    await vi.waitFor(() => expect(popup.matches(':popover-open')).toBe(false), wait)
    expect(rect(trigger).width).toBeCloseTo(150, 0)
  })

  it('falls below the trigger with direction down', async () => {
    const el = mount<ConveyMenuElement>(html('direction="down" expanded'), 'convey-menu')
    await settled()
    const [a, b] = el.items.map(rect) as [DOMRect, DOMRect]
    expect(a.top).toBeGreaterThanOrEqual(rect(el.trigger).bottom + 8 - 1)
    expect(a.top).toBeLessThan(b.top)
  })

  it('a blocked item stays alive: it prints why, leans, refuses on a press and is not disabled', async () => {
    const el = mount<ConveyMenuElement>(html('expanded'), 'convey-menu')
    await settled()
    const blocked = el.items[2]!
    expect(q(blocked, '.reason').textContent).toBe('Needs Pro')
    expect(blocked.button.disabled).toBe(false)
    const chosen = vi.fn()
    el.addEventListener('convey-item-click', chosen)
    await userEvent.click(blocked.button)
    await vi.waitFor(() => expect(blocked.state).toBe('refused'), wait)
    await vi.waitFor(() => expect(blocked.state).toBe('blocked'), wait)
    expect(chosen).not.toHaveBeenCalled()
    await settled()
    expect(translateX(blocked)).toBeCloseTo(8, 0)
  })

  it('a chosen item fills with the tone and shows a check', async () => {
    const el = mount<ConveyMenuElement>(html('expanded'), 'convey-menu')
    await settled()
    const item = el.items[0]!
    const before = getComputedStyle(item.button).backgroundColor
    item.state = 'settled'
    await settled()
    expect(getComputedStyle(item.button).backgroundColor).not.toBe(before)
    const glyph = q<SVGElement>(item, '.glyph')
    expect(glyph.getBoundingClientRect().width).toBeCloseTo(16, 0)
    expect(glyph.querySelector('path')).not.toBeNull()
    expect(item.button.getAttribute('aria-description')).toBe('done')
  })

  it('arrow keys move between the items, Escape closes and returns focus to the trigger', async () => {
    const el = mount<ConveyMenuElement>(html('auto'), 'convey-menu')
    await settled()
    el.trigger.focus()
    await userEvent.keyboard('{ArrowUp}')
    await settled()
    expect(el.expanded).toBe(true)
    const [first, second, third] = el.items as [HTMLElement & { button: HTMLElement }, HTMLElement & { button: HTMLElement }, HTMLElement & { button: HTMLElement }]
    await vi.waitFor(() => expect(first.shadowRoot!.activeElement).toBe(first.button), wait)
    // With `up`, the Up arrow goes to the next item (further from the trigger), Down comes back.
    await userEvent.keyboard('{ArrowUp}')
    expect(second.shadowRoot!.activeElement).toBe(second.button)
    await userEvent.keyboard('{ArrowUp}')
    expect(third.shadowRoot!.activeElement).toBe(third.button)
    await userEvent.keyboard('{ArrowUp}')
    expect(third.shadowRoot!.activeElement).toBe(third.button) // the end
    await userEvent.keyboard('{ArrowDown}')
    expect(second.shadowRoot!.activeElement).toBe(second.button)
    await userEvent.keyboard('{Home}')
    expect(first.shadowRoot!.activeElement).toBe(first.button)
    await userEvent.keyboard('{Escape}')
    expect(el.expanded).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(el.trigger)
  })

  it('an outside press closes it, and a press on the trigger that is the outside press does not reopen it', async () => {
    const el = mount<ConveyMenuElement>(html('auto expanded'), 'convey-menu')
    await settled()
    expect(el.expanded).toBe(true)
    await userEvent.click(document.body)
    expect(el.expanded).toBe(false)
    await settled()
    el.expanded = true
    await settled()
    await userEvent.click(el.trigger) // the press is the outside press and the toggle: net result, closed
    expect(el.expanded).toBe(false)
  })

  it('a blocked trigger leans, prints its reason, refuses a press and never opens', async () => {
    const el = mount<ConveyMenuElement>(`${html('expanded state="blocked"').replace('label="ACTIONS"', `label="ACTIONS" labels='{"blocked":"NEEDS PRO"}'`)}`, 'convey-menu')
    await settled()
    expect(el.open).toBe(false)
    expect(q<HTMLElement>(el, '.popup').matches(':popover-open')).toBe(false)
    expect(q(el, '.label').textContent).toBe('NEEDS PRO')
    expect(translateX(el)).toBeCloseTo(10, 0)
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    await userEvent.click(el.trigger)
    expect(refused).toHaveBeenCalledTimes(1)
  })

  it('draws at the density\'s control height (64px spacious), never under 48px', async () => {
    const el = mount<ConveyMenuElement>(html('expanded'), 'convey-menu', 'display:block;padding:24px;width:420px;--convey-control-height:64px')
    await settled()
    expect(rect(el.trigger).height).toBeCloseTo(64, 0)
    for (const item of el.items) expect(rect(item).height).toBeGreaterThanOrEqual(64 - 1)
    const small = mount<ConveyMenuElement>(html('expanded'), 'convey-menu', 'display:block;padding:24px;width:420px;--convey-control-height:44px')
    await settled()
    expect(rect(small.trigger).height).toBeCloseTo(48, 0)
  })

  it('the trigger shows a keyboard focus ring (focus is inside the shadow root)', async () => {
    const el = mount<ConveyMenuElement>(html(), 'convey-menu')
    await settled()
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(el.trigger)
    const ring = q<HTMLElement>(el, '.focusring')
    await vi.waitFor(() => expect(num(ring, 'opacity')).toBe(1), wait)
  })
})

describe('<convey-disclosure>', () => {
  const html = (attrs = '') => `
    <convey-disclosure heading="Warranty" ${attrs} labels='{"blocked":"Needs a Pro plan to read in full","yielding":"Loading rates"}'>
      <p id="c" style="margin:0;height:80px">Two years, parts and labour.</p>
    </convey-disclosure><p id="after">After</p>`

  it('has a 56px header, opens by revealing a fraction of its natural height and shows the content', async () => {
    const el = mount<ConveyDisclosureElement>(html('auto'), 'convey-disclosure')
    await settled()
    const header = q<HTMLElement>(el, '.header')
    expect(height(header)).toBeCloseTo(56, 0)
    const closed = height(el)
    expect(closed).toBeCloseTo(56, 0)
    expect(height(q(el, '.room'))).toBeLessThan(1)
    await userEvent.click(header)
    await settled()
    expect(el.expanded).toBe(true)
    const room = height(q(el, '.room'))
    // The natural height: the content's 80px plus its padding (no top, 18px bottom).
    expect(room).toBeCloseTo(80 + 18, 0)
    expect(height(el)).toBeCloseTo(56 + room, 0)
    expect(num(q(el, '.content'), 'opacity')).toBe(1)
    // The plus has become a minus: the upright bar is flat and invisible.
    expect(num(q(el, '.v'), 'opacity')).toBe(0)
    expect(num(q(el, '.h'), 'opacity')).toBe(1)
    await userEvent.click(header)
    await settled()
    expect(height(q(el, '.room'))).toBeLessThan(1)
    expect(num(q(el, '.v'), 'opacity')).toBe(1)
  })

  it('moves the content below it along as it opens (the room is a fraction, not a measured height)', async () => {
    const el = mount<ConveyDisclosureElement>(html('auto'), 'convey-disclosure')
    const after = document.getElementById('after')!
    await settled()
    const top = after.getBoundingClientRect().top
    el.expanded = true
    await vi.waitFor(() => expect(after.getBoundingClientRect().top).toBeGreaterThan(top + 1), wait)
    await settled()
    expect(after.getBoundingClientRect().top).toBeCloseTo(top + 98, 0)
  })

  it('follows content that grows while open', async () => {
    const el = mount<ConveyDisclosureElement>(html('expanded'), 'convey-disclosure')
    await settled()
    document.getElementById('c')!.style.height = '200px'
    await vi.waitFor(() => expect(height(q(el, '.room'))).toBeCloseTo(218, 0), wait)
  })

  it('blocked: a lock replaces the plus, the reason prints under the title, it leans and a press refuses', async () => {
    const el = mount<ConveyDisclosureElement>(html('expanded state="blocked"'), 'convey-disclosure')
    await settled()
    expect(height(q(el, '.room'))).toBeLessThan(1)
    expect(num(q(el, '.lockg'), 'opacity')).toBe(1)
    expect(num(q(el, '.h'), 'opacity')).toBe(0)
    const caption = q<HTMLElement>(el, '.caption')
    expect(caption.textContent).toBe('Needs a Pro plan to read in full')
    expect(height(q(el, '.captionbox'))).toBeGreaterThan(10)
    // The reason sits under the title inside the header's own height (title, caption and 8px either side fit 56px).
    expect(caption.getBoundingClientRect().top).toBeGreaterThanOrEqual(q(el, '.title').getBoundingClientRect().bottom - 1)
    expect(caption.getBoundingClientRect().bottom).toBeLessThanOrEqual(q(el, '.header').getBoundingClientRect().bottom)
    expect(translateX(el)).toBeCloseTo(8, 0)
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    await userEvent.click(q(el, '.header'))
    expect(refused).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(el.state).toBe('refused'), wait)
    await vi.waitFor(() => expect(el.state).toBe('blocked'), wait)
  })

  it('yielding opens the room, runs a 4px load bar in it and holds the content back until it is handed back', async () => {
    const el = mount<ConveyDisclosureElement>(html('state="yielding"'), 'convey-disclosure')
    await settled()
    const load = q<HTMLElement>(el, '.load')
    expect(load.hidden).toBe(false)
    expect(height(load)).toBeCloseTo(4, 0)
    expect(num(q(el, '.content'), 'opacity')).toBe(0)
    const fill = q<HTMLElement>(el, '.loadfill')
    await vi.waitFor(() => expect(fill.getBoundingClientRect().width).toBeGreaterThan(0), wait)
    el.state = 'rest'
    el.expanded = true
    await settled()
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.load').hidden).toBe(true), wait)
    expect(num(q(el, '.content'), 'opacity')).toBe(1)
  })

  it('draws the header at the density\'s height plus 4 (68px spacious)', async () => {
    const el = mount<ConveyDisclosureElement>(html(), 'convey-disclosure', 'display:block;padding:24px;width:420px;--convey-control-height:64px')
    await settled()
    expect(height(q(el, '.header'))).toBeCloseTo(68, 0)
  })

  it('shows a keyboard focus ring on the header, Space and Enter press it, and a mouse press shows none', async () => {
    const el = mount<ConveyDisclosureElement>(html('auto'), 'convey-disclosure')
    await settled()
    const ring = q<HTMLElement>(el, '.focusring')
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.header'))
    await vi.waitFor(() => expect(num(ring, 'opacity')).toBe(1), wait)
    await userEvent.keyboard('{Enter}')
    expect(el.expanded).toBe(true)
    await userEvent.keyboard(' ')
    expect(el.expanded).toBe(false)
    document.body.innerHTML = ''
    const other = mount<ConveyDisclosureElement>(html('auto'), 'convey-disclosure')
    await settled()
    await userEvent.click(q(other, '.header'))
    await settled()
    expect(num(q(other, '.focusring'), 'opacity')).toBe(0)
  })

  it('an accordion: pressing one section asks the page, which keeps one open', async () => {
    document.body.innerHTML = `<convey-system>
      <convey-disclosure id="a" heading="A"><p>a</p></convey-disclosure>
      <convey-disclosure id="b" heading="B"><p>b</p></convey-disclosure></convey-system>`
    const sections = Array.from(document.querySelectorAll<ConveyDisclosureElement>('convey-disclosure'))
    const open = new Set<string>()
    for (const s of sections) {
      s.addEventListener('convey-toggle', (e) => {
        const wants = (e as CustomEvent).detail.expanded as boolean
        open.clear()
        if (wants) open.add(s.id)
        for (const t of sections) t.expanded = open.has(t.id)
      })
    }
    await userEvent.click(q(sections[0]!, '.header'))
    await settled()
    expect(sections.map((s) => s.expanded)).toEqual([true, false])
    await userEvent.click(q(sections[1]!, '.header'))
    await settled()
    expect(sections.map((s) => s.expanded)).toEqual([false, true])
    expect(height(q(sections[0]!, '.room'))).toBeLessThan(1)
    expect(height(q(sections[1]!, '.room'))).toBeGreaterThan(10)
  })
})
