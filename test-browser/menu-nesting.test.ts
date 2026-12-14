import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/menu.js'
import type { ConveyMenuElement, ConveyMenuItemElement } from '../src/menu.js'

// Menu icons, rail and nested options against a real layout, real animations and real focus (docs/MENU.md).

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const wait = { timeout: 3000, interval: 50 }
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
    const running = allAnimations(document.body).filter((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState !== 'finished')
    if (running.length === 0) break
    await Promise.all(running.map((a) => a.finished.catch(() => undefined)))
    await frame()
  }
  await frame()
}

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = (html: string): ConveyMenuElement => {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px"><div style="height:300px"></div>${html}<div style="height:300px"></div></convey-system>`
  return document.querySelector('convey-menu') as ConveyMenuElement
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const rect = (el: Element) => el.getBoundingClientRect()
const shown = (el: Element): boolean => getComputedStyle(el).display !== 'none' && rect(el).height > 0

const nested = (attrs = '', parentAttrs = '') => `
  <convey-menu label="ACTIONS" auto ${attrs}>
    <convey-menu-item label="Open" icon="O"></convey-menu-item>
    <convey-menu-item key="more" label="More" ${parentAttrs}>
      <convey-menu-item label="Sub one"></convey-menu-item>
      <convey-menu-item label="Sub two">
        <convey-menu-item label="Deep"></convey-menu-item>
      </convey-menu-item>
    </convey-menu-item>
    <convey-menu-item label="Plain"></convey-menu-item>
  </convey-menu>`

describe('menu icons', () => {
  it('draws an icon before the label and lets text-only items mix in', async () => {
    const el = mount(nested('expanded'))
    await settled()
    const [open, , plain] = el.items as [ConveyMenuItemElement, ConveyMenuItemElement, ConveyMenuItemElement]
    expect(shown(q(open, '.icon'))).toBe(true)
    expect(q(open, '.icon').textContent).toBe('O')
    expect(rect(q(open, '.icon')).right).toBeLessThanOrEqual(rect(q(open, '.label')).left)
    expect(shown(q(plain, '.icon'))).toBe(false)
  })

  it('an icon-only trigger is a square icon control named by its label', async () => {
    const el = mount('<convey-menu label="Actions" icon="+" icon-only auto><convey-menu-item label="One"></convey-menu-item></convey-menu>')
    await settled()
    expect(rect(el.trigger).width).toBeCloseTo(rect(el.trigger).height, 0)
    expect(rect(el.trigger).height).toBeCloseTo(52, 0)
    expect(el.trigger.getAttribute('aria-label')).toBe('Actions')
    expect(shown(q(el, '.label'))).toBe(false)
    await userEvent.click(el.trigger)
    await settled()
    expect(el.expanded).toBe(true)
  })
})

describe('inline expand', () => {
  it('unfolds children indented 16px per depth, reports aria-expanded, and never fires the item event for a parent', async () => {
    const el = mount(nested('expanded'))
    await settled()
    const [, more] = el.items as [ConveyMenuItemElement, ConveyMenuItemElement]
    const chosen = vi.fn()
    el.addEventListener('convey-item-click', chosen)
    expect(more.button.getAttribute('aria-expanded')).toBe('false')
    expect(shown(q(more, '.kids'))).toBe(false)
    await userEvent.click(more.button)
    await settled()
    expect(more.button.getAttribute('aria-expanded')).toBe('true')
    expect(chosen).not.toHaveBeenCalled()
    const [one, two] = more.childItems as [ConveyMenuItemElement, ConveyMenuItemElement]
    expect(rect(one).left - rect(more).left).toBeCloseTo(16, 0)
    await userEvent.click(two.button)
    await settled()
    expect(rect(two.childItems[0]!).left - rect(more).left).toBeCloseTo(32, 0)
    await userEvent.click(one.button)
    expect(chosen).toHaveBeenCalledTimes(1)
    expect((chosen.mock.calls[0]![0] as CustomEvent).detail.key).toBe('Sub one')
  })

  it('folds with an animation: aria-expanded is false at once, the children stay (unreachable) while folding, then are gone', async () => {
    const el = mount(nested('expanded'))
    await settled()
    const more = el.items[1]!
    more.button.click()
    await settled()
    const kids = q<HTMLElement>(more, '.kids')
    expect(shown(kids)).toBe(true)
    const before = rect(kids).height
    more.button.click() // synchronous: the first frame of the fold
    expect(more.button.getAttribute('aria-expanded')).toBe('false')
    expect(kids.hasAttribute('data-closing')).toBe(true)
    expect(kids.inert).toBe(true)
    expect(getComputedStyle(kids).display).not.toBe('none')
    await vi.waitFor(() => expect(getComputedStyle(kids).display).toBe('none'), wait)
    expect(kids.hasAttribute('data-closing')).toBe(false)
    expect(before).toBeGreaterThan(0)
  })

  it('folding a parent folds its expanded descendants with it', async () => {
    const el = mount(nested('expanded'))
    await settled()
    const more = el.items[1]!
    more.button.click()
    more.childItems[1]!.button.click()
    await settled()
    const deepKids = q<HTMLElement>(more.childItems[1]!, '.kids')
    expect(shown(deepKids)).toBe(true)
    more.button.click()
    expect(more.button.getAttribute('aria-expanded')).toBe('false')
    await vi.waitFor(() => expect(shown(q(more, '.kids'))).toBe(false), wait)
    expect(shown(deepKids)).toBe(false)
  })

  it('works in a rail up: the children stack under their parent (toward the trigger), indented', async () => {
    const el = mount(nested('unfold="up" expanded'))
    await settled()
    const more = el.items[1]!
    more.button.click()
    await settled()
    const [one, two] = more.childItems as [ConveyMenuItemElement, ConveyMenuItemElement]
    expect(rect(more.button).bottom).toBeLessThanOrEqual(rect(two).top + 1)
    expect(rect(two).bottom).toBeLessThanOrEqual(rect(one).top + 1) // child 0 is nearest the trigger
    expect(rect(q(one, '.icon')).left - rect(q(more, '.icon')).left).toBeCloseTo(16, 0)
  })

  it('a blocked parent refuses and does not expand', async () => {
    const el = mount(nested('expanded', 'state="blocked" labels=\'{"blocked":"Needs Pro"}\''))
    await settled()
    const more = el.items[1]!
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    await userEvent.click(more.button)
    expect(refused).toHaveBeenCalledTimes(1)
    expect(more.expanded).toBe(false)
  })

  it('opens folded again after it has fully closed', async () => {
    const el = mount(nested('expanded'))
    await settled()
    el.items[1]!.button.click()
    await settled()
    el.expanded = false
    await settled()
    await vi.waitFor(() => expect(el.items[1]!.expanded).toBe(false), wait)
  })
})

describe('drill', () => {
  const drill = nested('expanded', 'nested="drill"')

  it('folds the list to the children with a back row first, then goes back', async () => {
    const el = mount(drill)
    await settled()
    const [open, more] = el.items as [ConveyMenuItemElement, ConveyMenuItemElement]
    const back = q<ConveyMenuItemElement>(el, '.back')
    expect(back.hidden).toBe(true)
    const chosen = vi.fn()
    el.addEventListener('convey-item-click', chosen)
    await userEvent.click(more.button)
    await settled()
    expect(chosen).not.toHaveBeenCalled()
    expect(shown(open)).toBe(false)
    expect(shown(more.button)).toBe(false)
    expect(back.hidden).toBe(false)
    expect(q(back, '.label').textContent).toBe('Back')
    const one = more.childItems[0]!
    expect(rect(back).top).toBeLessThan(rect(one).top) // the back row is at the top (unfolding up)
    expect(back.shadowRoot!.activeElement).toBe(back.button) // focus follows to the back row
    await userEvent.click(back.button)
    await settled()
    expect(back.hidden).toBe(true)
    expect(shown(open)).toBe(true)
    expect(more.shadowRoot!.activeElement).toBe(more.button)
  })

  it('goes any depth, with a custom back label; Left and Escape go back one level, Escape at the top closes', async () => {
    const el = mount(`
      <convey-menu label="GO" auto expanded back-label="Up a level" direction="down">
        <convey-menu-item label="A" nested="drill">
          <convey-menu-item label="B" nested="drill"><convey-menu-item label="C"></convey-menu-item></convey-menu-item>
        </convey-menu-item>
      </convey-menu>`)
    await settled()
    const a = el.items[0]!
    const b = a.childItems[0]!
    const c = b.childItems[0]!
    const back = q<ConveyMenuItemElement>(el, '.back')
    await userEvent.click(a.button)
    await settled()
    expect(q(back, '.label').textContent).toBe('Up a level')
    expect(rect(back).top).toBeLessThan(rect(b).top) // down: the back row is nearest the trigger, on top
    await userEvent.click(b.button)
    await settled()
    expect(shown(c)).toBe(true)
    expect(shown(b.button)).toBe(false)
    await userEvent.keyboard('{ArrowLeft}')
    await settled()
    expect(shown(b)).toBe(true)
    expect(shown(c)).toBe(false)
    await userEvent.keyboard('{Escape}')
    await settled()
    expect(shown(a.button)).toBe(true)
    expect(el.expanded).toBe(true)
    await userEvent.keyboard('{Escape}')
    expect(el.expanded).toBe(false)
  })

  it('opens at the top level after closing, and a stale path falls back to the deepest level that exists', async () => {
    const el = mount(drill)
    await settled()
    const more = el.items[1]!
    more.button.click()
    await settled()
    more.remove() // the drilled item vanishes: the menu is back at the top
    await frame()
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.back').hidden).toBe(true), wait)
    expect(shown(el.items[0]!)).toBe(true)
  })

  it('resets after it fully closes', async () => {
    const el = mount(drill)
    await settled()
    el.items[1]!.button.click()
    await settled()
    el.expanded = false
    await settled()
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.back').hidden).toBe(true), wait)
    el.expanded = true
    await settled()
    expect(shown(el.items[0]!)).toBe(true)
  })
})

describe('rail', () => {
  const rail = (dir: 'up' | 'down') => `
    <convey-menu label="ACTIONS" icon="+" icon-only unfold="${dir}" auto expanded direction="${dir === 'up' ? 'down' : 'up'}">
      <convey-menu-item label="Open" icon="O"></convey-menu-item>
      <convey-menu-item label="rename"></convey-menu-item>
      <convey-menu-item label="Delete" state="blocked" labels='{"blocked":"Needs Pro"}'></convey-menu-item>
    </convey-menu>`

  for (const dir of ['down', 'up'] as const) {
    it(`unfolds ${dir}: icon circles centred over the trigger, item 0 nearest, a label pill beside each (unfold overrides direction)`, async () => {
      const el = mount(rail(dir))
      await settled()
      const [a, b] = el.items as [ConveyMenuItemElement, ConveyMenuItemElement]
      const centre = rect(el.trigger).left + rect(el.trigger).width / 2
      for (const item of [a, b]) {
        const icon = rect(q(item, '.icon'))
        expect(icon.left + icon.width / 2).toBeCloseTo(centre, 0)
        expect(icon.width).toBeCloseTo(52, 0)
        expect(rect(q(item, '.pill')).left).toBeGreaterThan(icon.right)
      }
      if (dir === 'down') {
        expect(rect(a).top).toBeGreaterThanOrEqual(rect(el.trigger).bottom)
        expect(rect(a).top).toBeLessThan(rect(b).top)
      } else {
        expect(rect(a).bottom).toBeLessThanOrEqual(rect(el.trigger).top)
        expect(rect(a).bottom).toBeGreaterThan(rect(b).bottom)
      }
      // No icon: the label's first letter. The pill uses the surface-container-highest colour.
      expect(q(b, '.icon').textContent).toBe('R')
      expect(q(a, '.icon').textContent).toBe('O')
      expect(getComputedStyle(q(a, '.pill')).backgroundColor).toBe('rgb(54, 52, 59)')
    })
  }

  it('picks and refuses as in the list', async () => {
    const el = mount(rail('down'))
    await settled()
    const chosen = vi.fn()
    const refused = vi.fn()
    el.addEventListener('convey-item-click', chosen)
    el.addEventListener('convey-refuse', refused)
    await userEvent.click(el.items[2]!.button)
    expect(refused).toHaveBeenCalledTimes(1)
    await userEvent.click(el.items[0]!.button)
    expect(chosen).toHaveBeenCalledTimes(1)
  })
})
