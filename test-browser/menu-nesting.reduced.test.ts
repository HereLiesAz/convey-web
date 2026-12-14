import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/menu.js'
import type { ConveyMenuElement, ConveyMenuItemElement } from '../src/menu.js'

// Under reduced motion nothing plays: folding and drilling land at once (docs/MENU.md).

afterEach(() => {
  document.body.innerHTML = ''
})

const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const shown = (el: Element): boolean => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0

const mount = (): ConveyMenuElement => {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px"><div style="height:300px"></div>
    <convey-menu label="A" auto expanded unfold="down">
      <convey-menu-item label="More"><convey-menu-item label="Sub"><convey-menu-item label="Deep"></convey-menu-item></convey-menu-item></convey-menu-item>
      <convey-menu-item label="Go" nested="drill"><convey-menu-item label="Inner"></convey-menu-item></convey-menu-item>
    </convey-menu></convey-system>`
  return document.querySelector('convey-menu') as ConveyMenuElement
}

describe('menu nesting, reduced motion', () => {
  it('folding removes the children immediately, with nothing playing', async () => {
    const el = mount()
    const more = el.items[0]!
    more.button.click()
    more.childItems[0]!.button.click()
    const kids = q<HTMLElement>(more, '.kids')
    await vi.waitFor(() => expect(shown(kids)).toBe(true), { timeout: 3000, interval: 50 })
    more.button.click()
    expect(more.button.getAttribute('aria-expanded')).toBe('false')
    expect(kids.hasAttribute('data-closing')).toBe(false)
    expect(shown(kids)).toBe(false)
    expect(kids.getAnimations()).toHaveLength(0)
  })

  it('a drill swaps levels at once and back returns at once', () => {
    const el = mount()
    const [more, go] = el.items as [ConveyMenuItemElement, ConveyMenuItemElement]
    go.button.click()
    expect(shown(more.button)).toBe(false)
    expect(shown(go.childItems[0]!)).toBe(true)
    expect(q<HTMLElement>(el, '.back').hidden).toBe(false)
    q<ConveyMenuItemElement>(el, '.back').button.click()
    expect(shown(more.button)).toBe(true)
    expect(q<HTMLElement>(el, '.back').hidden).toBe(true)
  })
})
