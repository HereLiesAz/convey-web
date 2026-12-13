import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/fab.js'
import { conveyLength, conveyShortSideShape } from '../src/nav-support.js'
import { ConveyShape } from '../src/tokens/shape.js'
import type { ConveyFabElement } from '../src/fab.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const flush = () => new Promise<void>((r) => setTimeout(r, 0))

describe('conveyLength', () => {
  it('a bare number is px, a length keeps its unit, anything else is the fallback', () => {
    expect(conveyLength('240', '1px')).toBe('240px')
    expect(conveyLength('12.5', '1px')).toBe('12.5px')
    expect(conveyLength('15rem', '1px')).toBe('15rem')
    expect(conveyLength(' 40% ', '1px')).toBe('40%')
    expect(conveyLength('wide', '1px')).toBe('1px')
    expect(conveyLength('', '1px')).toBe('1px')
    expect(conveyLength(null, '1px')).toBe('1px')
    expect(conveyLength('calc(1px + 2px)', '1px')).toBe('1px')
  })
})

describe('conveyShortSideShape', () => {
  it('a percent radius is a share of the short side; any other shape is left alone', () => {
    expect(conveyShortSideShape(ConveyShape.Squircle, '44px').borderRadius).toBe('calc(44px * 0.35)')
    expect(conveyShortSideShape(ConveyShape.Circle, '2.75rem').borderRadius).toBe('calc(2.75rem * 0.5)')
    expect(conveyShortSideShape(ConveyShape.ExtraLarge, '44px')).toBe(ConveyShape.ExtraLarge)
    expect(conveyShortSideShape(ConveyShape.Cut, '44px')).toBe(ConveyShape.Cut)
  })
})

const make = (attrs = ''): ConveyFabElement => {
  document.body.innerHTML = `<convey-system><convey-fab label="Create" ${attrs}>
    <convey-fab-action label="New note" icon="N"></convey-fab-action>
    <convey-fab-action label="New folder"></convey-fab-action>
  </convey-fab></convey-system>`
  return document.querySelector('convey-fab') as ConveyFabElement
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const items = (el: ConveyFabElement) => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.item'))

// convey's ConveyFabTest: a collapsed FAB composes and hides its actions; an expanded one shows each
// label as a button that acts and closes it.
describe('<convey-fab>', () => {
  it('collapsed, it is a button for a menu and its actions are not shown', () => {
    const el = make()
    const toggle = q<HTMLButtonElement>(el, '.toggle')
    expect(toggle.getAttribute('aria-haspopup')).toBe('menu')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.getAttribute('aria-label')).toBe('Create')
    expect(q<HTMLElement>(el, '.menu').hidden).toBe(true)
    // The plus is the default collapsed icon and is decoration.
    expect(q(el, '.icon').getAttribute('aria-hidden')).toBe('true')
  })

  it('a press asks to expand and does not expand itself, unless it has auto', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-toggle', (e) => seen.push((e as CustomEvent).detail))
    q<HTMLButtonElement>(el, '.toggle').click()
    expect(seen).toEqual([{ expanded: true }])
    expect(el.expanded).toBe(false)
    el.setAttribute('auto', '')
    q<HTMLButtonElement>(el, '.toggle').click()
    expect(el.expanded).toBe(true)
    expect(q(el, '.toggle').getAttribute('aria-expanded')).toBe('true')
  })

  it('expanded, each action is a menu item that acts and closes it', async () => {
    const el = make('auto')
    let notes = 0
    let folders = 0
    el.actions = [
      { label: 'New note', icon: 'N', onClick: () => notes++ },
      { label: 'New folder', onClick: () => folders++ },
    ]
    q<HTMLButtonElement>(el, '.toggle').click()
    expect(el.expanded).toBe(true)
    const menu = q<HTMLElement>(el, '.menu')
    expect(menu.hidden).toBe(false)
    expect(menu.getAttribute('role')).toBe('menu')
    expect(menu.getAttribute('aria-label')).toBe('Create')
    const rows = items(el)
    expect(rows.map((r) => r.getAttribute('role'))).toEqual(['menuitem', 'menuitem'])
    expect(rows.map((r) => r.querySelector('.text')!.textContent)).toEqual(['New note', 'New folder'])
    expect(rows[0]!.querySelector('.glyph')!.textContent).toBe('N')
    expect(rows[1]!.querySelector<HTMLElement>('.glyph')!.hidden).toBe(true)
    const seen: unknown[] = []
    el.addEventListener('convey-action', (e) => seen.push((e as CustomEvent).detail))

    rows[1]!.click()
    expect(folders).toBe(1)
    expect(notes).toBe(0)
    expect(seen).toEqual([{ index: 1, label: 'New folder' }])
    expect(el.expanded).toBe(false)
    expect(menu.hidden).toBe(true)
  })

  it('reads its actions from the markup, and again when they change', async () => {
    const el = make()
    expect(items(el).map((r) => r.querySelector('.text')!.textContent)).toEqual(['New note', 'New folder'])
    const more = document.createElement('convey-fab-action')
    more.setAttribute('label', 'Import file')
    el.appendChild(more)
    await flush()
    expect(items(el)).toHaveLength(3)
    more.setAttribute('label', 'Import')
    await flush()
    expect(items(el)[2]!.querySelector('.text')!.textContent).toBe('Import')
  })

  it('the menu keyboard: arrows move (and wrap), Home and End go to the ends, Escape asks to close', () => {
    const el = make('expanded')
    document.body.appendChild(el.parentElement!)
    const rows = items(el)
    const key = (target: HTMLElement, k: string) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    rows[0]!.focus()
    key(rows[0]!, 'ArrowDown')
    expect(el.shadowRoot!.activeElement).toBe(rows[1])
    key(rows[1]!, 'ArrowDown')
    expect(el.shadowRoot!.activeElement).toBe(rows[0])
    key(rows[0]!, 'ArrowUp')
    expect(el.shadowRoot!.activeElement).toBe(rows[1])
    key(rows[1]!, 'Home')
    expect(el.shadowRoot!.activeElement).toBe(rows[0])
    key(rows[0]!, 'End')
    expect(el.shadowRoot!.activeElement).toBe(rows[1])
    const seen: unknown[] = []
    el.addEventListener('convey-toggle', (e) => seen.push((e as CustomEvent).detail))
    key(rows[1]!, 'Escape')
    expect(seen).toEqual([{ expanded: false }])
  })

  it('is never disabled, and the shapes, colours and sizes come from attributes', () => {
    const el = make('collapsed-size="64" expanded-width="20rem" expanded-height="200" color="#123456" content-color="#fedcba"')
    const surface = q<HTMLElement>(el, '.surface')
    expect(q<HTMLButtonElement>(el, '.toggle').disabled).toBe(false)
    expect(surface.style.width).toBe('64px')
    expect(surface.style.height).toBe('64px')
    expect(surface.style.backgroundColor).not.toBe('')
    el.setAttribute('expanded', '')
    expect(surface.style.width).toBe('20rem')
    expect(surface.style.height).toBe('200px')
    el.removeAttribute('expanded-height')
    expect(surface.style.height).toBe('auto')
    expect(surface.style.minHeight).toBe('64px')
  })
})
