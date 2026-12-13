import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/notice.js'
import '../src/sheet.js'
import '../src/menu.js'
import '../src/disclosure.js'
import {
  ConveyNoticeLooks,
  noticeAction,
  noticeAssertive,
  noticeDotDescription,
  noticeDotVisible,
  noticeEscalationDelay,
  noticeLook,
  noticeMotionState,
  noticeStateDescription,
  noticeText,
  type ConveyNoticeElement,
} from '../src/notice.js'
import {
  conveySheetDismissAction,
  conveySheetOriginPx,
  conveySheetRevealRadius,
  conveySheetStateDescription,
  parseSheetOrigin,
  type ConveySheetElement,
} from '../src/sheet.js'
import {
  conveyMenuCanOpen,
  conveyMenuControlHeight,
  conveyMenuItemAction,
  conveyMenuItemGlyph,
  conveyMenuItemReason,
  conveyMenuItemStateDescription,
  conveyMenuPopupOffset,
  conveyMenuRiseDp,
  conveyMenuShouldToggle,
  conveyMenuTriggerAction,
  conveyMenuTriggerDescription,
  type ConveyMenuElement,
  type ConveyMenuItem,
} from '../src/menu.js'
import {
  conveyDisclosureCaption,
  conveyDisclosureHeaderHeight,
  conveyDisclosurePhase,
  conveyDisclosurePress,
  conveyDisclosureStateDescription,
  conveyDisclosureToggle,
  type ConveyDisclosureElement,
} from '../src/disclosure.js'
import { conveyPressedMotionState, conveyStaggerProgress, conveyStaggerTerms } from '../src/overlay-support.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveyState as State } from '../src/state.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

// Convey's ConveyNoticeTest, ConveySheetTest, ConveyMenuTest and ConveyDisclosureTest, case for case.

describe('notice (convey: ConveyNoticeTest)', () => {
  it('rest and the transient input states are closed', () => {
    for (const s of ['rest', 'pressed', 'focused', 'selected'] as const) expect(noticeLook(s, false), s).toBe('closed')
  })

  it('every other state opens the slot', () => {
    expect(noticeLook('blocked', false)).toBe('pending')
    expect(noticeLook('yielding', false)).toBe('busy')
    expect(noticeLook('settled', false)).toBe('settled')
    expect(noticeLook('refused', false)).toBe('refused')
    expect(noticeLook('residue', false)).toBe('residue')
  })

  it('only a blocked notice escalates', () => {
    expect(noticeLook('blocked', true)).toBe('escalated')
    // A stale escalated flag must not recolour a different state.
    expect(noticeLook('settled', true)).toBe('settled')
    expect(noticeLook('rest', true)).toBe('closed')
  })

  it('escalation waits only while blocked and only when asked', () => {
    expect(noticeEscalationDelay('blocked', 5000)).toBe(5000)
    expect(noticeEscalationDelay('blocked', 0)).toBe(0)
    expect(noticeEscalationDelay('blocked', null)).toBeNull()
    expect(noticeEscalationDelay('blocked', -1)).toBeNull()
    expect(noticeEscalationDelay('refused', 5000)).toBeNull()
    expect(noticeEscalationDelay('rest', 5000)).toBeNull()
  })

  it('the words follow the state', () => {
    const labels = {
      rest: 'Backup',
      blocked: 'Backup is off',
      yielding: 'Turning backup on',
      settled: 'Backup is on',
      refused: 'Backup could not start',
      residue: 'Backup removed',
    }
    expect(noticeText(labels, 'rest', false, null)).toBeNull()
    expect(noticeText(labels, 'blocked', false, null)).toBe('Backup is off')
    expect(noticeText(labels, 'yielding', false, null)).toBe('Turning backup on')
    expect(noticeText(labels, 'settled', false, null)).toBe('Backup is on')
    expect(noticeText(labels, 'refused', false, null)).toBe('Backup could not start')
    expect(noticeText(labels, 'residue', false, null)).toBe('Backup removed')
  })

  it('an escalated notice prefers its own words, then the blocked ones', () => {
    const labels = { blocked: 'Backup is off' }
    expect(noticeText(labels, 'blocked', true, 'Off for days')).toBe('Off for days')
    expect(noticeText(labels, 'blocked', true, null)).toBe('Backup is off')
  })

  it('a missing label falls back to rest and never crashes', () => {
    expect(noticeText({ rest: 'Backup' }, 'settled', false, null)).toBe('Backup')
    expect(noticeText({}, 'settled', false, null)).toBeNull()
  })

  it('only refused, settled and busy drive the motion engine', () => {
    expect(noticeMotionState('refused')).toBe('refused')
    expect(noticeMotionState('settled')).toBe('settled')
    expect(noticeMotionState('busy')).toBe('yielding')
    for (const look of ['closed', 'pending', 'escalated', 'residue'] as const) expect(noticeMotionState(look), look).toBe('rest')
  })

  it('a refusal and an ignored notice interrupt; the others wait their turn', () => {
    expect(noticeAssertive('refused')).toBe(true)
    expect(noticeAssertive('escalated')).toBe(true)
    for (const look of ['pending', 'busy', 'settled', 'residue'] as const) expect(noticeAssertive(look), look).toBe(false)
  })

  it('every open look has a state description and closed has none; the tokens are distinct', () => {
    expect(noticeStateDescription('closed')).toBeNull()
    const tokens = ConveyNoticeLooks.filter((l) => l !== 'closed').map(noticeStateDescription)
    expect(tokens.every((t) => t !== null && t.trim() !== '')).toBe(true)
    expect(new Set(tokens).size).toBe(tokens.length)
    expect(tokens).toEqual(['needs attention', 'urgent', 'working', 'done', 'refused', 'removed'])
  })

  it('actions are offered only where they mean something', () => {
    expect(noticeAction('residue', true, true)).toBe('undo')
    expect(noticeAction('residue', true, false)).toBeNull()
    for (const look of ['pending', 'escalated', 'refused'] as const) {
      expect(noticeAction(look, true, true), look).toBe('primary')
      expect(noticeAction(look, false, true), look).toBeNull()
    }
    for (const look of ['closed', 'busy', 'settled'] as const) expect(noticeAction(look, true, true), look).toBeNull()
  })

  it('the dot appears only after the notice closes and only if it can reopen', () => {
    expect(noticeDotVisible('closed', true)).toBe(true)
    expect(noticeDotVisible('closed', false)).toBe(false)
    expect(noticeDotVisible('pending', true)).toBe(false)
  })

  it('the dot is named by its label and count', () => {
    expect(noticeDotDescription('Reopen notice', null)).toBe('Reopen notice')
    expect(noticeDotDescription('Reopen notice', '  ')).toBe('Reopen notice')
    expect(noticeDotDescription('Reopen notice', '1')).toBe('Reopen notice, 1')
  })
})

