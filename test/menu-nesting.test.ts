import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/menu.js'
import {
  conveyMenuBack,
  conveyMenuIndentPx,
  conveyMenuLevel,
  conveyMenuPressAction,
  conveyMenuRailLetter,
  conveyMenuRailPopupOffset,
  type ConveyMenuElement,
  type ConveyMenuItem,
} from '../src/menu.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

const mount = (html: string): ConveyMenuElement => {
  document.body.innerHTML = `<convey-system>${html}</convey-system>`
  return document.querySelector('convey-menu') as ConveyMenuElement
}

const tree: ConveyMenuItem[] = [
  { label: 'A', children: [{ label: 'A1' }, { label: 'A2', nested: 'drill', children: [{ label: 'A2x' }] }], nested: 'drill' },
  { label: 'B', children: [{ label: 'B1' }] },
  { label: 'C' },
]

describe('menu nesting rules (convey: ConveyMenuNestingTest)', () => {
  it('pressing a parent expands or drills; a leaf chooses; a blocked parent refuses; back goes back', () => {
    expect(conveyMenuPressAction(tree[0]!)).toBe('drill')
    expect(conveyMenuPressAction(tree[1]!)).toBe('expand')
    expect(conveyMenuPressAction(tree[2]!)).toBe('choose')
    expect(conveyMenuPressAction({ ...tree[1]!, state: 'blocked' })).toBe('refuse')
    expect(conveyMenuPressAction({ ...tree[1]!, state: 'yielding' })).toBe('none')
    expect(conveyMenuPressAction(tree[2]!, true)).toBe('back')
  })

  it('walks a drill stack, and a stale chain falls back to the deepest level that exists', () => {
    expect(conveyMenuLevel(tree, []).level).toBe(tree)
    expect(conveyMenuLevel(tree, [['A']]).level.map((i) => i.label)).toEqual(['A1', 'A2'])
    expect(conveyMenuLevel(tree, [['A'], ['A2']]).level.map((i) => i.label)).toEqual(['A2x'])
    const stale = conveyMenuLevel(tree, [['A'], ['gone'], ['A2']])
    expect(stale.valid).toEqual([['A']])
    expect(conveyMenuLevel(tree, [['C']]).valid).toEqual([]) // a leaf cannot be drilled
    expect(conveyMenuLevel(tree, [['B', 'B1']]).valid).toEqual([])
  })

  it('goes back one level and stays at the top', () => {
    expect(conveyMenuBack([['A'], ['A2']])).toEqual([['A']])
    expect(conveyMenuBack([])).toEqual([])
  })

  it('indents 16px per depth; a rail shows the first letter of an icon-less label', () => {
    expect([0, 1, 3].map(conveyMenuIndentPx)).toEqual([0, 16, 48])
    expect(conveyMenuRailLetter('  rename')).toBe('R')
    expect(conveyMenuRailLetter('')).toBe('')
  })

  it('a rail centres its icon column over the trigger and keeps it in the window', () => {
    const window = { width: 400, height: 800 }
    const anchor = { left: 100, top: 600, right: 250, bottom: 652 }
    expect(conveyMenuRailPopupOffset(anchor, window, { width: 200, height: 120 }, 'up', 8, 52)).toEqual({ x: 149, y: 472 })
    expect(conveyMenuRailPopupOffset(anchor, window, { width: 300, height: 120 }, 'down', 8, 52).x).toBe(100)
  })
})

