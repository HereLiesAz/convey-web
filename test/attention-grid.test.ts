import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/attention-grid.js'
import {
  ConveyAttentionGridState, attentionColumns, attentionOriginInsets, attentionSpan, type ConveyAttentionGridElement,
} from '../src/attention-grid.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyAttentionGridState (convey ConveyAttentionGrid: attended and expanded)', () => {
  it('the tile under attention is attended, only one at a time', () => {
    const s = new ConveyAttentionGridState<string>()
    s.enter('a')
    expect(s.isAttended('a')).toBe(true)
    s.enter('b')
    expect(s.isAttended('a')).toBe(false)
    expect(s.isAttended('b')).toBe(true)
  })

  it('attention is undone the instant it moves on, and only by its own tile', () => {
    const s = new ConveyAttentionGridState<string>()
    s.enter('a')
    s.exit('b')
    expect(s.attended).toBe('a')
    s.exit('a')
    expect(s.attended).toBeNull()
  })

  it('expanding clears attention, nobody is attended while expanded, and collapse returns', () => {
    const s = new ConveyAttentionGridState<string>()
    s.enter('a')
    s.expand('a')
    expect(s.attended).toBeNull()
    expect(s.expanded).toBe('a')
    s.enter('a')
    expect(s.isAttended('a')).toBe(false)
    s.collapse()
    expect(s.expanded).toBeNull()
    expect(s.isAttended('a')).toBe(true)
  })

  it('notifies on change only', () => {
    const s = new ConveyAttentionGridState<string>()
    let n = 0
    s.onChange(() => n++)
    s.exit('a')
    s.collapse()
    s.enter('a')
    s.enter('a')
    expect(n).toBe(1)
  })
})

describe('geometry helpers', () => {
  it('origin insets are where the tile sat inside the host', () => {
    expect(
      attentionOriginInsets({ left: 120, top: 70, right: 220, bottom: 170 }, { left: 100, top: 50, right: 500, bottom: 450 }),
    ).toEqual({ top: 20, right: 280, bottom: 280, left: 20 })
  })
  it('columns default to 4 and need a whole number of at least one', () => {
    expect(attentionColumns(null)).toBe(4)
    expect(attentionColumns('3')).toBe(3)
    expect(attentionColumns('0')).toBe(4)
    expect(attentionColumns('x')).toBe(4)
  })
  it('a span is a whole number of at least one', () => {
    expect(attentionSpan(2.9)).toBe(2)
    expect(attentionSpan(0)).toBe(1)
    expect(attentionSpan(Number.NaN)).toBe(1)
  })
})

interface Tile {
  id: string
  title: string
}
const tiles: Tile[] = [
  { id: 'a', title: 'Alpha' },
  { id: 'b', title: 'Beta' },
  { id: 'c', title: 'Gamma' },
]

function mount(): ConveyAttentionGridElement<Tile> {
  document.body.innerHTML = '<convey-system><convey-attention-grid columns="3" label="Tile detail"></convey-attention-grid></convey-system>'
  const el = document.querySelector('convey-attention-grid') as ConveyAttentionGridElement<Tile>
  el.spanFor = (t) => (t.id === 'b' ? 2 : 1)
  el.renderTile = (tile, expand) => {
    const b = document.createElement('button')
    b.textContent = tile.title
    b.onclick = expand
    return b
  }
  el.renderExpanded = (tile, collapse) => {
    const d = document.createElement('div')
    d.innerHTML = `<h2>${tile.title} in full</h2><button class="close">Close</button>`
    d.querySelector('button')!.onclick = collapse
    return d
  }
  el.items = tiles
  return el
}
const pointer = (type: string, init: { pointerType: string; buttons?: number }) =>
  Object.assign(new Event(type, { bubbles: type !== 'pointerenter' && type !== 'pointerleave' }), { buttons: 0, ...init })
const tileEls = (el: Element) => [...el.querySelectorAll<HTMLElement>('[data-attention-tile]')]

