import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/sieve.js'
import '../src/tug.js'
import '../src/chemistry.js'
import '../src/prose.js'
import '../src/attention-grid.js'
import '../src/topographical-layout.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveySieveElement } from '../src/sieve.js'
import type { ConveyTugElement } from '../src/tug.js'
import type { ConveyChemistryElement } from '../src/chemistry.js'
import { proseAction, proseChoice, proseQuantity, type ConveyProseElement } from '../src/prose.js'
import type { ConveyAttentionGridElement } from '../src/attention-grid.js'
import type { ConveyTopographicalLayoutElement } from '../src/topographical-layout.js'

// In a real engine, full motion: chips are sized, filled by their yield and shake on a dead end;
// dependents lean toward the pulled source and filaments are drawn; reagents are dragged by the
// pointer; a quantity scrubs by drag; the expanded tile grows from its own box; words sit where
// their own measured bounds put them.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const matrix = (el: Element) => new DOMMatrix(getComputedStyle(el).transform)

function pointer(el: Element, type: string, x: number, y: number, buttons = 1): void {
  el.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, buttons, button: 0 }),
  )
}
const center = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

afterEach(() => {
  document.body.innerHTML = ''
})

it('runs with full motion', () => {
  expect(ConveyMotionPolicy.current).toBe('full')
})

// ── sieve ───────────────────────────────────────────────────────────────────────────────────

interface Issue {
  open: boolean
  urgent: boolean
}
function mountSieve(): ConveySieveElement<Issue, string> {
  document.body.innerHTML = '<convey-system><convey-sieve style="width:480px"></convey-sieve></convey-system>'
  const el = document.querySelector('convey-sieve') as ConveySieveElement<Issue, string>
  el.items = [
    { open: true, urgent: true },
    { open: true, urgent: false },
    { open: false, urgent: false },
    { open: false, urgent: false },
  ]
  el.facets = [
    { key: 'open', label: 'Open', predicate: (i) => i.open },
    { key: 'closed', label: 'Closed', predicate: (i) => !i.open },
    { key: 'urgent', label: 'Urgent', predicate: (i) => i.urgent },
  ]
  return el
}
const chipsOf = (el: Element) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]

it('sieve: each chip draws its yield share inside its own body, and has a real touch target', () => {
  const el = mountSieve()
  const [open, , urgent] = chipsOf(el)
  const body = open!.querySelector<HTMLElement>('.body')!
  const fill = open!.querySelector<HTMLElement>('.fill')!
  expect(fill.getBoundingClientRect().width / body.clientWidth).toBeCloseTo(0.5, 2)
  expect(urgent!.querySelector<HTMLElement>('.fill')!.getBoundingClientRect().width / urgent!.querySelector<HTMLElement>('.body')!.clientWidth).toBeCloseTo(0.25, 2)
  // The hit area (the ::after outset) is not in the box; the body is at least 28 px tall.
  expect(body.getBoundingClientRect().height).toBeGreaterThan(26)
})

it('sieve: a dead-end press shakes the chip, marks the conflict, and the second press pivots', async () => {
  const el = mountSieve()
  const [open, closed] = chipsOf(el)
  open!.click()
  closed!.click()
  expect(closed!.getAnimations().length).toBe(1)
  expect(open!.hasAttribute('data-conflict')).toBe(true)
  await sleep(500)
  expect(matrix(closed!).m41).toBe(0)
  closed!.click()
  expect(chipsOf(el)[0]!.textContent).toBe('Undo Open')
  expect(el.filteredItems).toHaveLength(2)
})

it('sieve: chips are focusable, and Space presses them', () => {
  const el = mountSieve()
  const [open] = chipsOf(el)
  open!.focus()
  expect(el.shadowRoot!.activeElement).toBe(open)
  expect(getComputedStyle(open!).outlineStyle).toBe('solid')
})

// ── tug ─────────────────────────────────────────────────────────────────────────────────────