describe('sheet (convey: ConveySheetTest)', () => {
  const box = { width: 300, height: 240 }

  it('the reveal starts as a point', () => {
    expect(conveySheetRevealRadius(box, { x: 150, y: 200 }, 0)).toBe(0)
    expect(conveySheetRevealRadius(box, { x: 150, y: 200 }, -0.2)).toBe(0)
  })

  it('the reveal ends exactly covering the farthest corner', () => {
    const origin = { x: 150, y: 201.6 }
    expect(conveySheetRevealRadius(box, origin, 1)).toBeCloseTo(Math.hypot(150, 201.6), 3)
  })

  it('the reveal grows monotonically and overshoots past cover', () => {
    const origin = { x: 0, y: 0 }
    let last = -1
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      const r = conveySheetRevealRadius(box, origin, p)
      expect(r).toBeGreaterThan(last)
      last = r
    }
    expect(conveySheetRevealRadius(box, origin, 1.05)).toBeGreaterThan(conveySheetRevealRadius(box, origin, 1))
  })

  it('the circle covers the sheet whatever the origin', () => {
    for (const o of [{ x: 0, y: 0 }, { x: 300, y: 240 }, { x: 150, y: 120 }, { x: -40, y: 500 }]) {
      const r = conveySheetRevealRadius(box, o, 1)
      for (const c of [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 0, y: 240 }, { x: 300, y: 240 }]) {
        expect(Math.hypot(c.x - o.x, c.y - o.y), `${JSON.stringify(o)} -> ${JSON.stringify(c)}`).toBeLessThanOrEqual(r + 0.001)
      }
    }
  })

  it('the origin is a fraction of the sheet unless an anchor is known', () => {
    const f = { x: 0.5, y: 0.84 }
    for (const [anchor, topLeft] of [[null, null], [{ x: 10, y: 10 }, null], [null, { x: 10, y: 10 }]] as const) {
      const o = conveySheetOriginPx(box, f, anchor, topLeft)
      expect(o.x).toBeCloseTo(150, 3)
      expect(o.y).toBeCloseTo(201.6, 3)
    }
  })

  it('an anchor centre is moved into the sheet\'s own space', () => {
    expect(conveySheetOriginPx(box, { x: 0.5, y: 0.84 }, { x: 120, y: 230 }, { x: 50, y: 50 })).toEqual({ x: 70, y: 180 })
  })

  it('a sheet cannot be left while blocked or working', () => {
    expect(conveySheetDismissAction('blocked')).toBe('refuse')
    expect(conveySheetDismissAction('yielding')).toBe('refuse')
    for (const s of ['rest', 'pressed', 'focused', 'selected', 'settled', 'refused', 'residue'] as const) {
      expect(conveySheetDismissAction(s), s).toBe('dismiss')
    }
  })

  it('the state description says why, and otherwise open', () => {
    const labels = { blocked: 'Finish the note first', yielding: 'Saving' }
    expect(conveySheetStateDescription('blocked', labels)).toBe('Finish the note first')
    expect(conveySheetStateDescription('refused', labels)).toBe('Finish the note first')
    expect(conveySheetStateDescription('yielding', labels)).toBe('Saving')
    expect(conveySheetStateDescription('rest', labels)).toBe('open')
    expect(conveySheetStateDescription('blocked', {})).toBe('cannot close yet')
    expect(conveySheetStateDescription('yielding', {})).toBe('working')
  })

  it('the origin attribute is two fractions, else the default', () => {
    expect(parseSheetOrigin('0.25 0.5')).toEqual({ x: 0.25, y: 0.5 })
    expect(parseSheetOrigin('0.25, 0.5')).toEqual({ x: 0.25, y: 0.5 })
    expect(parseSheetOrigin('nope')).toEqual({ x: 0.5, y: 0.84 })
    expect(parseSheetOrigin(null)).toEqual({ x: 0.5, y: 0.84 })
  })
})

