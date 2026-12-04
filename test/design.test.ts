import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ConveyDesignSolver,
  columnWidth,
  createDomMeasurer,
  type ConveyDesignAxes,
  type ConveyDesignLine,
  type ConveyDesignMeasure,
} from '../src/components/design.js'
import type { ConveyDesignElement, ConveyDesignPageElement } from '../src/components/design.js'

function assertClose(actual: number, expected: number, tolerance = 0.01): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance)
}

describe('nominalSize', () => {
  it('is monotonic across levels', () => {
    const body = ConveyDesignSolver.nominalSize('body')
    const h3 = ConveyDesignSolver.nominalSize('header3')
    const h2 = ConveyDesignSolver.nominalSize('header2')
    const h1 = ConveyDesignSolver.nominalSize('header1')
    const title = ConveyDesignSolver.nominalSize('title')
    expect(body).toBeLessThan(h3)
    expect(h3).toBeLessThan(h2)
    expect(h2).toBeLessThan(h1)
    expect(h1).toBeLessThan(title)
  })

  it('falls out of one modular-scale ratio', () => {
    const base = 16
    const ratio = 1.333
    expect(ConveyDesignSolver.nominalSize('body', base, ratio)).toBe(base)
    assertClose(ConveyDesignSolver.nominalSize('header3', base, ratio), base * ratio)
    assertClose(ConveyDesignSolver.nominalSize('title', base, ratio), base * ratio ** 4, 0.05)
  })
})

describe('nominalWeight', () => {
  it('is monotonic across levels', () => {
    expect(ConveyDesignSolver.nominalWeight('body')).toBeLessThan(ConveyDesignSolver.nominalWeight('header3'))
    expect(ConveyDesignSolver.nominalWeight('header1')).toBeLessThan(ConveyDesignSolver.nominalWeight('title'))
  })
})

describe('inkScore', () => {
  it('scales with the square of font size', () => {
    const small = ConveyDesignSolver.inkScore('hello', 10, 400)
    const big = ConveyDesignSolver.inkScore('hello', 20, 400)
    assertClose(big / small, 4)
  })

  it('scales with the stroke weight factor', () => {
    const regular = ConveyDesignSolver.inkScore('hello', 16, 400)
    const bold = ConveyDesignSolver.inkScore('hello', 16, 800)
    assertClose(bold / regular, 2)
  })
})

describe('naturalWidth', () => {
  it('grows linearly with font size', () => {
    const narrow = ConveyDesignSolver.naturalWidth('hello world', 10)
    const wide = ConveyDesignSolver.naturalWidth('hello world', 20)
    assertClose(wide / narrow, 2)
  })

  it('shrinks with condensation', () => {
    const normal = ConveyDesignSolver.naturalWidth('hello world', 16, 100)
    const condensed = ConveyDesignSolver.naturalWidth('hello world', 16, 75)
    expect(condensed).toBeLessThan(normal)
  })
})

describe('solveToWidth', () => {
  it('reaches a close width within lever bounds', () => {
    const nominal: ConveyDesignAxes = { fontSizeSp: 16, weight: 400, condensation: 100, trackingSp: 0 }
    const target = 180
    const fit = ConveyDesignSolver.solveToWidth('a modest headline', nominal, target)
    expect(fit).not.toBeNull()
    const actual = ConveyDesignSolver.naturalWidth('a modest headline', fit!.fontSizeSp, fit!.condensation, fit!.trackingSp)
    expect(Math.abs(actual - target)).toBeLessThanOrEqual(target * 0.12)
  })
})