describe('<convey-attention-grid>', () => {
  it('renders each item once as a tile, in order, with its row span and the column count', () => {
    const el = mount()
    expect(tileEls(el).map((t) => t.textContent)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(tileEls(el)[1]!.style.gridRow).toBe('span 2')
    expect(tileEls(el)[0]!.style.gridRow).toBe('span 1')
    expect(el.style.getPropertyValue('--_columns')).toBe('3')
  })

  it('keeps tile nodes when items change, adds and removes the rest', () => {
    const el = mount()
    const [a, b] = tileEls(el)
    el.items = [tiles[1]!, tiles[0]!, { id: 'd', title: 'Delta' }]
    expect(tileEls(el).map((t) => t.textContent)).toEqual(['Beta', 'Alpha', 'Delta'])
    expect(tileEls(el)[0]).toBe(b)
    expect(tileEls(el)[1]).toBe(a)
  })

  it('pointer attention promotes one tile, a press demotes it, a release promotes again, leaving clears', () => {
    const el = mount()
    const [a, b] = tileEls(el)
    const events: (string | undefined)[] = []
    el.addEventListener('convey-attention-grid-attend', (e) => events.push((e as CustomEvent).detail.item?.id))
    a!.dispatchEvent(pointer('pointerenter', { pointerType: 'mouse', buttons: 0 }))
    expect(a!.hasAttribute('data-attended')).toBe(true)
    b!.dispatchEvent(pointer('pointerenter', { pointerType: 'mouse', buttons: 0 }))
    expect(a!.hasAttribute('data-attended')).toBe(false)
    expect(b!.hasAttribute('data-attended')).toBe(true)
    b!.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse', buttons: 1 }))
    expect(b!.hasAttribute('data-attended')).toBe(false)
    b!.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', buttons: 0 }))
    expect(b!.hasAttribute('data-attended')).toBe(true)
    b!.dispatchEvent(pointer('pointerleave', { pointerType: 'mouse' }))
    expect(el.attended).toBeNull()
    expect(events).toEqual(['a', 'b', undefined, 'b', undefined])
  })

  it('touch has no attention without commitment', () => {
    const el = mount()
    tileEls(el)[0]!.dispatchEvent(pointer('pointerenter', { pointerType: 'touch', buttons: 0 }))
    expect(el.attended).toBeNull()
  })

  it('focus counts as attention', () => {
    const el = mount()
    const [a] = tileEls(el)
    a!.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(a!.hasAttribute('data-attended')).toBe(true)
    a!.querySelector('button')!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(a!.hasAttribute('data-attended')).toBe(false)
  })

  it('expand escalates the tile to the surface, collapse returns it', async () => {
    const el = mount()
    const events: string[] = []
    el.addEventListener('convey-attention-grid-expand', (e) => events.push(`expand ${(e as CustomEvent).detail.item.id}`))
    el.addEventListener('convey-attention-grid-collapse', (e) => events.push(`collapse ${(e as CustomEvent).detail.item.id}`))
    const [a] = tileEls(el)
    a!.querySelector('button')!.click()
    expect(el.expanded).toBe(tiles[0])
    const surface = el.shadowRoot!.querySelector<HTMLElement>('.surface')!
    expect(surface.hidden).toBe(false)
    expect(surface.getAttribute('aria-label')).toBe('Tile detail')
    expect(el.querySelector('[slot="expanded"] h2')!.textContent).toBe('Alpha in full')
    expect(a!.hasAttribute('data-expanded')).toBe(true)
    expect(el.shadowRoot!.querySelector('.grid')!.hasAttribute('inert')).toBe(true)

    el.querySelector<HTMLElement>('[slot="expanded"] .close')!.click()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(el.expanded).toBeNull()
    expect(surface.hidden).toBe(true)
    expect(el.querySelector('[slot="expanded"]')).toBeNull()
    expect(a!.hasAttribute('data-expanded')).toBe(false)
    expect(el.shadowRoot!.querySelector('.grid')!.hasAttribute('inert')).toBe(false)
    expect(events).toEqual(['expand a', 'collapse a'])
  })

  it('Escape collapses the surface', async () => {
    const el = mount()
    el.expand(tiles[1]!)
    el.shadowRoot!.querySelector('.surface')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(el.expanded).toBeNull()
  })

  it('removing the expanded item closes the surface', () => {
    const el = mount()
    el.expand(tiles[0]!)
    el.items = [tiles[1]!]
    expect(el.expanded).toBeNull()
    expect(el.shadowRoot!.querySelector<HTMLElement>('.surface')!.hidden).toBe(true)
  })

  it('a second expand while one is open is ignored', () => {
    const el = mount()
    el.expand(tiles[0]!)
    el.expand(tiles[1]!)
    expect(el.expanded).toBe(tiles[0])
  })
})