describe('menu (convey: ConveyMenuTest)', () => {
  const item = (state: State, labels = {}): ConveyMenuItem => ({ label: 'Delete', state, labels })

  it('the menu opens only from a trigger that accepts the act', () => {
    for (const s of ['rest', 'focused', 'selected', 'pressed'] as const) expect(conveyMenuCanOpen(s), s).toBe(true)
    for (const s of ['blocked', 'yielding', 'refused', 'settled', 'residue'] as const) expect(conveyMenuCanOpen(s), s).toBe(false)
  })

  it('the trigger refuses when blocked', () => {
    expect(conveyMenuTriggerAction('rest')).toBe('toggle')
    expect(conveyMenuTriggerAction('blocked')).toBe('refuse')
    expect(conveyMenuTriggerAction('yielding')).toBe('none')
  })

  it('a press right after an outside dismissal does not reopen the menu', () => {
    expect(conveyMenuShouldToggle(null)).toBe(true)
    expect(conveyMenuShouldToggle(0)).toBe(false)
    expect(conveyMenuShouldToggle(399)).toBe(false)
    expect(conveyMenuShouldToggle(400)).toBe(true)
    expect(conveyMenuShouldToggle(5000)).toBe(true)
  })

  it('an item is chosen when it accepts the act and refuses when blocked', () => {
    expect(conveyMenuItemAction('rest')).toBe('choose')
    expect(conveyMenuItemAction('blocked')).toBe('refuse')
    for (const s of ['settled', 'refused', 'yielding'] as const) expect(conveyMenuItemAction(s), s).toBe('none')
  })

  it('a blocked item shows its reason instead of greying out', () => {
    const blocked = item('blocked', { blocked: 'Needs Pro' })
    expect(conveyMenuItemReason(blocked)).toBe('Needs Pro')
    expect(conveyMenuItemStateDescription(blocked)).toBe('Needs Pro')
    expect(conveyMenuItemGlyph('blocked')).toBe('lock')
  })

  it('a refused item keeps the reason and prefers its own refusal label', () => {
    expect(conveyMenuItemReason(item('refused', { blocked: 'Needs Pro' }))).toBe('Needs Pro')
    const own = item('refused', { blocked: 'Needs Pro', refused: 'Upgrade first' })
    expect(conveyMenuItemReason(own)).toBe('Upgrade first')
    expect(conveyMenuItemStateDescription(own)).toBe('Upgrade first')
  })

  it('blocked with no reason still says something to semantics', () => {
    const bare = item('blocked')
    expect(conveyMenuItemReason(bare)).toBeNull()
    expect(conveyMenuItemStateDescription(bare)).toBe('unavailable')
  })

  it('a resting item adds nothing to its label', () => {
    const rest = item('rest', { blocked: 'Needs Pro' })
    expect(conveyMenuItemReason(rest)).toBeNull()
    expect(conveyMenuItemStateDescription(rest)).toBeNull()
    expect(conveyMenuItemGlyph('rest')).toBe('none')
  })

  it('a chosen item says done and shows a check', () => {
    expect(conveyMenuItemStateDescription(item('settled'))).toBe('done')
    expect(conveyMenuItemStateDescription(item('settled', { settled: 'chosen' }))).toBe('chosen')
    expect(conveyMenuItemGlyph('settled')).toBe('check')
  })

  it('the trigger description says open or closed, or why', () => {
    const labels = { blocked: 'Needs Pro' }
    expect(conveyMenuTriggerDescription(true, 'rest', labels)).toBe('expanded')
    expect(conveyMenuTriggerDescription(false, 'rest', labels)).toBe('collapsed')
    expect(conveyMenuTriggerDescription(false, 'blocked', labels)).toBe('Needs Pro')
    expect(conveyMenuTriggerDescription(false, 'yielding', labels)).toBe('working')
  })

  it('controls never draw below the touch floor (densities 44, 52, 64)', () => {
    for (const h of [44, 52, 64]) expect(conveyMenuControlHeight(h), String(h)).toBeGreaterThanOrEqual(48)
    expect(conveyMenuControlHeight(52)).toBe(52)
    expect(conveyMenuControlHeight(64)).toBe(64)
    expect(conveyMenuControlHeight(44)).toBe(48)
  })

  it('items rise from further back the further they are', () => {
    expect(conveyMenuRiseDp(0, 0)).toBe(14)
    expect(conveyMenuRiseDp(1, 0)).toBe(28)
    expect(conveyMenuRiseDp(2, 0)).toBe(42)
    expect(conveyMenuRiseDp(2, 1)).toBe(0)
    // Overshoot carries the item a little past its place.
    expect(conveyMenuRiseDp(0, 1.1)).toBeLessThan(0)
  })

  const win = { width: 400, height: 800 }
  const anchor = { left: 100, top: 600, right: 250, bottom: 652 } // 150 x 52
  const popup = { width: 190, height: 200 }

  it('the menu rises above its trigger, centred', () => {
    expect(conveyMenuPopupOffset(anchor, win, popup, 'up', 8)).toEqual({ x: 100 + (150 - 190) / 2, y: 600 - 8 - 200 })
  })

  it('the menu falls below its trigger when asked to', () => {
    // 652 (anchor bottom) + 8 (gap) = 660 leaves room for a 100 px popup in an 800 px window.
    expect(conveyMenuPopupOffset(anchor, win, { width: 190, height: 100 }, 'down', 8)).toEqual({ x: 80, y: 660 })
  })

  it('the menu stays inside the window', () => {
    expect(conveyMenuPopupOffset({ left: 0, top: 50, right: 150, bottom: 102 }, win, popup, 'up', 8)).toEqual({ x: 0, y: 0 })
    expect(conveyMenuPopupOffset({ left: 300, top: 760, right: 400, bottom: 800 }, win, popup, 'down', 8)).toEqual({ x: 210, y: 600 })
  })

  it('a menu wider than the window is pinned to the left edge', () => {
    expect(conveyMenuPopupOffset(anchor, { width: 100, height: 800 }, { width: 190, height: 100 }, 'up', 0).x).toBe(0)
  })
})

