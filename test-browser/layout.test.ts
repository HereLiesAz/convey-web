import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/enter.js'
import '../src/affordance.js'
import '../src/migration.js'
import { ConveyDesignSolver, createDomMeasurer } from '../src/components/design.js'
import type { ConveyDesignElement } from '../src/components/design.js'
import '../src/components/design.js'
import { fontVariationSettings } from '../src/tokens/type.js'

// Geometry that only a layout engine can answer. Each test names the old failure.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function mount<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html
  return document.body.firstElementChild as T
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('display:contents hosts have no box, so their child is what is measured and moved', () => {
  it('convey-origin records the child box, not the host zero rect', async () => {
    mount(`
      <convey-system id="sys" style="display:block;padding:40px 0 0 70px">
        <convey-origin key="m1"><div id="row" style="width:120px;height:30px">row</div></convey-origin>
      </convey-system>`)
    await customElements.whenDefined('convey-system')
    await frame()
    const sys = document.getElementById('sys') as HTMLElement & {
      originRegistry: { boundsFor(k: string): { x: number; y: number; width: number; height: number } | undefined }
    }
    const row = document.getElementById('row')!.getBoundingClientRect()
    const host = document.querySelector('convey-origin')!.getBoundingClientRect()
    expect(host.width).toBe(0)
    const bounds = sys.originRegistry.boundsFor('m1')!
    expect(bounds.width).toBe(120)
    expect(bounds.height).toBe(30)
    expect(bounds.x).toBeCloseTo(row.x, 1)
    expect(bounds.y).toBeCloseTo(row.y, 1)
  })

  it('convey-enter starts on the origin rectangle and settles on its own box', async () => {
    mount(`
      <convey-system id="sys" style="display:block;position:relative;height:600px">
        <convey-origin key="m1"><div id="row" style="width:100px;height:20px;margin:10px">row</div></convey-origin>
        <div id="holder" style="position:absolute;left:200px;top:300px;width:400px;height:200px"></div>
      </convey-system>`)
    await customElements.whenDefined('convey-system')
    await frame()
    const originRect = document.getElementById('row')!.getBoundingClientRect()

    const enter = document.createElement('convey-enter')
    enter.setAttribute('key', 'm1')
    enter.style.width = '400px'
    enter.style.height = '200px'
    enter.textContent = 'detail'
    document.getElementById('holder')!.appendChild(enter)
    await frame()
    await frame()
    await sleep(0)

    const anim = enter.getAnimations()[0]!
    expect(anim).toBeDefined()
    anim.pause()
    anim.currentTime = 0
    const start = enter.getBoundingClientRect()
    expect(start.width).toBeCloseTo(originRect.width, 0)
    expect(start.height).toBeCloseTo(originRect.height, 0)
    expect(start.x + start.width / 2).toBeCloseTo(originRect.x + originRect.width / 2, 0)
    expect(start.y + start.height / 2).toBeCloseTo(originRect.y + originRect.height / 2, 0)

    anim.finish()
    const end = enter.getBoundingClientRect()
    expect(end.width).toBeCloseTo(400, 0)
    expect(end.height).toBeCloseTo(200, 0)
  })

  it('convey-affordance moves its child; the display:contents host has nothing to move', async () => {
    const host = mount<HTMLElement>(
      '<convey-affordance kind="swipe-hint" delay="0"><button style="width:80px;height:30px">Go</button></convey-affordance>',
    )
    await sleep(80)
    const button = host.firstElementChild as HTMLElement
    expect(button.getAnimations()).toHaveLength(1)
    expect(host.getAnimations()).toHaveLength(0)
    expect(getComputedStyle(host).display).toBe('contents')
  })
})