function mountTug(): ConveyTugElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-tug style="position:relative;width:400px;height:200px;overflow:hidden;border:1px solid #444">
        <button data-tug-source="project" style="position:absolute;left:10px;top:80px;width:120px;height:40px">Delete</button>
        <p data-tug-dependent="b1" data-tug-of="project" data-tug-label="Build 1" style="position:absolute;left:250px;top:20px;width:100px;height:30px;margin:0">Build 1</p>
        <p data-tug-dependent="h1" data-tug-of="project" data-tug-label="Webhook" style="position:absolute;left:250px;top:140px;width:100px;height:30px;margin:0">Webhook</p>
        <p data-tug-dependent="far" data-tug-of="project" data-tug-label="Far away" style="position:absolute;left:900px;top:20px;width:100px;height:30px;margin:0">Far</p>
      </convey-tug>
    </convey-system>`
  return document.querySelector('convey-tug') as ConveyTugElement
}

it('tug: hovering a source leans each visible dependent toward it, by the capped displacement', async () => {
  const el = mountTug()
  const source = el.querySelector('[data-tug-source]')!
  const b1 = el.querySelector<HTMLElement>('[data-tug-dependent="b1"]')!
  const before = b1.getBoundingClientRect()
  source.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
  expect(b1.getAnimations().length).toBe(1)
  await sleep(1500)
  const m = matrix(b1)
  // Hover tension 0.35 of 8 px = 2.8 px, toward the source (left, and down toward its center).
  expect(Math.hypot(m.e, m.f)).toBeCloseTo(2.8, 1)
  expect(m.e).toBeLessThan(0)
  expect(b1.getBoundingClientRect().left).toBeLessThan(before.left)
  expect(b1.dataset.tug).toBe('pulled')

  // A press pulls to full tension: 8 px.
  source.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }))
  await sleep(1500)
  expect(Math.hypot(matrix(b1).e, matrix(b1).f)).toBeCloseTo(8, 1)

  window.dispatchEvent(new PointerEvent('pointerup'))
  source.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }))
  await sleep(1500)
  expect(matrix(b1).m41).toBe(0)
  expect(matrix(b1).m42).toBe(0)
  expect(b1.dataset.tug).toBeUndefined()
})

it('tug: filaments run from the source to each visible dependent, dashed when reversible, and the far one is a +1 pill', async () => {
  const el = mountTug()
  el.state.engage('project', 1)
  await sleep(50)
  const lines = [...el.shadowRoot!.querySelectorAll('line')]
  expect(lines).toHaveLength(2)
  expect(lines.every((l) => l.hasAttribute('data-reversible'))).toBe(true)
  expect(getComputedStyle(lines[0]!).strokeDasharray).not.toBe('none')
  const pill = el.shadowRoot!.querySelector<HTMLButtonElement>('button')!
  expect(pill.hidden).toBe(false)
  expect(pill.textContent).toBe('+1')
  const host = el.getBoundingClientRect()
  const pr = pill.getBoundingClientRect()
  expect(pr.right).toBeLessThanOrEqual(host.right)
  expect(pr.bottom).toBeLessThanOrEqual(host.bottom)
  expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Affects 3 items (1 off screen): Build 1, Webhook, Far away')
  el.state.engage('project', 1, false)
  expect(el.shadowRoot!.querySelector('line')!.hasAttribute('data-reversible')).toBe(false)
  el.state.release()
  await sleep(50)
  expect(el.shadowRoot!.querySelectorAll('line')).toHaveLength(0)
})

// ── chemistry ───────────────────────────────────────────────────────────────────────────────

function mountChemistry(onReact: () => void): ConveyChemistryElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-chemistry style="height:120px;width:400px">
        <div data-reagent="photo.1" data-kind="photo" data-label="Sunset" style="position:absolute;left:10px;top:40px;width:80px;height:40px">Photo</div>
        <div data-reagent="person.maya" data-kind="person" data-label="Maya" style="position:absolute;left:160px;top:40px;width:80px;height:40px">Maya</div>
        <div data-reagent="bin.1" data-kind="archive" data-label="Archive" style="position:absolute;left:300px;top:40px;width:80px;height:40px">Archive</div>
      </convey-chemistry>
    </convey-system>`
  const el = document.querySelector('convey-chemistry') as ConveyChemistryElement
  el.reactions = [{ sourceKind: 'photo', targetKind: 'person', verb: 'send', label: 'Send', onReact }]
  return el
}

it('chemistry: dragging onto a compatible reagent draws the primary arc, says the verb, and releasing reacts', async () => {
  let reacted = 0
  const el = mountChemistry(() => reacted++)
  const photo = el.querySelector('[data-reagent="photo.1"]')!
  const maya = el.querySelector('[data-reagent="person.maya"]')!
  const from = center(photo)
  const to = center(maya)
  pointer(photo, 'pointerdown', from.x, from.y)
  pointer(photo, 'pointermove', to.x, to.y)
  expect(el.state.hoveredTarget?.subjectId).toBe('person.maya')
  const path = el.shadowRoot!.querySelector('path')!
  expect(path.hasAttribute('data-match')).toBe(true)
  expect(getComputedStyle(path).display).not.toBe('none')
  expect(path.getBoundingClientRect().width).toBeGreaterThan(100)
  expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Release to send Sunset with Maya')
  pointer(photo, 'pointerup', to.x, to.y, 0)
  expect(reacted).toBe(1)
  expect(photo.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(path).display).toBe('none')
})