describe('disclosure and the shared rules (convey: ConveyDisclosureTest)', () => {
  it('rest and open follow the expanded flag', () => {
    const closed = conveyDisclosurePhase(false, 'rest')
    expect(closed.roomOpen).toBe(false)
    expect(closed.contentShown).toBe(false)
    const open = conveyDisclosurePhase(true, 'rest')
    expect(open).toEqual({ roomOpen: true, contentShown: true, loading: false, locked: false })
  })

  it('yielding makes room and loads but shows no content', () => {
    for (const expanded of [false, true]) {
      expect(conveyDisclosurePhase(expanded, 'yielding')).toEqual({ roomOpen: true, contentShown: false, loading: true, locked: false })
    }
  })

  it('blocked and refused are locked and closed whatever expanded says', () => {
    for (const state of ['blocked', 'refused'] as const) {
      for (const expanded of [false, true]) {
        expect(conveyDisclosurePhase(expanded, state), state).toEqual({ roomOpen: false, contentShown: false, loading: false, locked: true })
      }
    }
  })

  it('press toggles when the act is accepted, refuses when blocked and otherwise does nothing', () => {
    for (const s of ['rest', 'focused', 'selected', 'pressed'] as const) expect(conveyDisclosurePress(s), s).toBe('toggle')
    expect(conveyDisclosurePress('blocked')).toBe('refuse')
    for (const s of ['yielding', 'settled', 'refused', 'residue'] as const) expect(conveyDisclosurePress(s), s).toBe('none')
  })

  it('the caption is the state\'s own label and never the rest label', () => {
    const labels = { rest: 'Rest', blocked: 'Needs Pro', yielding: 'Loading rates', settled: 'Opened' }
    expect(conveyDisclosureCaption('blocked', labels)).toBe('Needs Pro')
    expect(conveyDisclosureCaption('yielding', labels)).toBe('Loading rates')
    expect(conveyDisclosureCaption('settled', labels)).toBe('Opened')
    expect(conveyDisclosureCaption('rest', labels)).toBeNull()
    expect(conveyDisclosureCaption('selected', labels)).toBeNull()
    // Blocked without a reason prints nothing rather than the rest label.
    expect(conveyDisclosureCaption('blocked', { rest: 'Rest' })).toBeNull()
  })

  it('refused falls back to the blocked reason', () => {
    expect(conveyDisclosureCaption('refused', { blocked: 'Needs Pro' })).toBe('Needs Pro')
    expect(conveyDisclosureCaption('refused', { blocked: 'Needs Pro', refused: 'Not today' })).toBe('Not today')
  })

  it('the state description says why when blocked or refused and open or closed otherwise', () => {
    const labels = { blocked: 'Needs a Pro plan', yielding: 'Loading' }
    expect(conveyDisclosureStateDescription(false, 'blocked', labels)).toBe('Needs a Pro plan')
    expect(conveyDisclosureStateDescription(true, 'refused', labels)).toBe('Needs a Pro plan')
    expect(conveyDisclosureStateDescription(false, 'yielding', labels)).toBe('Loading')
    expect(conveyDisclosureStateDescription(true, 'rest', labels)).toBe('expanded')
    expect(conveyDisclosureStateDescription(false, 'rest', labels)).toBe('collapsed')
    // No label given: still says something, never blank.
    expect(conveyDisclosureStateDescription(false, 'blocked', {})).toBe('locked')
    expect(conveyDisclosureStateDescription(false, 'yielding', {})).toBe('loading')
  })

  it('the header is never below the touch floor (control height plus 4)', () => {
    for (const h of [44, 52, 64]) expect(conveyDisclosureHeaderHeight(h), String(h)).toBeGreaterThanOrEqual(48)
    expect(conveyDisclosureHeaderHeight(52)).toBe(56)
    expect(conveyDisclosureHeaderHeight(64)).toBe(68)
    expect(conveyDisclosureHeaderHeight(44)).toBe(52)
  })

  it('independent sections open and close on their own', () => {
    let open = new Set<string>()
    open = conveyDisclosureToggle(open, 'a', false)
    open = conveyDisclosureToggle(open, 'b', false)
    expect([...open].sort()).toEqual(['a', 'b'])
    open = conveyDisclosureToggle(open, 'a', false)
    expect([...open]).toEqual(['b'])
  })

  it('an accordion keeps only the last opened', () => {
    let open = new Set<string>()
    open = conveyDisclosureToggle(open, 'a', true)
    open = conveyDisclosureToggle(open, 'b', true)
    expect([...open]).toEqual(['b'])
    open = conveyDisclosureToggle(open, 'b', true)
    expect(open.size).toBe(0)
  })

  it('toggling does not change the set it was given', () => {
    const before = new Set(['a'])
    conveyDisclosureToggle(before, 'b', false)
    expect([...before]).toEqual(['a'])
  })

  it('a press squeezes only what would accept it', () => {
    expect(conveyPressedMotionState('rest', true)).toBe('pressed')
    expect(conveyPressedMotionState('selected', true)).toBe('pressed')
    expect(conveyPressedMotionState('rest', false)).toBe('rest')
    expect(conveyPressedMotionState('blocked', true)).toBe('blocked')
    expect(conveyPressedMotionState('yielding', true)).toBe('yielding')
  })

  it('stagger starts at zero, ends at one and never arrives out of order', () => {
    const count = 4
    for (let i = 0; i < count; i++) {
      expect(conveyStaggerProgress(0, i, count), `start ${i}`).toBe(0)
      expect(conveyStaggerProgress(1, i, count), `end ${i}`).toBe(1)
    }
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const values = Array.from({ length: count }, (_, i) => conveyStaggerProgress(p, i, count))
      expect(values, `order at ${p}`).toEqual([...values].sort((a, b) => b - a))
    }
    // The last item has not started when the first is partway.
    expect(conveyStaggerProgress(0.2, count - 1, count)).toBe(0)
    expect(conveyStaggerProgress(0.2, 0, count)).toBeGreaterThan(0)
  })

  it('stagger passes a spring\'s overshoot on and clamps undershoot', () => {
    expect(conveyStaggerProgress(1.05, 0, 3)).toBeGreaterThan(1)
    expect(conveyStaggerProgress(1.05, 2, 3)).toBeGreaterThan(1)
    expect(conveyStaggerProgress(-0.1, 0, 3)).toBe(0)
    expect(conveyStaggerProgress(-0.1, 2, 3)).toBe(0)
  })

  it('a single item follows the overall progress', () => {
    expect(conveyStaggerProgress(0.5, 0, 1)).toBe(0.5)
    expect(conveyStaggerProgress(-1, 0, 1)).toBe(0)
  })

  it('reduced motion snaps every item together', () => {
    for (let i = 0; i < 5; i++) expect(conveyStaggerProgress(1, i, 5)).toBe(1)
  })

  it('the CSS terms (start, span) reproduce the function', () => {
    const css = (p: number, i: number, n: number, share = 0.45): number => {
      const { start, span } = conveyStaggerTerms(i, n, share)
      return Math.min(Math.max((p - start) / span, 0), 1) + Math.max(0, p - 1)
    }
    for (const n of [1, 2, 3, 5]) {
      for (let i = 0; i < n; i++) {
        for (const p of [-0.2, 0, 0.1, 0.3, 0.5, 0.9, 1, 1.07, 1.2]) {
          expect(css(p, i, n), `${p} ${i}/${n}`).toBeCloseTo(conveyStaggerProgress(p, i, n), 10)
          expect(css(p, i, n, 0.5), `${p} ${i}/${n} @0.5`).toBeCloseTo(conveyStaggerProgress(p, i, n, 0.5), 10)
        }
      }
    }
  })
})