describe('solveBlock', () => {
  it('renders a single freestanding line at nominal axes', () => {
    const lines: ConveyDesignLine[] = [{ text: 'Only line', level: 'title', alignment: 'left' }]
    const solved = ConveyDesignSolver.solveBlock(lines, 400)

    expect(solved).toHaveLength(1)
    expect(solved[0].axes.fontSizeSp).toBe(ConveyDesignSolver.nominalSize('title'))
    expect(solved[0].mirrored).toBe(false)
  })

  it('has the second line inherit the leftover column from a left-aligned defining line', () => {
    const lines: ConveyDesignLine[] = [
      { text: 'Co', level: 'header1', alignment: 'left' },
      { text: 'A modest location name', level: 'body', alignment: 'left' },
    ]
    const fullWidth = 500
    const solved = ConveyDesignSolver.solveBlock(lines, fullWidth)

    const definingColumn = solved[0].column
    const second = solved[1]
    if (!second.mirrored) {
      assertClose(second.column.start, definingColumn.end)
      assertClose(second.column.end, fullWidth)
    }
  })

  it('triggers the mirror-fallback rule when the leftover column is too narrow', () => {
    const lines: ConveyDesignLine[] = [
      { text: 'A rather long title that spans most of the available width already', level: 'title', alignment: 'left' },
      { text: 'Another full sentence of real content', level: 'body', alignment: 'left' },
    ]
    const fullWidth = 320
    const solved = ConveyDesignSolver.solveBlock(lines, fullWidth)

    const second = solved[1]
    expect(second.mirrored).toBe(true)
    const definingColumn = solved[0].column
    assertClose(second.column.start, fullWidth - definingColumn.end)
    assertClose(second.column.end, fullWidth - definingColumn.start)
  })

  it('makes the next line fill full width too when the defining line is justified', () => {
    const lines: ConveyDesignLine[] = [
      { text: 'A full-width justified headline here', level: 'title', alignment: 'justify' },
      { text: 'Subtitle', level: 'body', alignment: 'left' },
    ]
    const fullWidth = 400
    const solved = ConveyDesignSolver.solveBlock(lines, fullWidth)

    expect(solved[0].column.start).toBe(0)
    expect(solved[0].column.end).toBe(fullWidth)
    if (!solved[1].mirrored) {
      assertClose(solved[1].column.start, 0)
      assertClose(solved[1].column.end, fullWidth)
    }
  })

  it('lets an explicit column override inheritance', () => {
    const explicit = { start: 50, end: 150 }
    const lines: ConveyDesignLine[] = [
      { text: 'Tag', level: 'header1', alignment: 'left' },
      { text: 'Explicit', level: 'body', alignment: 'left', explicitColumn: explicit },
    ]
    const solved = ConveyDesignSolver.solveBlock(lines, 400)

    if (!solved[1].mirrored) {
      expect(solved[1].column).toEqual(explicit)
    }
  })

  it("uses the defining line's explicit column instead of carving one", () => {
    const explicit = { start: 120, end: 380 }
    const solved = ConveyDesignSolver.solveBlock([{ text: 'Tag', level: 'header1', alignment: 'left', explicitColumn: explicit }], 400)
    expect(solved[0]!.column).toEqual(explicit)
  })

  it('never mirrors a later line away from its explicit column, even one too narrow to fill', () => {
    const explicit = { start: 10, end: 14 }
    const lines: ConveyDesignLine[] = [
      { text: 'Tag', level: 'header1', alignment: 'left' },
      { text: 'A sentence far too long for four pixels', level: 'body', alignment: 'left', explicitColumn: explicit },
    ]
    const solved = ConveyDesignSolver.solveBlock(lines, 400)
    expect(solved[1]!.mirrored).toBe(false)
    expect(solved[1]!.column).toEqual(explicit)
  })
})

describe('columnWidth', () => {
  it('returns the span between start and end', () => {
    expect(columnWidth({ start: 10, end: 60 })).toBe(50)
  })

  it('never goes negative', () => {
    expect(columnWidth({ start: 60, end: 10 })).toBe(0)
  })
})