describe('<convey-menu> icons, rail and nesting', () => {
  const html = `
    <convey-menu label="Actions" icon="+" auto expanded>
      <convey-menu-item label="Open" icon="O"></convey-menu-item>
      <convey-menu-item label="More"><convey-menu-item label="Sub"></convey-menu-item></convey-menu-item>
      <convey-menu-item label="Go" nested="drill"><convey-menu-item label="Inner"></convey-menu-item></convey-menu-item>
    </convey-menu>`

  it('keeps defaults: no icon, no rail, direction as before', () => {
    const el = mount('<convey-menu label="A" direction="down"><convey-menu-item label="One"></convey-menu-item></convey-menu>')
    expect(el.icon).toBeNull()
    expect(el.iconOnly).toBe(false)
    expect(el.unfold).toBeNull()
    expect(el.backLabel).toBe('Back')
    expect(el.direction).toBe('down')
    expect(el.items[0]!.style.getPropertyValue('--cv-dir')).toBe('-1')
    expect(el.shadowRoot!.querySelector('.popup')!.hasAttribute('data-rail')).toBe(false)
  })

  it('unfold overrides direction without changing it', () => {
    const el = mount('<convey-menu label="A" direction="up" unfold="down"><convey-menu-item label="One"></convey-menu-item></convey-menu>')
    expect(el.direction).toBe('up')
    expect(el.unfold).toBe('down')
    expect(el.items[0]!.style.getPropertyValue('--cv-dir')).toBe('-1')
    expect(el.shadowRoot!.querySelector('.popup')!.hasAttribute('data-rail')).toBe(true)
    expect(el.items[0]!.hasAttribute('data-rail')).toBe(true)
    el.unfold = null
    expect(el.shadowRoot!.querySelector('.popup')!.hasAttribute('data-rail')).toBe(false)
  })

  it('icon-only names the trigger by its label; without an icon it warns clearly and shows the label', () => {
    const el = mount(html.replace('auto expanded', 'icon-only auto'))
    expect(el.trigger.getAttribute('aria-label')).toBe('Actions')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const bare = mount('<convey-menu label="Bare" icon-only></convey-menu>')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('icon-only'))
    expect(bare.trigger.hasAttribute('aria-label')).toBe(false)
    expect(bare.shadowRoot!.querySelector('.label')!.textContent).toBe('Bare')
  })

  it('a rail item with no icon shows its first letter, one with an icon shows the icon', () => {
    const el = mount(html.replace('<convey-menu label="Actions"', '<convey-menu label="Actions" unfold="up"'))
    const icon = (i: number) => el.items[i]!.shadowRoot!.querySelector('.icon')!
    expect(icon(0).textContent).toBe('O')
    expect(icon(1).textContent).toBe('M')
  })

  it('a parent never fires the item event; a leaf does; expanding reports aria-expanded', () => {
    const el = mount(html)
    const chosen: string[] = []
    el.addEventListener('convey-item-click', (e) => chosen.push((e as CustomEvent).detail.key))
    const more = el.items[1]!
    expect(more.button.getAttribute('aria-expanded')).toBe('false')
    more.button.click()
    expect(chosen).toEqual([])
    expect(more.expanded).toBe(true)
    expect(more.button.getAttribute('aria-expanded')).toBe('true')
    more.childItems[0]!.button.click()
    expect(chosen).toEqual(['Sub'])
    expect(el.items[0]!.button.hasAttribute('aria-expanded')).toBe(false)
  })

  it('a blocked parent refuses and does not expand', () => {
    const el = mount(html.replace('<convey-menu-item label="More">', '<convey-menu-item label="More" state="blocked" labels=\'{"blocked":"Needs Pro"}\'>'))
    const refused = vi.fn()
    el.addEventListener('convey-refuse', refused)
    el.items[1]!.button.click()
    expect(refused).toHaveBeenCalledWith(expect.objectContaining({ detail: { reason: 'Needs Pro' } }))
    expect(el.items[1]!.expanded).toBe(false)
  })

  it('a drill hides the rest and shows the back row, which goes back; closing resets', () => {
    const el = mount(html)
    const chosen = vi.fn()
    el.addEventListener('convey-item-click', chosen)
    const back = el.shadowRoot!.querySelector<HTMLElement & { button: HTMLButtonElement }>('.back')!
    expect(back.hidden).toBe(true)
    el.items[2]!.button.click()
    expect(chosen).not.toHaveBeenCalled()
    expect(el.items[0]!.getAttribute('data-nav')).toBe('off')
    expect(el.items[2]!.getAttribute('data-nav')).toBe('through')
    expect(back.hidden).toBe(false)
    back.button.click()
    expect(chosen).not.toHaveBeenCalled()
    expect(back.hidden).toBe(true)
    expect(el.items[0]!.hasAttribute('data-nav')).toBe(false)
    el.items[2]!.button.click()
    el.items[1]!.expanded = true
    el.expanded = false
    // jsdom plays no animations: the menu is fully closed at once.
    expect(back.hidden).toBe(true)
    expect(el.items[1]!.expanded).toBe(false)
    expect(el.items[2]!.hasAttribute('data-nav')).toBe(false)
  })

  it('an item\'s label ignores its icon and its children; plain text labels still work', () => {
    const el = mount('<convey-menu label="A" expanded><convey-menu-item>Plain</convey-menu-item><convey-menu-item><span slot="icon">*</span>Kid<convey-menu-item label="x"></convey-menu-item></convey-menu-item></convey-menu>')
    expect(el.items.map((i) => i.labelText)).toEqual(['Plain', 'Kid'])
  })

  it('back-label sets the back row\'s words', () => {
    const el = mount('<convey-menu label="A" back-label="Up"><convey-menu-item label="One"></convey-menu-item></convey-menu>')
    expect(el.backLabel).toBe('Up')
    expect(el.shadowRoot!.querySelector('.back')!.getAttribute('label')).toBe('Up')
  })
})