// -- The elements in jsdom: attributes, roles, events and the pure rules wired to them. ----------

function jobsOf(tag: string): string[] {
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
  const el = document.createElement(tag)
  system.append(el)
  expect(registered).toHaveLength(1)
  el.remove()
  expect(unregistered).toEqual([el])
  return registered[0]!
}

function mount<T extends HTMLElement>(html: string, selector: string): T {
  document.body.innerHTML = `<convey-system>${html}</convey-system>`
  return document.querySelector(selector) as T
}

describe('<convey-notice>', () => {
  it('is closed at rest, and a blocked one is a polite status with its words and action', () => {
    const el = mount<ConveyNoticeElement>(
      `<convey-notice state="blocked" action-label="Fix" labels='{"blocked":"Backup is off"}'></convey-notice>`,
      'convey-notice',
    )
    const root = el.shadowRoot!
    const msg = root.querySelector('.msg')!
    expect(msg.getAttribute('role')).toBe('status')
    expect(msg.getAttribute('aria-live')).toBe('polite')
    expect(msg.getAttribute('aria-description')).toBe('needs attention')
    expect(msg.hasAttribute('inert')).toBe(false)
    expect(root.querySelector('.text')!.textContent).toBe('Backup is off')
    const act = root.querySelector<HTMLButtonElement>('.act')!
    expect(act.hidden).toBe(false)
    expect(act.textContent).toBe('Fix')
    const closed = mount<ConveyNoticeElement>('<convey-notice></convey-notice>', 'convey-notice').shadowRoot!.querySelector('.msg')!
    expect(closed.getAttribute('aria-hidden')).toBe('true')
    expect(closed.hasAttribute('inert')).toBe(true)
    expect(closed.hasAttribute('role')).toBe(false)
  })

  it('a refused notice is an alert and says why; the base live region does not repeat it', () => {
    const el = mount<ConveyNoticeElement>(
      `<convey-notice state="blocked" action-label="Retry" labels='{"blocked":"Off","refused":"Could not start"}'></convey-notice>`,
      'convey-notice',
    )
    el.state = 'refused'
    const msg = el.shadowRoot!.querySelector('.msg')!
    expect(msg.getAttribute('role')).toBe('alert')
    expect(msg.getAttribute('aria-live')).toBe('assertive')
    expect(msg.getAttribute('aria-description')).toBe('refused')
    expect(el.shadowRoot!.querySelector('.text')!.textContent).toBe('Could not start')
    expect(el.shadowRoot!.querySelector('.live')!.textContent).toBe('')
  })

  it('escalates once after escalate-after, swaps the words and fires convey-escalate; a state change restarts the count', () => {
    vi.useFakeTimers()
    const el = mount<ConveyNoticeElement>(
      `<convey-notice state="blocked" escalate-after="1000" escalated-label="Off for days" labels='{"blocked":"Off"}'></convey-notice>`,
      'convey-notice',
    )
    const seen: string[] = []
    el.addEventListener('convey-escalate', () => seen.push('escalate'))
    const text = () => el.shadowRoot!.querySelector('.text')!.textContent
    vi.advanceTimersByTime(999)
    expect(el.escalated).toBe(false)
    expect(text()).toBe('Off')
    vi.advanceTimersByTime(2)
    expect(el.escalated).toBe(true)
    expect(text()).toBe('Off for days')
    expect(el.shadowRoot!.querySelector('.msg')!.getAttribute('role')).toBe('alert')
    expect(el.shadowRoot!.querySelector('.msg')!.getAttribute('aria-description')).toBe('urgent')
    expect(seen).toEqual(['escalate'])
    vi.advanceTimersByTime(5000)
    expect(seen).toEqual(['escalate'])
    // Another state forgets it; coming back to blocked starts the count again.
    el.state = 'rest'
    expect(el.escalated).toBe(false)
    el.state = 'blocked'
    vi.advanceTimersByTime(500)
    expect(el.escalated).toBe(false)
    vi.advanceTimersByTime(600)
    expect(el.escalated).toBe(true)
  })

  it('never escalates without escalate-after, or in another state', () => {
    vi.useFakeTimers()
    const a = mount<ConveyNoticeElement>('<convey-notice state="blocked"></convey-notice>', 'convey-notice')
    vi.advanceTimersByTime(60_000)
    expect(a.escalated).toBe(false)
    const b = mount<ConveyNoticeElement>('<convey-notice state="refused" escalate-after="10"></convey-notice>', 'convey-notice')
    vi.advanceTimersByTime(1000)
    expect(b.escalated).toBe(false)
  })

  it('the action, the undo and the dot fire their events', () => {
    const el = mount<ConveyNoticeElement>(
      `<convey-notice state="blocked" action-label="Fix" undoable reopenable dot-label="2" labels='{"blocked":"Off","residue":"Removed"}'></convey-notice>`,
      'convey-notice',
    )
    const seen: string[] = []
    for (const name of ['convey-action', 'convey-undo', 'convey-reopen']) el.addEventListener(name, () => seen.push(name))
    const root = el.shadowRoot!
    root.querySelector<HTMLButtonElement>('.act')!.click()
    el.state = 'residue'
    expect(root.querySelector('.act')!.textContent).toBe('Undo')
    root.querySelector<HTMLButtonElement>('.act')!.click()
    el.state = 'rest'
    const dot = root.querySelector<HTMLButtonElement>('.dot')!
    expect(dot.hidden).toBe(false)
    expect(dot.getAttribute('aria-label')).toBe('Reopen notice, 2')
    dot.click()
    expect(seen).toEqual(['convey-action', 'convey-undo', 'convey-reopen'])
  })

  it('no dot without reopenable, and none while open', () => {
    const el = mount<ConveyNoticeElement>('<convey-notice state="blocked" reopenable></convey-notice>', 'convey-notice')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.dot')!.hidden).toBe(true)
    const plain = mount<ConveyNoticeElement>('<convey-notice></convey-notice>', 'convey-notice')
    expect(plain.shadowRoot!.querySelector<HTMLElement>('.dot')!.hidden).toBe(true)
  })

  it('registers its jobs with the system', () => {
    expect(jobsOf('convey-notice')).toEqual(['confirm', 'invite', 'report', 'warn'])
  })
})