describe('solvePage', () => {
  it('makes the second block treat the full screen as its measure when the first block does not span it', () => {
    const fullWidth = 500
    const block1: ConveyDesignLine[] = [{ text: 'Co', level: 'header1', alignment: 'left' }]
    const block2: ConveyDesignLine[] = [{ text: 'A modest location name', level: 'body', alignment: 'left' }]

    const solved = ConveyDesignSolver.solvePage([block1, block2], fullWidth)
    expect(solved).toHaveLength(2)

    const block1RightEdge = Math.max(...solved[0]!.map((l) => l.column.end))
    const secondBlockFirstLine = solved[1]![0]!
    if (!secondBlockFirstLine.mirrored) {
      assertClose(secondBlockFirstLine.column.start, block1RightEdge)
    }
  })

  it('mirrors the whole prior block when the leftover is too narrow', () => {
    // Chosen so block 1's own natural width leaves a real but small (<15% of fullWidth)
    // leftover, triggering the mirror-fallback rather than the ordinary column-fill path.
    const fullWidth = 320
    const block1: ConveyDesignLine[] = [{ text: 'A short line', level: 'title', alignment: 'left' }]
    const block2: ConveyDesignLine[] = [{ text: 'Another full sentence of real content', level: 'body', alignment: 'left' }]

    const solved = ConveyDesignSolver.solvePage([block1, block2], fullWidth)
    expect(solved[1]![0]!.mirrored).toBe(true)
  })

  it('balances a shorter block\'s height toward the prior block\'s height', () => {
    const fullWidth = 400
    const threeLineBlock: ConveyDesignLine[] = [
      { text: 'Tagline here', level: 'header2', alignment: 'justify' },
      { text: 'Company Name', level: 'title', alignment: 'justify' },
      { text: 'Location', level: 'body', alignment: 'justify' },
    ]
    const twoLineBlock: ConveyDesignLine[] = [
      { text: 'Short', level: 'body', alignment: 'justify' },
      { text: 'Two', level: 'body', alignment: 'justify' },
    ]

    const solved = ConveyDesignSolver.solvePage([threeLineBlock, twoLineBlock], fullWidth)
    const threeLineHeight = solved[0]!.reduce((sum, l) => sum + l.axes.fontSizeSp, 0)
    const twoLineHeightUnbalanced = twoLineBlock.reduce((sum, l) => sum + ConveyDesignSolver.nominalSize(l.level ?? 'body'), 0)
    const twoLineHeightBalanced = solved[1]!.reduce((sum, l) => sum + l.axes.fontSizeSp, 0)

    expect(Math.abs(twoLineHeightBalanced - threeLineHeight)).toBeLessThan(Math.abs(twoLineHeightUnbalanced - threeLineHeight))
  })

  it('matches solveBlock on a single block', () => {
    const fullWidth = 400
    const lines: ConveyDesignLine[] = [{ text: 'Only block', level: 'title', alignment: 'left' }]
    const page = ConveyDesignSolver.solvePage([lines], fullWidth)
    const block = ConveyDesignSolver.solveBlock(lines, fullWidth)

    expect(page).toHaveLength(1)
    expect(page[0]).toEqual(block)
  })
})

describe('measure injection', () => {
  // A measure that ignores text/condensation/tracking and returns fontSizeSp verbatim -- chosen
  // so its output is trivially distinguishable from naturalWidth's (which scales with both
  // character count and fontSize together), proving solveToWidth actually used the injected
  // function rather than silently falling back to the default.
  const identityMeasure: ConveyDesignMeasure = (_text, fontSizeSp) => fontSizeSp

  it('solveToWidth uses an injected measure instead of naturalWidth', () => {
    const nominal: ConveyDesignAxes = { fontSizeSp: 16, weight: 400, condensation: 100, trackingSp: 0 }
    const fit = ConveyDesignSolver.solveToWidth('hello world', nominal, 20, { measure: identityMeasure, maxSizeSp: 40 })

    expect(fit).not.toBeNull()
    assertClose(fit!.fontSizeSp, 20, 1)
  })

  it('solveBlock uses an injected measure for column carving and column-fill alike', () => {
    const lines: ConveyDesignLine[] = [
      { text: 'Defining', level: 'header1', alignment: 'left' },
      { text: 'Second line', level: 'body', alignment: 'left' },
    ]
    const fullWidth = 200
    const solved = ConveyDesignSolver.solveBlock(lines, fullWidth, undefined, undefined, identityMeasure)

    // The defining line's column should equal identityMeasure's output (its own nominal
    // fontSize), not naturalWidth's much larger character-scaled estimate.
    const definingNominalSize = ConveyDesignSolver.nominalSize('header1')
    assertClose(solved[0]!.column.end, Math.min(definingNominalSize, fullWidth), 1)
  })

  it('solvePage threads the injected measure through to every block', () => {
    const block1: ConveyDesignLine[] = [{ text: 'Short', level: 'header1', alignment: 'left' }]
    const block2: ConveyDesignLine[] = [{ text: 'Also short', level: 'body', alignment: 'left' }]
    const fullWidth = 200

    const solved = ConveyDesignSolver.solvePage([block1, block2], fullWidth, undefined, undefined, identityMeasure)
    const definingNominalSize = ConveyDesignSolver.nominalSize('header1')
    assertClose(solved[0]![0]!.column.end, Math.min(definingNominalSize, fullWidth), 1)
  })
})

