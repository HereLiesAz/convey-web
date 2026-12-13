import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/topographical-layout.js'
import {
  ConveyTopographicalPaths, placeTopographicalWords, setTopographicalResolver, topographicalCategoryOf,
  topographicalWords, type ConveyTopographicalLayoutElement,
} from '../src/topographical-layout.js'
import { loadConveyVerbData } from '../src/kinetic/verb.js'
import '../src/kinetic/topographical.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const size = (width: number, height: number) => ({ width, height })
const placed = (x: number, y: number, w: number, h: number) => ({ position: { x, y }, size: size(w, h) })

describe('ConveyTopographicalPaths (convey ConveyTopographicalLayout.kt)', () => {
  it('descent: each word starts where the last ended, one line lower; the first at the origin', () => {
    const p = ConveyTopographicalPaths.Descent
    expect(p(0, 3, null, size(10, 5))).toEqual({ x: 0, y: 0 })
    expect(p(1, 3, placed(0, 0, 10, 5), size(20, 5))).toEqual({ x: 10, y: 5 })
    expect(p(2, 3, placed(10, 5, 20, 5), size(8, 5))).toEqual({ x: 30, y: 10 })
  })

  it('descent takes an extra line gap, rounded to the pixel', () => {
    expect(ConveyTopographicalPaths.descent(2.5)(1, 2, placed(0, 0, 10, 5), size(1, 1))).toEqual({ x: 10, y: 8 })
  })

  it('ascent: the same rightward run, each line climbing by the new word\'s own height', () => {
    const p = ConveyTopographicalPaths.Ascent
    expect(p(0, 3, null, size(10, 5))).toEqual({ x: 0, y: 0 })
    expect(p(1, 3, placed(0, 0, 10, 5), size(20, 6))).toEqual({ x: 10, y: -6 })
    expect(ConveyTopographicalPaths.ascent(4)(1, 2, placed(0, 0, 10, 5), size(1, 6))).toEqual({ x: 10, y: -10 })
  })

  it('scatter: the first word at the origin, then a golden-angle spiral, each farther out', () => {
    const p = ConveyTopographicalPaths.Scatter
    expect(p(0, 4, null, size(10, 10))).toEqual({ x: 0, y: 0 })
    // radius 10, angle 2.4 rad: (-7.37, 6.76) rounded
    expect(p(1, 4, null, size(10, 10))).toEqual({ x: -7, y: 7 })
    const d2 = Math.hypot(...Object.values(p(2, 4, null, size(10, 10))))
    const d3 = Math.hypot(...Object.values(p(3, 4, null, size(10, 10))))
    expect(d3).toBeGreaterThan(d2)
  })

  it('encircle: words evenly around one center, none ahead of another', () => {
    const p = ConveyTopographicalPaths.Encircle
    // n = 4, size 10x10: radius = 40 / 2pi + 10 = 16.37
    expect(p(0, 4, null, size(10, 10))).toEqual({ x: 16, y: 0 })
    expect(p(1, 4, null, size(10, 10))).toEqual({ x: 0, y: 16 })
    expect(p(2, 4, null, size(10, 10))).toEqual({ x: -16, y: 0 })
    expect(p(3, 4, null, size(10, 10))).toEqual({ x: 0, y: -16 })
  })

  it('encircle treats a zero total as one', () => {
    expect(ConveyTopographicalPaths.Encircle(0, 0, null, size(10, 10))).toEqual(ConveyTopographicalPaths.Encircle(0, 1, null, size(10, 10)))
  })

  it('forCategory maps the four categories', () => {
    expect(ConveyTopographicalPaths.forCategory('Descent')).toBe(ConveyTopographicalPaths.Descent)
    expect(ConveyTopographicalPaths.forCategory('Ascent')).toBe(ConveyTopographicalPaths.Ascent)
    expect(ConveyTopographicalPaths.forCategory('Scatter')).toBe(ConveyTopographicalPaths.Scatter)
    expect(ConveyTopographicalPaths.forCategory('Encircle')).toBe(ConveyTopographicalPaths.Encircle)
  })
})