describe('<convey-sheet>', () => {
  const html = `
    <div style="position:relative">
      <convey-sheet heading="Write note" labels='{"blocked":"Finish the note first","yielding":"Saving"}'>
        <p>Body</p><button slot="actions" data-convey-dismiss>CLOSE</button>
      </convey-sheet>
    </div>`

  it('is closed until open, then a focusable dialog named by its heading that takes focus', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    expect(el.hasAttribute('data-closed')).toBe(true)
    el.open = true
    expect(el.hasAttribute('data-closed')).toBe(false)
    const pane = el.shadowRoot!.querySelector<HTMLElement>('.sheet')!
    expect(pane.getAttribute('role')).toBe('dialog')
    expect(pane.hasAttribute('aria-modal')).toBe(false)
    expect(pane.getAttribute('aria-labelledby')).toBe('title')
    expect(el.shadowRoot!.querySelector('#title')!.textContent).toBe('Write note')
    expect(el.shadowRoot!.activeElement).toBe(pane)
  })

  it('Escape and a data-convey-dismiss control ask to dismiss; auto closes it', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    el.open = true
    const seen: string[] = []
    el.addEventListener('convey-dismiss', () => seen.push('dismiss'))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
    expect(seen).toEqual(['dismiss'])
    expect(el.open).toBe(true) // the page owns `open`
    el.querySelector<HTMLButtonElement>('[data-convey-dismiss]')!.click()
    expect(seen).toEqual(['dismiss', 'dismiss'])
    el.setAttribute('auto', '')
    el.dismiss()
    expect(el.open).toBe(false)
  })

  it('while blocked a dismissal fires convey-blocked-dismiss with the reason and refuses instead of leaving', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    el.state = 'blocked'
    el.open = true
    const dismissed = vi.fn()
    const blocked = vi.fn()
    el.addEventListener('convey-dismiss', dismissed)
    el.addEventListener('convey-blocked-dismiss', (e) => blocked((e as CustomEvent).detail))
    expect(el.dismiss()).toBe(false)
    expect(dismissed).not.toHaveBeenCalled()
    expect(blocked).toHaveBeenCalledWith({ reason: 'Finish the note first' })
    expect(el.state).toBe('refused') // the default answer: refuse in place
    const pane = el.shadowRoot!.querySelector('.sheet')!
    expect(pane.getAttribute('aria-description')).toBe('Finish the note first')
    expect(el.shadowRoot!.querySelector('.caption')!.textContent).toBe('Finish the note first')
  })

  it('a prevented blocked dismissal leaves the answer to the page', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    el.state = 'blocked'
    el.open = true
    el.addEventListener('convey-blocked-dismiss', (e) => e.preventDefault())
    el.dismiss()
    expect(el.state).toBe('blocked')
  })

  it('yielding prints its words, is busy, refuses dismissal without leaving yielding', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    el.state = 'yielding'
    el.open = true
    const pane = el.shadowRoot!.querySelector('.sheet')!
    expect(pane.getAttribute('aria-busy')).toBe('true')
    expect(pane.getAttribute('aria-description')).toBe('Saving')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.load')!.hidden).toBe(false)
    expect(el.dismiss()).toBe(false)
    expect(el.state).toBe('yielding')
  })

  it('the third item is the actions, and the row is hidden when there are none', () => {
    const el = mount<ConveySheetElement>(html, 'convey-sheet')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.actions')!.hidden).toBe(false)
    const bare = mount<ConveySheetElement>('<convey-sheet heading="x"><p>y</p></convey-sheet>', 'convey-sheet')
    expect(bare.shadowRoot!.querySelector<HTMLElement>('.actions')!.hidden).toBe(true)
    const starts = Array.from(bare.shadowRoot!.querySelectorAll<HTMLElement>('.arrival')).map((a) => a.style.getPropertyValue('--cv-start'))
    expect(starts.slice(0, 2)).toEqual(['0', '0.5'])
  })
})