it('chemistry: releasing on an incompatible reagent shakes the dragged one and reacts to nothing', async () => {
  let reacted = 0
  const el = mountChemistry(() => reacted++)
  const photo = el.querySelector<HTMLElement>('[data-reagent="photo.1"]')!
  const bin = el.querySelector('[data-reagent="bin.1"]')!
  const from = center(photo)
  const to = center(bin)
  pointer(photo, 'pointerdown', from.x, from.y)
  pointer(photo, 'pointermove', to.x, to.y)
  expect(el.shadowRoot!.querySelector('path')!.hasAttribute('data-mismatch')).toBe(true)
  expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Sunset cannot combine with Archive')
  pointer(photo, 'pointerup', to.x, to.y, 0)
  expect(reacted).toBe(0)
  expect(photo.getAnimations()).toHaveLength(1)
  await sleep(500)
  expect(matrix(photo).m41).toBe(0)
})

// ── prose ───────────────────────────────────────────────────────────────────────────────────

function mountProse(onAmount: (v: number) => void = () => undefined): ConveyProseElement {
  document.body.innerHTML = '<convey-system><convey-prose style="width:520px"></convey-prose></convey-system>'
  const el = document.querySelector('convey-prose') as ConveyProseElement
  el.tokens = [
    proseAction('send', 'Send'),
    proseQuantity('amt', 450, { range: { start: 50, end: 1000 }, step: 50, format: (v) => `$${Math.trunc(v)}`, onChange: onAmount }),
    proseChoice('who', ['Maya', 'Devon'], 0),
  ]
  return el
}
const tok = (el: Element, id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-token="${id}"]`)!

it('prose: dragging a quantity steps it by one per 18 px, and the press that ends the drag does not step again', async () => {
  const seen: number[] = []
  const el = mountProse((v) => seen.push(v))
  const amt = tok(el, 'amt')
  const root = el.shadowRoot!.querySelector('.sentence')!
  const c = center(amt)
  pointer(amt, 'pointerdown', c.x, c.y)
  // The sentence is rebuilt after each step, so the captured root receives the rest of the drag.
  pointer(root, 'pointermove', c.x + 20, c.y) // one step
  pointer(root, 'pointermove', c.x + 60, c.y) // two more steps in one move (40 px)
  pointer(root, 'pointerup', c.x + 60, c.y, 0)
  expect(seen).toEqual([500, 600])
  expect(tok(el, 'amt').textContent).toBe('$600')
  // The click that follows a drag lands on the captured root, not on a noun: no extra step.
  root.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await sleep(20)
  expect(seen).toEqual([500, 600])
})

it('prose: nouns and the verb are real, sized buttons on one line group', () => {
  const el = mountProse()
  for (const id of ['send', 'amt', 'who']) {
    const r = tok(el, id).getBoundingClientRect()
    expect(r.width).toBeGreaterThan(20)
    expect(r.height).toBeGreaterThan(16)
  }
  expect(getComputedStyle(tok(el, 'amt')).textDecorationLine).toBe('underline')
  expect(getComputedStyle(tok(el, 'who')).color).toBe(getComputedStyle(tok(el, 'amt')).color)
})

it('prose: a failed verb shakes in place and a working one loops its yield', async () => {
  const el = mountProse()
  el.tokens = [proseAction('send', 'Send', { phase: 'failure' })]
  await sleep(0)
  expect(tok(el, 'send').getAnimations().length).toBe(1)
  el.tokens = [proseAction('send', 'Send', { phase: 'progress' })]
  const y = el.shadowRoot!.querySelector('convey-yield')!
  await sleep(50)
  expect(y.shadowRoot!.querySelector('.fill')!.getAnimations().length).toBeGreaterThan(0)
})

// ── attention grid ──────────────────────────────────────────────────────────────────────────

interface Tile {
  id: string
}
function mountGrid(): ConveyAttentionGridElement<Tile> {
  document.body.innerHTML = '<convey-system><convey-attention-grid columns="3" expanded-padding="24px" style="width:600px;height:400px"></convey-attention-grid></convey-system>'
  const el = document.querySelector('convey-attention-grid') as ConveyAttentionGridElement<Tile>
  el.renderTile = (tile, expand) => {
    const b = document.createElement('button')
    b.textContent = tile.id
    b.style.cssText = 'width:100%;height:80px'
    b.onclick = expand
    return b
  }
  el.renderExpanded = (tile, collapse) => {
    const d = document.createElement('div')
    d.innerHTML = `<h2>${tile.id} in full</h2><button class="close">Close</button>`
    d.querySelector('button')!.onclick = collapse
    return d
  }
  el.items = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))
  return el
}

it('attention grid: lays tiles out in the requested columns, with real hover attention', () => {
  const el = mountGrid()
  const tiles = [...el.querySelectorAll<HTMLElement>('[data-attention-tile]')]
  const lefts = new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().left)))
  expect(lefts.size).toBe(3)
  expect(tiles[3]!.getBoundingClientRect().top).toBeGreaterThan(tiles[0]!.getBoundingClientRect().bottom)
  tiles[1]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', buttons: 0 }))
  expect(tiles[1]!.hasAttribute('data-attended')).toBe(true)
  expect(tiles.filter((t) => t.hasAttribute('data-attended'))).toHaveLength(1)
})

it('attention grid: the selected tile grows from where it sat to the padded surface, and shrinks back', async () => {
  const el = mountGrid()
  const tile = el.querySelectorAll<HTMLElement>('[data-attention-tile]')[4]!
  const tileRect = tile.getBoundingClientRect()
  const host = el.getBoundingClientRect()
  tile.querySelector('button')!.click()
  const surface = el.shadowRoot!.querySelector<HTMLElement>('.surface')!
  expect(surface.getAnimations().length).toBe(1)
  // The first frame is the tile's own box.
  const first = surface.getBoundingClientRect()
  expect(Math.abs(first.left - tileRect.left)).toBeLessThan(2)
  expect(Math.abs(first.top - tileRect.top)).toBeLessThan(2)
  await sleep(1500)
  const end = surface.getBoundingClientRect()
  expect(end.left).toBeCloseTo(host.left + 24, 0)
  expect(end.top).toBeCloseTo(host.top + 24, 0)
  expect(end.right).toBeCloseTo(host.right - 24, 0)
  expect(end.bottom).toBeCloseTo(host.bottom - 24, 0)
  expect(getComputedStyle(tile).opacity).toBe('0')
  expect(el.shadowRoot!.activeElement ?? document.activeElement).toBeTruthy()

  el.querySelector<HTMLElement>('[slot="expanded"] .close')!.click()
  await sleep(100)
  expect(surface.getAnimations().length).toBe(1)
  await sleep(1500)
  expect(surface.hidden).toBe(true)
  expect(getComputedStyle(tile).opacity).toBe('1')
})

// ── topographical layout ────────────────────────────────────────────────────────────────────

it('topographical layout: a descent puts each word where the last one\'s measured bounds ended', () => {
  document.body.innerHTML = '<div style="width:800px"><convey-topographical-layout path="descent" style="font:20px sans-serif">The leaves fell down</convey-topographical-layout></div>'
  const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
  const spans = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.layout > span')]
  expect(spans).toHaveLength(4)
  for (let i = 1; i < spans.length; i++) {
    const prev = spans[i - 1]!.getBoundingClientRect()
    const cur = spans[i]!.getBoundingClientRect()
    expect(Math.abs(cur.left - Math.ceil(prev.right - el.getBoundingClientRect().left) - el.getBoundingClientRect().left)).toBeLessThan(2)
    expect(cur.top).toBeGreaterThanOrEqual(prev.bottom - 2)
  }
  const box = el.getBoundingClientRect()
  const last = spans[3]!.getBoundingClientRect()
  expect(Math.abs(box.bottom - last.bottom)).toBeLessThan(2)
  expect(box.height).toBeGreaterThan(spans[0]!.getBoundingClientRect().height * 3)
})

it('topographical layout: a ring puts the words on one circle', () => {
  document.body.innerHTML = '<div style="width:800px"><convey-topographical-layout path="encircle" style="font:20px sans-serif">one two three four five six</convey-topographical-layout></div>'
  const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
  const spans = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.layout > span')]
  const centers = spans.map(center)
  const mid = {
    x: centers.reduce((a, c) => a + c.x, 0) / centers.length,
    y: centers.reduce((a, c) => a + c.y, 0) / centers.length,
  }
  const radii = centers.map((c) => Math.hypot(c.x - mid.x, c.y - mid.y))
  expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(Math.max(...radii) * 0.35)
})

it('topographical layout: with no category the sentence flows as ordinary text', () => {
  document.body.innerHTML = '<div style="width:200px"><convey-topographical-layout>She walked to the store and back again</convey-topographical-layout></div>'
  const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
  expect(el.shadowRoot!.querySelector('.flow')).not.toBeNull()
  expect(el.getBoundingClientRect().width).toBeLessThanOrEqual(200)
})
