import { afterEach, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/shoal.js'
import '../src/offer.js'
import { ConveyAct } from '../src/act.js'
import { ghostThickness, type ConveyShoalElement, type ConveyShoalSelectDetail } from '../src/shoal.js'
import type { ConveyOfferInvokeDetail } from '../src/offer.js'

// In a real engine: the selected rows really move toward one another, the shared acts sit on the
// mass's bottom edge, and the Ghost's rendered height grows with the number of items it holds.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(ids: string[]): ConveyShoalElement {
  document.body.innerHTML = `
    <convey-shoal label="Messages" style="width:320px;gap:8px">
      ${ids.map((id) => `<div data-id="${id}" style="height:40px">${id}</div>`).join('')}
      <convey-offer slot="acts" purpose="Delete selected"><span slot="invite">Delete</span></convey-offer>
    </convey-shoal>`
  const shoal = document.querySelector('convey-shoal') as ConveyShoalElement
  shoal.addEventListener('convey-select', (e) => {
    shoal.selected = (e as CustomEvent<ConveyShoalSelectDetail>).detail.selected
  })
  return shoal
}

const center = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

it('selected rows lean toward their centroid; unselected rows do not move', async () => {
  const shoal = mount(['a', 'b', 'c', 'd'])
  const rows = ['a', 'b', 'c', 'd'].map((id) => shoal.querySelector(`[data-id="${id}"]`) as HTMLElement)
  const before = rows.map(center)
  shoal.selected = ['a', 'c']
  await sleep(900) // the morph spring settles
  const after = rows.map(center)

  const centroid = (before[0]!.y + before[2]!.y) / 2
  // a is above the centroid and moves down; c is below it and moves up; by the same amount.
  const da = after[0]!.y - before[0]!.y
  const dc = after[2]!.y - before[2]!.y
  expect(before[0]!.y).toBeLessThan(centroid)
  expect(da).toBeGreaterThan(5)
  expect(dc).toBeLessThan(-5)
  expect(Math.abs(da + dc)).toBeLessThan(0.5)
  expect(Math.abs(da)).toBeLessThanOrEqual(10.01) // capped
  // Stacked rows gather vertically: no sideways drift.
  expect(Math.abs(after[0]!.x - before[0]!.x)).toBeLessThan(0.5)
  // b and d are not in the mass.
  expect(after[1]).toEqual(before[1])
  expect(after[3]).toEqual(before[3])

  shoal.selected = []
  await sleep(900)
  expect(rows.map(center)).toEqual(before)
})

it('the lean is animated with the grammar, from where the row is drawn', async () => {
  const shoal = mount(['a', 'b'])
  const a = shoal.querySelector('[data-id="a"]') as HTMLElement
  shoal.selected = ['a', 'b']
  expect(a.getAnimations()).toHaveLength(1)
  await sleep(900)
  expect(a.getAnimations()).toHaveLength(0)
  expect(a.style.transform).toMatch(/^translate\(0px, 4\.8px\)/)
})

it('shared acts grow from the bottom edge of the mass and follow it', async () => {
  const shoal = mount(['a', 'b', 'c', 'd'])
  const acts = shoal.shadowRoot!.querySelector('.acts') as HTMLElement
  const offer = shoal.querySelector('convey-offer')!
  expect(getComputedStyle(acts).display).toBe('none')

  shoal.selected = ['a', 'b']
  expect(acts.getAnimations().length).toBeGreaterThan(0) // the reveal
  await sleep(900)
  const b = (shoal.querySelector('[data-id="b"]') as HTMLElement).getBoundingClientRect()
  const a = (shoal.querySelector('[data-id="a"]') as HTMLElement).getBoundingClientRect()
  const o = offer.getBoundingClientRect()
  // 8px below the untransformed bottom edge of the mass (b's layout bottom), at its leading side.
  const layoutBottom = (shoal.querySelector('[data-id="b"]') as HTMLElement).offsetTop + 40 + shoal.getBoundingClientRect().top
  expect(Math.abs(o.top - (layoutBottom + 8))).toBeLessThan(1)
  expect(Math.abs(o.left - Math.min(a.left, b.left))).toBeLessThan(1)

  shoal.selected = ['a', 'b', 'c']
  await sleep(900)
  const c = shoal.querySelector('[data-id="c"]') as HTMLElement
  const moved = offer.getBoundingClientRect()
  expect(Math.abs(moved.top - (c.offsetTop + 40 + shoal.getBoundingClientRect().top + 8))).toBeLessThan(1)

  shoal.selected = []
  await sleep(400)
  expect(getComputedStyle(acts).display).toBe('none')
})