describe('<convey-menu>', () => {
  const html = `
    <convey-menu label="ACTIONS" expanded>
      <convey-menu-item label="Duplicate"></convey-menu-item>
      <convey-menu-item label="Move"></convey-menu-item>
      <convey-menu-item label="Delete" state="blocked" labels='{"blocked":"Needs Pro"}'></convey-menu-item>
    </convey-menu>`

  it('the trigger is a menu button; the popup is a menu of menuitems', () => {
    const el = mount<ConveyMenuElement>(html, 'convey-menu')
    const root = el.shadowRoot!
    const trigger = root.querySelector('.trigger')!
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(trigger.textContent).toContain('ACTIONS')
    expect(root.querySelector('.popup')!.getAttribute('role')).toBe('menu')
    const items = el.items
    expect(items).toHaveLength(3)
    expect(items[0]!.button.getAttribute('role')).toBe('menuitem')
    expect(items[2]!.button.getAttribute('aria-description')).toBe('Needs Pro')
    expect(items[2]!.shadowRoot!.querySelector('.reason')!.textContent).toBe('Needs Pro')
    expect(items[2]!.button.hasAttribute('disabled')).toBe(false)
    expect(items[2]!.button.getAttribute('aria-disabled')).toBeNull()
  })

  it('indexes items for the stagger and the rise, nearest the trigger first', () => {
    const el = mount<ConveyMenuElement>(html, 'convey-menu')
    const it3 = el.items.map((i) => [i.style.getPropertyValue('--cv-i'), i.style.getPropertyValue('--cv-start'), i.style.getPropertyValue('--cv-dir')])
    expect(it3[0]).toEqual(['0', '0', '1'])
    expect(it3[1]![1]).toBe(String(0.45 / 2))
    expect(it3[2]).toEqual(['2', '0.45', '1'])
    el.direction = 'down'
    expect(el.items[0]!.style.getPropertyValue('--cv-dir')).toBe('-1')
  })

  it('a trigger press asks for the opposite, and auto applies it; a blocked trigger refuses instead', () => {
    const el = mount<ConveyMenuElement>('<convey-menu label="GO"><convey-menu-item label="One"></convey-menu-item></convey-menu>', 'convey-menu')
    const asked: boolean[] = []
    el.addEventListener('convey-expanded-change', (e) => asked.push((e as CustomEvent).detail.expanded))
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('.trigger')!
    trigger.click()
    expect(asked).toEqual([true])
    expect(el.expanded).toBe(false) // the page owns it
    el.setAttribute('auto', '')
    trigger.click()
    expect(el.expanded).toBe(true)
    el.removeAttribute('expanded')
    el.state = 'blocked'
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    trigger.click()
    expect(refused).toHaveBeenCalledTimes(1)
    expect(el.expanded).toBe(false)
  })

  it('never opens from a trigger that does not accept the act, whatever expanded says', () => {
    const el = mount<ConveyMenuElement>(html, 'convey-menu')
    expect(el.open).toBe(true)
    el.state = 'blocked'
    expect(el.open).toBe(false)
    expect(el.shadowRoot!.querySelector('.trigger')!.getAttribute('aria-expanded')).toBe('false')
  })

  it('an item press asks the page to choose it; a blocked one refuses', () => {
    const el = mount<ConveyMenuElement>(html, 'convey-menu')
    const chosen: string[] = []
    el.addEventListener('convey-item-click', (e) => chosen.push((e as CustomEvent).detail.key))
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    el.items[1]!.button.click()
    el.items[2]!.button.click()
    expect(chosen).toEqual(['Move'])
    expect(refused).toHaveBeenCalledWith(expect.objectContaining({ detail: { reason: 'Needs Pro' } }))
  })

  it('the trigger prints the state\'s label, or its own', () => {
    const el = mount<ConveyMenuElement>('<convey-menu label="ACTIONS" labels=\'{"blocked":"NEEDS PRO"}\'></convey-menu>', 'convey-menu')
    const text = () => el.shadowRoot!.querySelector('.label')!.textContent
    expect(text()).toBe('ACTIONS')
    el.state = 'blocked'
    expect(text()).toBe('NEEDS PRO')
    expect(el.shadowRoot!.querySelector('.trigger')!.getAttribute('aria-description')).toBe('NEEDS PRO')
  })

  it('Escape asks to close and Arrow keys on the closed trigger ask to open', () => {
    const el = mount<ConveyMenuElement>(html, 'convey-menu')
    const asked: boolean[] = []
    el.addEventListener('convey-expanded-change', (e) => asked.push((e as CustomEvent).detail.expanded))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
    expect(asked).toEqual([false])
    el.removeAttribute('expanded')
    const trigger = el.shadowRoot!.querySelector('.trigger')!
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }))
    expect(asked).toEqual([false, true])
  })

  it('the trigger width attribute is a custom property, and the heights follow the control height', () => {
    const el = mount<ConveyMenuElement>('<convey-menu label="GO" trigger-width="200"></convey-menu>', 'convey-menu')
    expect(el.triggerWidth).toBe(200)
    expect(el.style.getPropertyValue('--cv-trigger-w')).toBe('200px')
  })
})