describe('createDomMeasurer', () => {
  it('returns 0 for empty text without touching the DOM', () => {
    const measure = createDomMeasurer()
    expect(measure('', 16)).toBe(0)
  })

  it('falls back to naturalWidth in a layout-less environment (jsdom reports zero-width rects)', () => {
    const measure = createDomMeasurer()
    const fallback = ConveyDesignSolver.naturalWidth('hello world', 16, 100, 0)
    expect(measure('hello world', 16, 100, 0)).toBe(fallback)
  })

  it('reuses one hidden span across calls rather than leaking a new one each time', () => {
    const countHiddenSpans = () => Array.from(document.body.querySelectorAll('span')).filter((el) => el.style.visibility === 'hidden').length
    const before = countHiddenSpans()

    const measure = createDomMeasurer()
    measure('first', 16)
    measure('second', 16)
    measure('third', 16)

    expect(countHiddenSpans() - before).toBe(1)
  })
})

describe('solvePage with empty blocks', () => {
  it('an empty first block does not throw and stays empty; the next block solves as the first', () => {
    const lines: ConveyDesignLine[] = [{ text: 'Hello', level: 'header1', alignment: 'left' }]
    const solved = ConveyDesignSolver.solvePage([[], lines], 300)
    expect(solved[0]).toEqual([])
    expect(solved[1]).toHaveLength(1)
    expect(solved[1]).toEqual(ConveyDesignSolver.solveBlock(lines, 300))
  })

  it('an empty block in the middle is skipped as a reference rather than breaking the relation', () => {
    const a: ConveyDesignLine[] = [{ text: 'Short', level: 'header1', alignment: 'left' }]
    const b: ConveyDesignLine[] = [{ text: 'Related line', level: 'body', alignment: 'left' }]
    const withGap = ConveyDesignSolver.solvePage([a, [], b], 400)
    const without = ConveyDesignSolver.solvePage([a, b], 400)
    expect(withGap[1]).toEqual([])
    expect(withGap[2]).toEqual(without[1])
  })

  it('all blocks empty yields all empty', () => {
    expect(ConveyDesignSolver.solvePage([[], []], 300)).toEqual([[], []])
  })
})

describe('the measure receives the weight the line will render at', () => {
  it('solveToWidth passes the nominal weight to the measure on every call', () => {
    const weights: Array<number | undefined> = []
    const measure: ConveyDesignMeasure = (_t, size, _c, _tr, weight) => {
      weights.push(weight)
      return size * 3
    }
    ConveyDesignSolver.solveToWidth('abc', { fontSizeSp: 16, weight: 650, condensation: 100, trackingSp: 0 }, 60, { measure })
    expect(weights.length).toBeGreaterThan(0)
    expect(weights.every((w) => w === 650)).toBe(true)
  })

  it('solveBlock measures each line at its own level weight', () => {
    const seen = new Map<string, Set<number | undefined>>()
    const measure: ConveyDesignMeasure = (text, size, _c, _tr, weight) => {
      if (!seen.has(text)) seen.set(text, new Set())
      seen.get(text)!.add(weight)
      return size * text.length * 0.5
    }
    ConveyDesignSolver.solveBlock(
      [
        { text: 'Title', level: 'title', alignment: 'left' },
        { text: 'body text here', level: 'body', alignment: 'left' },
      ],
      400,
      undefined,
      undefined,
      measure,
    )
    expect([...seen.get('Title')!]).toEqual([ConveyDesignSolver.nominalWeight('title')])
    expect([...seen.get('body text here')!]).toEqual([ConveyDesignSolver.nominalWeight('body')])
  })

  it('naturalWidth ignores weight (the approximation has no weight model)', () => {
    expect(ConveyDesignSolver.naturalWidth('hello', 16, 100, 0, 900)).toBe(ConveyDesignSolver.naturalWidth('hello', 16, 100, 0, 100))
  })

  it('the DOM measurer sets the wght axis it was given, so a bolder line is measured bold', () => {
    const measure = createDomMeasurer()
    measure('probe text', 16, 100, 0, 700)
    const span = Array.from(document.body.querySelectorAll('span')).filter((el) => el.style.visibility === 'hidden').at(-1)!
    const settings = (span.style as CSSStyleDeclaration & { fontVariationSettings: string }).fontVariationSettings
    expect(settings).toContain('700')
    measure('probe text', 16, 100, 0, 300)
    expect((span.style as CSSStyleDeclaration & { fontVariationSettings: string }).fontVariationSettings).toContain('300')
  })

  it('the DOM measurer works before <body> exists', () => {
    const body = document.body
    body.remove()
    try {
      const measure = createDomMeasurer()
      expect(() => measure('early', 16)).not.toThrow()
      expect(document.documentElement.querySelector('span')).not.toBeNull()
    } finally {
      document.documentElement.appendChild(body)
    }
  })
})