describe('convey-migration geometry', () => {
  const corners: Array<[string, (h: DOMRect, r: DOMRect) => number[]]> = [
    ['bottom-end', (h, r) => [h.right - r.right, h.bottom - r.bottom]],
    ['top-start', (h, r) => [r.left - h.left, r.top - h.top]],
    ['bottom-start', (h, r) => [r.left - h.left, h.bottom - r.bottom]],
    ['top-end', (h, r) => [h.right - r.right, r.top - h.top]],
  ]
  for (const [corner, gaps] of corners) {
    it(`the control box edge, not its centre, sits the padding from the ${corner} corner`, async () => {
      const wrap = mount<HTMLElement>(
        `<div style="position:relative;width:400px;height:300px"><convey-migration corner="${corner}"><div slot="content">list</div><button slot="creation-control">+</button></convey-migration></div>`,
      )
      const mig = wrap.firstElementChild as HTMLElement
      await frame()
      const box = mig.shadowRoot!.querySelector('.control-box') as HTMLElement
      const [gx, gy] = gaps(mig.getBoundingClientRect(), box.getBoundingClientRect())
      expect(gx).toBeCloseTo(16, 0)
      expect(gy).toBeCloseTo(16, 0)
      expect(box.getBoundingClientRect().width).toBeCloseTo(56, 0)
    })
  }
})

describe('createDomMeasurer', () => {
  const fontUrl = new URL('../fonts/Azrienoch-VF.woff2', import.meta.url).href

  // One font load for the whole file: the family cannot be unregistered, so the order below is
  // the contract (the re-solve test runs first, while the family is still unloaded).
  it('re-solves a block against the real glyphs when the web font finishes loading', async () => {
    const lines = [
      { text: 'Hello', level: 'title' as const, alignment: 'left' as const },
      { text: 'wide world web', level: 'header1' as const },
    ]
    const el = mount<ConveyDesignElement>('<convey-design></convey-design>')
    el.fullWidthSp = 600
    el.lines = lines
    const secondLine = () => el.shadowRoot!.querySelectorAll<HTMLElement>('.row > *')[1]!
    const sizeBefore = secondLine().style.fontSize
    const rowBefore = secondLine().parentElement

    const face = new FontFace('Azrienoch', `url(${fontUrl})`, { weight: '100 900', stretch: '0% 100%' })
    document.fonts.add(face)
    await face.load()
    await document.fonts.ready
    await frame()

    // A re-render happened (the old row was replaced) and the size now fits the real font.
    expect(secondLine().parentElement).not.toBe(rowBefore)
    expect(secondLine().style.fontSize).not.toBe(sizeBefore)
    const row = secondLine().parentElement as HTMLElement
    const column = Number.parseFloat(row.style.width)
    expect(secondLine().getBoundingClientRect().width).toBeGreaterThan(column * 0.9)
    expect(secondLine().getBoundingClientRect().width).toBeLessThan(column * 1.05)
  })

  it('measures at the weight the line will render with', async () => {
    const measure = createDomMeasurer()
    const text = 'Heavy headline text'
    const light = measure(text, 40, 100, 0, 200)
    const heavy = measure(text, 40, 100, 0, 900)
    expect(heavy).toBeGreaterThan(light + 5)

    // And it agrees with what a real element renders at that weight.
    const probe = document.createElement('span')
    probe.textContent = text
    probe.style.cssText = `position:absolute;white-space:pre;font-family:'Azrienoch';font-size:40px;font-variation-settings:${fontVariationSettings({ Width: 100, Weight: 900 })}`
    document.body.appendChild(probe)
    expect(heavy).toBeCloseTo(probe.getBoundingClientRect().width, 0)
  })

  // The line must be long enough to fill the column within the solver's own size cap (1.5x nominal): Azrienoch 1.2's
  // letterforms are narrower than 0.1.0's, and a shorter line cannot reach the column however it is sized.
  it('a solved header fills its column at its own weight', () => {
    const measure = createDomMeasurer()
    const solved = ConveyDesignSolver.solveBlock(
      [
        { text: 'Hello', level: 'title', alignment: 'left' },
        { text: 'wide world web wide', level: 'header1' },
      ],
      600,
      16,
      undefined,
      measure,
    )
    const second = solved[1]!
    const width = measure(second.line.text, second.axes.fontSizeSp, second.axes.condensation, second.axes.trackingSp, second.axes.weight)
    const column = second.column.end - second.column.start
    expect(Math.abs(width - column)).toBeLessThanOrEqual(column * 0.05)
  })
})