describe('placeTopographicalWords', () => {
  it('normalises so the bounding box starts at the origin (a descent staircase)', () => {
    const r = placeTopographicalWords([size(10, 5), size(20, 5), size(8, 5)], ConveyTopographicalPaths.Descent)
    expect(r.positions).toEqual([{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 30, y: 10 }])
    expect(r.width).toBe(38)
    expect(r.height).toBe(15)
  })

  it('an ascent climbs, so the first word ends lowest', () => {
    const r = placeTopographicalWords([size(10, 5), size(20, 5), size(8, 5)], ConveyTopographicalPaths.Ascent)
    expect(r.positions).toEqual([{ x: 0, y: 10 }, { x: 10, y: 5 }, { x: 30, y: 0 }])
    expect(r.width).toBe(38)
    expect(r.height).toBe(15)
  })

  it('a ring has its words at equal distance from the middle, and nothing negative', () => {
    const r = placeTopographicalWords([size(10, 10), size(10, 10), size(10, 10), size(10, 10)], ConveyTopographicalPaths.Encircle)
    expect(r.positions.every((p) => p.x >= 0 && p.y >= 0)).toBe(true)
    expect(r.width).toBe(42)
    expect(r.height).toBe(42)
  })

  it('clamps the box to the available width, and an empty sentence is empty', () => {
    expect(placeTopographicalWords([size(10, 5), size(20, 5)], ConveyTopographicalPaths.Descent, 25).width).toBe(25)
    expect(placeTopographicalWords([], ConveyTopographicalPaths.Descent)).toEqual({ positions: [], width: 0, height: 0 })
  })

  it('splits on any whitespace and drops empties', () => {
    expect(topographicalWords('  The  leaves\tfell\n')).toEqual(['The', 'leaves', 'fell'])
    expect(topographicalWords('   ')).toEqual([])
  })
})

// The same synthetic verb data kinetic-verb.test.ts uses, with a falling and a scattering sense.
const BLOB = [
  '##SYN',
  '00000001\t9\tmove downward in a descending path as under gravity',
  '00000002\t9\tmove upward and climb higher',
  '00000003\t9\tbreak up and scatter in all directions',
  '00000004\t9\tform a circle around and surround',
  '00000005\t9\tmove on foot at a regular pace',
  '##LEM',
  'fall\t00000001',
  'climb\t00000002',
  'scatter\t00000003',
  'surround\t00000004',
  'walk\t00000005',
  '##EXC',
  'fell\tfall',
  '##REF',
].join('\n')

describe('verb resolution (convey ConveyVerbLexicon.topographicalCategory)', () => {
  beforeAll(async () => {
    await loadConveyVerbData(BLOB)
  })

  it('picks the shape from the first word that has a category, with the sentence as context', () => {
    expect(topographicalCategoryOf('The leaves fell to the ground')).toBe('Descent')
    expect(topographicalCategoryOf('The balloon will climb into the sky')).toBe('Ascent')
    expect(topographicalCategoryOf('The seeds scatter')).toBe('Scatter')
    expect(topographicalCategoryOf('The wolves surround the camp')).toBe('Encircle')
    expect(topographicalCategoryOf('She will walk to the store')).toBeNull()
  })

  it('the element lays out by the verb, and flows as text when the verb has no shape', () => {
    document.body.innerHTML = `
      <convey-topographical-layout id="a">The leaves fell down</convey-topographical-layout>
      <convey-topographical-layout id="b">She will walk home</convey-topographical-layout>`
    const a = document.querySelector('#a') as ConveyTopographicalLayoutElement
    const b = document.querySelector('#b') as ConveyTopographicalLayoutElement
    expect(a.category).toBe('Descent')
    expect(a.shadowRoot!.querySelectorAll('.layout > span')).toHaveLength(4)
    expect(b.category).toBeNull()
    expect(b.shadowRoot!.querySelector('.flow')!.textContent).toBe('She will walk home')
  })
})

describe('<convey-topographical-layout>', () => {
  it('an explicit path wins over the verb, and reads the text attribute over the content', () => {
    document.body.innerHTML = '<convey-topographical-layout path="ascent" text="one two three">ignored</convey-topographical-layout>'
    const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
    expect(el.category).toBe('Ascent')
    expect([...el.shadowRoot!.querySelectorAll('.layout > span')].map((s) => s.textContent)).toEqual(['one', 'two', 'three'])
  })

  it('takes a custom path function', () => {
    document.body.innerHTML = '<convey-topographical-layout>a b c</convey-topographical-layout>'
    const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
    el.path = (index) => ({ x: index * 10, y: 0 })
    const spans = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.layout > span')]
    expect(spans.map((s) => s.style.left)).toEqual(['0px', '10px', '20px'])
    expect(el.category).toBeNull()
  })

  it('announces a change of shape', () => {
    document.body.innerHTML = '<convey-topographical-layout path="descent">a b</convey-topographical-layout>'
    const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
    const seen: unknown[] = []
    el.addEventListener('convey-topographical-layout-change', (e) => seen.push((e as CustomEvent).detail.category))
    el.setAttribute('path', 'scatter')
    expect(seen).toEqual(['Scatter'])
  })

  it('without a resolver, auto flows as text', () => {
    setTopographicalResolver(undefined)
    document.body.innerHTML = '<convey-topographical-layout>The leaves fell</convey-topographical-layout>'
    const el = document.querySelector('convey-topographical-layout') as ConveyTopographicalLayoutElement
    expect(el.category).toBeNull()
    expect(el.shadowRoot!.querySelector('.flow')).not.toBeNull()
  })
})