describe('<convey-design> places rows in their solved columns', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  async function mountDesign(lines: ConveyDesignLine[], fullWidthSp = 400): Promise<HTMLElement[]> {
    await import('../src/components/design.js')
    const el = document.createElement('convey-design') as ConveyDesignElement
    el.measure = ConveyDesignSolver.naturalWidth
    document.body.appendChild(el)
    el.fullWidthSp = fullWidthSp
    el.lines = lines
    return [...el.shadowRoot!.querySelectorAll('.row')] as HTMLElement[]
  }

  it('a right-aligned defining line carves the left slot for the next line: the row margin and width follow the column', async () => {
    const lines: ConveyDesignLine[] = [
      { text: 'Right', level: 'header1', alignment: 'right' },
      { text: 'a', level: 'body', alignment: 'left' },
    ]
    const solved = ConveyDesignSolver.solveBlock(lines, 400)
    const rows = await mountDesign(lines)
    expect(rows).toHaveLength(2)
    solved.forEach((s, i) => {
      expect(rows[i]!.style.marginLeft).toBe(`${s.column.start}px`)
      expect(rows[i]!.style.width).toBe(`${columnWidth(s.column)}px`)
    })
    // The defining line is pushed right: it really sits somewhere other than the origin.
    expect(parseFloat(rows[0]!.style.marginLeft)).toBeGreaterThan(0)
  })

  it('justifies/aligns text inside its column per alignment', async () => {
    const rows = await mountDesign([
      { text: 'a', level: 'body', alignment: 'center' },
      { text: 'b', level: 'body', alignment: 'right', explicitColumn: { start: 0, end: 300 } },
    ])
    expect(rows[0]!.style.justifyContent).toBe('center')
    expect(rows[1]!.style.justifyContent).toBe('flex-end')
  })

  it('a mirrored line is marked data-mirrored', async () => {
    const lines: ConveyDesignLine[] = [
      { text: 'A very long defining line of text', level: 'header1', alignment: 'left' },
      { text: 'x', level: 'body', alignment: 'left' },
    ]
    const solved = ConveyDesignSolver.solveBlock(lines, 300)
    const rows = await mountDesign(lines, 300)
    solved.forEach((s, i) => expect(rows[i]!.hasAttribute('data-mirrored')).toBe(s.mirrored))
  })

  it('re-solves when a web font finishes loading', async () => {
    await import('../src/components/design.js')
    const fonts = new EventTarget() as EventTarget & { ready?: unknown }
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    try {
      const calls: number[] = []
      const measure: ConveyDesignMeasure = (t, size) => {
        calls.push(1)
        return t.length * size * 0.5
      }
      const el = document.createElement('convey-design') as ConveyDesignElement
      el.measure = measure
      el.lines = [{ text: 'hello', level: 'body' }]
      document.body.appendChild(el)
      const before = calls.length
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(calls.length).toBeGreaterThan(before)

      el.remove()
      const afterRemoval = calls.length
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(calls.length).toBe(afterRemoval) // listener removed on disconnect
    } finally {
      delete (document as unknown as { fonts?: unknown }).fonts
    }
  })

  it('<convey-design-page> also re-solves on font load and places rows', async () => {
    await import('../src/components/design.js')
    const fonts = new EventTarget()
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    try {
      let calls = 0
      const el = document.createElement('convey-design-page') as ConveyDesignPageElement
      el.measure = (t, size) => {
        calls++
        return t.length * size * 0.5
      }
      el.blocks = [[{ text: 'hello', level: 'body' }], []]
      document.body.appendChild(el)
      const before = calls
      fonts.dispatchEvent(new Event('loadingdone'))
      expect(calls).toBeGreaterThan(before)
      expect(el.shadowRoot!.querySelectorAll('.block')).toHaveLength(2)
    } finally {
      delete (document as unknown as { fonts?: unknown }).fonts
    }
  })
})