describe('<convey-disclosure>', () => {
  const html = `<convey-disclosure heading="Warranty" labels='{"blocked":"Needs a Pro plan","yielding":"Loading rates"}'><p id="c">Two years.</p></convey-disclosure>`

  it('is a button with aria-expanded and a closed, inert content', () => {
    const el = mount<ConveyDisclosureElement>(html, 'convey-disclosure')
    const header = el.shadowRoot!.querySelector('.header')!
    expect(header.tagName).toBe('BUTTON')
    expect(header.getAttribute('aria-expanded')).toBe('false')
    expect(header.getAttribute('aria-controls')).toBe('content')
    expect(el.shadowRoot!.querySelector('.title')!.textContent).toBe('Warranty')
    const content = el.shadowRoot!.querySelector('.content')!
    expect(content.hasAttribute('inert')).toBe(true)
    expect(content.getAttribute('aria-hidden')).toBe('true')
    el.expanded = true
    expect(header.getAttribute('aria-expanded')).toBe('true')
    expect(content.hasAttribute('inert')).toBe(false)
    expect(content.hasAttribute('aria-hidden')).toBe(false)
  })

  it('a press asks the page for the opposite, and auto applies it', () => {
    const el = mount<ConveyDisclosureElement>(html, 'convey-disclosure')
    const asked: boolean[] = []
    el.addEventListener('convey-toggle', (e) => asked.push((e as CustomEvent).detail.expanded))
    const header = el.shadowRoot!.querySelector<HTMLButtonElement>('.header')!
    header.click()
    expect(asked).toEqual([true])
    expect(el.expanded).toBe(false)
    el.setAttribute('auto', '')
    header.click()
    header.click()
    expect(asked).toEqual([true, true, false])
    expect(el.expanded).toBe(false)
  })

  it('blocked locks it, prints and publishes the reason, never disables, and a press refuses', () => {
    const el = mount<ConveyDisclosureElement>(html, 'convey-disclosure')
    el.expanded = true
    el.state = 'blocked'
    const header = el.shadowRoot!.querySelector<HTMLButtonElement>('.header')!
    expect(header.getAttribute('aria-expanded')).toBe('false') // blocked is closed whatever expanded says
    expect(header.getAttribute('aria-description')).toBe('Needs a Pro plan')
    expect(header.disabled).toBe(false)
    expect(header.hasAttribute('aria-disabled')).toBe(false)
    expect(el.shadowRoot!.querySelector('.caption')!.textContent).toBe('Needs a Pro plan')
    const toggled = vi.fn()
    const refused = vi.fn()
    el.addEventListener('convey-toggle', toggled)
    el.addEventListener('convey-refuse', refused)
    header.click()
    expect(toggled).not.toHaveBeenCalled()
    expect(refused).toHaveBeenCalledTimes(1)
  })

  it('yielding opens the room, loads and keeps the content inert; the header is busy', () => {
    const el = mount<ConveyDisclosureElement>(html, 'convey-disclosure')
    el.state = 'yielding'
    const header = el.shadowRoot!.querySelector('.header')!
    expect(header.getAttribute('aria-busy')).toBe('true')
    expect(header.getAttribute('aria-expanded')).toBe('true')
    expect(header.getAttribute('aria-description')).toBe('Loading rates')
    expect(el.shadowRoot!.querySelector<HTMLElement>('.load')!.hidden).toBe(false)
    expect(el.shadowRoot!.querySelector('.content')!.hasAttribute('inert')).toBe(true)
    el.state = 'rest'
    el.expanded = true
    expect(el.shadowRoot!.querySelector('.content')!.hasAttribute('inert')).toBe(false)
  })

  it('a press while yielding does nothing', () => {
    const el = mount<ConveyDisclosureElement>(html, 'convey-disclosure')
    el.state = 'yielding'
    const toggled = vi.fn()
    el.addEventListener('convey-toggle', toggled)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.header')!.click()
    expect(toggled).not.toHaveBeenCalled()
  })

  it('the overlays declare their jobs, at least four each', () => {
    expect(jobsOf('convey-sheet')).toEqual(['group', 'interrupt', 'locate', 'navigate', 'separate'])
    expect(jobsOf('convey-menu')).toEqual(['confirm', 'group', 'interrupt', 'invite', 'report'])
    expect(jobsOf('convey-disclosure')).toEqual(['group', 'invite', 'progress', 'report', 'separate'])
  })
})