it('bulk destroy leaves one Ghost whose rendered thickness grows with the count', async () => {
  const heights: number[] = []
  for (const count of [1, 3, 6]) {
    const ids = Array.from({ length: 10 }, (_, i) => `m${i}`)
    const shoal = mount(ids)
    const offer = shoal.querySelector('convey-offer') as HTMLElement & { act: ConveyAct | null }
    offer.act = ConveyAct.destroy({
      id: 'messages.delete',
      subject: 'selection',
      target: 'inbox',
      scope: 'collection',
      inverse: ConveyAct.create({ id: 'messages.restore', subject: 'selection', into: 'inbox' }),
    })
    offer.addEventListener('convey-invoke', (e) => {
      const host = (e as CustomEvent<ConveyOfferInvokeDetail>).detail.reversal as ConveyShoalElement
      host.state.destroy(host.item)
    })
    shoal.selected = ids.slice(2, 2 + count)
    const before = shoal.getBoundingClientRect().height
    ;(offer.shadowRoot!.querySelector('.box') as HTMLElement).click()
    const ghost = shoal.shadowRoot!.querySelector('.ghost') as HTMLElement
    const g = ghost.getBoundingClientRect()
    heights.push(g.height)
    expect(g.height).toBeCloseTo(ghostThickness(count), 0)
    // In the place of the first destroyed item: right below m1.
    const m1 = (shoal.querySelector('[data-id="m1"]') as HTMLElement).getBoundingClientRect()
    expect(Math.abs(g.top - (m1.bottom + 8))).toBeLessThan(1)
    // and the rows after the batch follow the Ghost.
    const after = shoal.querySelector(`[data-id="m${2 + count}"]`) as HTMLElement
    expect(Math.abs(after.getBoundingClientRect().top - (g.bottom + 8))).toBeLessThan(1)
    // The collection closed up by the destroyed rows, less the Ghost.
    const expected = before - count * 48 + ghostThickness(count) + 8
    expect(Math.abs(shoal.getBoundingClientRect().height - expected)).toBeLessThan(1)
    // The strata: one hairline per item, below the label.
    const strata = shoal.shadowRoot!.querySelector('.strata') as HTMLElement
    const label = shoal.shadowRoot!.querySelector('.ghost-label') as HTMLElement
    expect(strata.getBoundingClientRect().height).toBeCloseTo(count * 4, 0)
    expect(strata.getBoundingClientRect().top).toBeGreaterThanOrEqual(label.getBoundingClientRect().bottom - 0.5)
    document.body.innerHTML = ''
  }
  expect(heights[0]).toBeLessThan(heights[1]!)
  expect(heights[1]).toBeLessThan(heights[2]!)
})

it('keyboard: arrows move real focus between options and Space selects', () => {
  const shoal = mount(['a', 'b', 'c'])
  const a = shoal.querySelector('[data-id="a"]') as HTMLElement
  a.focus()
  expect(document.activeElement).toBe(a)
  a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
  const b = shoal.querySelector('[data-id="b"]') as HTMLElement
  expect(document.activeElement).toBe(b)
  b.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }))
  expect(shoal.selected).toEqual(['b'])
  expect(b.getAttribute('aria-selected')).toBe('true')
  expect(getComputedStyle(b).outlineStyle).toBe('solid')
})

it('a pointer delete leaves the Ghost unfocused so its window runs out; a keyboard delete focuses it', async () => {
  for (const viaKeyboard of [false, true]) {
    const shoal = mount(['a', 'b', 'c'])
    shoal.setAttribute('window-ms', '200')
    const offer = shoal.querySelector('convey-offer') as HTMLElement & { act: ConveyAct | null }
    offer.act = ConveyAct.destroy({
      id: 'messages.delete',
      subject: 'selection',
      target: 'inbox',
      scope: 'collection',
      inverse: ConveyAct.create({ id: 'messages.restore', subject: 'selection', into: 'inbox' }),
    })
    offer.addEventListener('convey-invoke', (e) => {
      const host = (e as CustomEvent<ConveyOfferInvokeDetail>).detail.reversal as ConveyShoalElement
      host.state.destroy(host.item)
    })
    const commits: unknown[] = []
    shoal.addEventListener('convey-commit', (e) => commits.push((e as CustomEvent).detail))
    shoal.selected = ['a', 'b']
    await sleep(50)
    const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
    if (viaKeyboard) {
      box.focus()
      await userEvent.keyboard('{Enter}')
    } else {
      await userEvent.click(box)
    }
    const ghost = shoal.shadowRoot!.querySelector('.ghost') as HTMLElement
    expect(ghost.style.display).toBe('flex')
    expect(shoal.shadowRoot!.activeElement === ghost).toBe(viaKeyboard)
    await sleep(400)
    expect(commits.length).toBe(viaKeyboard ? 0 : 1)
    document.body.innerHTML = ''
  }
})
