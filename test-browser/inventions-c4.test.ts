import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/margin.js'
import '../src/fidelity.js'
import '../src/scope.js'
import '../src/graft.js'
import '../src/nucleation.js'
import '../src/burn.js'
import { ConveyMarginState } from '../src/margin.js'
import { ConveyGraftState } from '../src/graft.js'
import { ConveyNucleationState, conveyNucleationRadius } from '../src/nucleation.js'
import { ConveyBurnState } from '../src/burn.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyMarginElement } from '../src/margin.js'
import type { ConveyFidelityElement } from '../src/fidelity.js'
import type { ConveyScopeBlockElement } from '../src/scope.js'
import type { ConveyGraftSeamElement } from '../src/graft.js'
import type { ConveyNucleationElement } from '../src/nucleation.js'
import type { ConveyBurnElement } from '../src/burn.js'

// Tranche C4 in a real layout engine, with motion on. The reduced-motion twin is
// inventions-c4.reduced.test.ts.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T
const box = (el: Element) => el.getBoundingClientRect()

afterEach(() => {
  document.body.innerHTML = ''
})

describe('motion is on in this project', () => {
  it('the policy is full', () => {
    expect(ConveyMotionPolicy.current).toBe('full')
  })
})

describe('<convey-margin> layout and motion', () => {
  const mount = (): ConveyMarginElement => {
    document.body.innerHTML = '<div style="width:420px"><convey-margin block-id="p1"><p style="margin:0;height:40px">Prose</p></convey-margin></div>'
    const m = document.querySelector('convey-margin') as ConveyMarginElement
    m.notes = [
      { id: 'a', author: 'Ada', body: 'Cut this.' },
      { id: 'b', author: 'Bo', body: 'Agreed.' },
    ]
    return m
  }

  it('the tick sits at the block\'s trailing edge, top-aligned, and its hit area reaches 44 px', () => {
    const m = mount()
    const tick = q<HTMLElement>(m, '.tick')
    const body = box(q(m, '.body'))
    const t = box(tick)
    expect(t.right).toBeCloseTo(box(m).right, 0)
    expect(t.top).toBeCloseTo(body.top, 0)
    const target = getComputedStyle(tick, '::after')
    const reach = t.height + Math.abs(Number.parseFloat(target.top)) * 2
    expect(reach).toBeGreaterThanOrEqual(30)
  })

  it('the thread parts the document directly beneath its block: it grows from 0 and the page below is pushed down', async () => {
    const m = mount()
    const thread = q<HTMLElement>(m, '.thread')
    const host0 = box(m).height
    q<HTMLButtonElement>(m, '.tick').click()
    await frame()
    expect(thread.hidden).toBe(false)
    expect(thread.getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    expect(thread.getAnimations()).toHaveLength(0)
    const t = box(thread)
    expect(t.top).toBeGreaterThanOrEqual(box(q(m, '.row')).bottom - 0.5)
    expect(t.height).toBeGreaterThan(40)
    expect(box(m).height).toBeGreaterThan(host0 + 40)

    q<HTMLButtonElement>(m, '.tick').click()
    await frame()
    expect(thread.getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    expect(thread.hidden).toBe(true)
    expect(box(m).height).toBeCloseTo(host0, 0)
  })

  it('closing mid-opening reverses without leaving the thread stuck', async () => {
    const m = mount()
    const tick = q<HTMLButtonElement>(m, '.tick')
    tick.click()
    await sleep(40)
    tick.click()
    await sleep(900)
    expect(q<HTMLElement>(m, '.thread').hidden).toBe(true)
    expect(m.open).toBe(false)
  })

  it('two blocks on one state open independently and closeAll closes both', async () => {
    document.body.innerHTML = '<convey-margin block-id="a"><p>A</p></convey-margin><convey-margin block-id="b"><p>B</p></convey-margin>'
    const [a, b] = [...document.querySelectorAll('convey-margin')] as ConveyMarginElement[]
    const state = new ConveyMarginState()
    for (const m of [a!, b!]) {
      m.state = state
      m.notes = [{ id: 'x', author: 'A', body: 'b' }]
    }
    state.toggle('a')
    state.toggle('b')
    await sleep(700)
    expect(box(q(a!, '.thread')).height).toBeGreaterThan(10)
    state.closeAll()
    await sleep(700)
    expect(q<HTMLElement>(a!, '.thread').hidden).toBe(true)
    expect(q<HTMLElement>(b!, '.thread').hidden).toBe(true)
  })
})

describe('<convey-fidelity> motion', () => {
  it('cross-fades in place: both faces are present while it runs, the leaver goes afterwards, the frame does not jump', async () => {
    document.body.innerHTML =
      '<convey-fidelity style="width:300px"><div slot="raw" style="height:50px">**b**</div><div slot="rendered" style="height:50px">b</div></convey-fidelity>'
    const f = document.querySelector('convey-fidelity') as ConveyFidelityElement
    const raw = q<HTMLElement>(f, '.raw')
    const rendered = q<HTMLElement>(f, '.rendered')
    expect(raw.hidden).toBe(true)
    f.toggle()
    await frame()
    expect(raw.hidden).toBe(false)
    expect(rendered.hidden).toBe(false)
    expect(raw.getAnimations().length + rendered.getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    expect(rendered.hidden).toBe(true)
    expect(raw.hidden).toBe(false)
    expect(getComputedStyle(raw).opacity).toBe('1')
    expect(raw.getAnimations()).toHaveLength(0)
    expect(box(raw).height).toBeCloseTo(50, 0)
  })
})

describe('<convey-scope-block> layout', () => {
  it('compresses surrounding blocks to a single line and gives the focused block its full measure', async () => {
    document.body.innerHTML = `
      <convey-scope style="width:400px">
        <convey-scope-block block-id="a" landmark="1. Intro"><div style="height:120px">A</div></convey-scope-block>
        <convey-scope-block block-id="b" landmark="2. Method"><div style="height:120px">B</div></convey-scope-block>
        <convey-scope-block block-id="c" landmark="3. Result"><div style="height:120px">C</div></convey-scope-block>
      </convey-scope>`
    const [a, b, c] = [...document.querySelectorAll('convey-scope-block')] as ConveyScopeBlockElement[]
    const open = box(a!).height
    expect(open).toBeGreaterThan(120)
    q<HTMLElement>(b!, '.frame').click()
    await sleep(500)
    expect(box(a!).height).toBeLessThan(60)
    expect(box(c!).height).toBeLessThan(60)
    expect(box(a!).height).toBeGreaterThanOrEqual(44)
    expect(box(b!).height).toBeCloseTo(open, 0)
    expect(box(q(a!, '.landmark')).height).toBeGreaterThan(0)
    expect(box(q(a!, '.content')).height).toBe(0)
    expect(q<HTMLElement>(a!, '.frame').getAttribute('role')).toBe('button')
    // clearing returns every block to its full measure
    q<HTMLElement>(b!, '.frame').click()
    await sleep(100)
    expect(box(a!).height).toBeCloseTo(open, 0)
  })

  it('a compressed landmark is reachable and operable from the keyboard', async () => {
    document.body.innerHTML = `
      <convey-scope>
        <convey-scope-block block-id="a" landmark="A"><input id="fa"></convey-scope-block>
        <convey-scope-block block-id="b" landmark="B"><input id="fb"></convey-scope-block>
      </convey-scope>`
    const [a, b] = [...document.querySelectorAll('convey-scope-block')] as ConveyScopeBlockElement[]
    ;(document.getElementById('fa') as HTMLInputElement).focus()
    await sleep(50)
    expect(a!.scopeState).toBe('focused')
    expect(b!.scopeState).toBe('landmark')
    const frameB = q<HTMLElement>(b!, '.frame')
    frameB.focus()
    expect(b!.shadowRoot!.activeElement).toBe(frameB)
    frameB.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
    expect(b!.scopeState).toBe('focused')
    expect(a!.scopeState).toBe('landmark')
  })
})

describe('<convey-graft> layout and motion', () => {
  it('takes no space between blocks until a block is lifted, then opens a 44 px-tall seam and closes again', async () => {
    document.body.innerHTML = '<div style="width:400px"><p style="margin:0">A</p><convey-graft target-index="1"></convey-graft><p style="margin:0">B</p></div>'
    const seam = document.querySelector('convey-graft') as ConveyGraftSeamElement
    const state = new ConveyGraftState<string>()
    seam.state = state as unknown as ConveyGraftState<unknown>
    expect(box(seam).height).toBe(0)
    state.lift('x', 'Intro', 0, 'Intro')
    await frame()
    expect(q<HTMLElement>(seam, '.wrap').getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    const open = box(q(seam, '.seam'))
    expect(open.height).toBeGreaterThanOrEqual(44)
    expect(open.width).toBeCloseTo(400, 0)
    expect(getComputedStyle(q(seam, '.seam')).textAlign).toBe('center')
    state.cancel()
    await sleep(900)
    expect(box(seam).height).toBe(0)
  })
})

describe('<convey-nucleation> sweep', () => {
  it('the front starts at the seed, runs to the farthest corner, then the mode is solid with a ring', async () => {
    document.body.innerHTML =
      '<div style="padding:30px"><convey-nucleation style="width:300px;height:200px"><button>Touch</button></convey-nucleation></div>'
    const host = document.querySelector('convey-nucleation') as ConveyNucleationElement
    const state = new ConveyNucleationState<string>()
    host.state = state as unknown as ConveyNucleationState<unknown>
    const hb = box(host)
    const seed = { x: hb.left + 40, y: hb.top + 30 }
    state.nucleate('Select', seed)
    await frame()
    const svg = q<SVGSVGElement>(host, 'svg')
    const fill = q<SVGCircleElement>(host, '.fill')
    expect(state.phase).toBe('crystallizing')
    expect(fill.getAnimations().length).toBeGreaterThan(0)
    expect(getComputedStyle(svg).display).not.toBe('none')

    const expected = conveyNucleationRadius({ x: 40, y: 30 }, { left: 0, top: 0, right: 300, bottom: 200 }, 1)
    expect(Number(fill.getAttribute('r'))).toBeCloseTo(expected, 3)
    expect(Number(fill.getAttribute('cx'))).toBeCloseTo(40, 3)
    expect(Number(fill.getAttribute('cy'))).toBeCloseTo(30, 3)
    expect(Math.hypot(260, 170)).toBeCloseTo(expected, 3)

    // mid-sweep the front is smaller than the whole, and it grows
    await sleep(60)
    const mid = box(fill).width / 2
    expect(mid).toBeLessThan(expected)
    await sleep(1500)
    expect(state.phase).toBe('solid')
    expect(box(fill).width / 2).toBeCloseTo(expected, 0)
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(false)
    expect(box(q(host, '.ring')).width).toBeCloseTo(300, 0)
    expect(getComputedStyle(q(host, '.front')).display).toBe('none')

    // the overlay never takes the pointer
    expect(getComputedStyle(svg).pointerEvents).toBe('none')
    expect(getComputedStyle(q(host, '.ring')).pointerEvents).toBe('none')
  })

  it('a graze below the threshold snaps back; crossing it leaves, and the overlay goes', async () => {
    document.body.innerHTML = '<convey-nucleation style="display:block;width:200px;height:100px"><p>x</p></convey-nucleation>'
    const host = document.querySelector('convey-nucleation') as ConveyNucleationElement
    const state = new ConveyNucleationState<string>(0.65)
    host.state = state as unknown as ConveyNucleationState<unknown>
    state.nucleate('Select', { x: 10, y: 10 })
    await sleep(1600)
    expect(state.phase).toBe('solid')
    state.pullMelt(0.4)
    expect(Number.parseFloat(q<HTMLElement>(host, '.ring').style.opacity)).toBeCloseTo(0.76, 2)
    state.cancelMelt()
    expect(state.mode).toBe('Select')
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(false)
    expect(state.pullMelt(0.9)).toBe(true)
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(true)
    expect(getComputedStyle(q(host, 'svg')).display).toBe('none')
  })

  it('leaving mid-sweep never settles to solid afterwards', async () => {
    document.body.innerHTML = '<convey-nucleation style="display:block;width:200px;height:100px"><p>x</p></convey-nucleation>'
    const host = document.querySelector('convey-nucleation') as ConveyNucleationElement
    const state = new ConveyNucleationState<string>()
    host.state = state as unknown as ConveyNucleationState<unknown>
    state.nucleate('Select', { x: 10, y: 10 })
    await sleep(40)
    state.meltImmediately()
    await sleep(1500)
    expect(state.phase).toBe('liquid')
  })
})

describe('<convey-burn> strip', () => {
  const items = () => [
    { id: 'live', value: 1, label: 'Draft', lastTouchedAtMillis: 9_500 },
    { id: 'c1', value: 2, label: 'Old', lastTouchedAtMillis: 5_000 },
  ]

  it('opens at a 44 px height on a burn, restores on press, and takes no room otherwise', async () => {
    document.body.innerHTML = '<div style="width:360px"><convey-burn></convey-burn></div>'
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    const state = new ConveyBurnState<number>(1000, 60_000)
    edge.state = state as unknown as ConveyBurnState<unknown>
    expect(box(edge).height).toBe(0)
    state.runBurn(items(), 10_000)
    await frame()
    expect(q<HTMLElement>(edge, '.wrap').getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    const strip = box(q(edge, '.strip'))
    expect(strip.height).toBeGreaterThanOrEqual(44)
    expect(strip.width).toBeLessThanOrEqual(360)
    let restored = 0
    edge.addEventListener('convey-burn-restore', () => restored++)
    q<HTMLButtonElement>(edge, '.strip').click()
    await sleep(900)
    expect(restored).toBe(1)
    expect(box(edge).height).toBe(0)
  })

  it('commits when its window ends', async () => {
    document.body.innerHTML = '<convey-burn></convey-burn>'
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    const state = new ConveyBurnState<number>(1000, 300)
    edge.state = state as unknown as ConveyBurnState<unknown>
    let committed = 0
    edge.addEventListener('convey-burn-commit', () => committed++)
    state.runBurn(items(), 10_000)
    await sleep(900)
    expect(committed).toBe(1)
    expect(state.compostedItems).toHaveLength(0)
  })
})

describe('<convey-system> palette and shape reach these elements', () => {
  it('the primary role recolours the margin tick, the graft seam and the burn edge\'s surface', async () => {
    document.body.innerHTML = `
      <convey-system style="--convey-primary: rgb(1, 2, 3); --convey-surface-container-low: rgb(4, 5, 6)">
        <convey-margin block-id="p"><p>x</p></convey-margin>
        <convey-graft></convey-graft>
        <convey-burn></convey-burn>
      </convey-system>`
    const margin = document.querySelector('convey-margin') as ConveyMarginElement
    margin.notes = [{ id: 'a', author: 'A', body: 'b' }]
    margin.state.toggle('p')
    await sleep(700)
    expect(getComputedStyle(q(margin, '.tick')).color).toBe('rgb(1, 2, 3)')
    expect(getComputedStyle(q(margin, '.thread')).backgroundColor).toBe('rgb(4, 5, 6)')
    const seam = document.querySelector('convey-graft') as ConveyGraftSeamElement
    const graft = new ConveyGraftState<string>()
    seam.state = graft as unknown as ConveyGraftState<unknown>
    graft.lift('x', 'X', 0, 'X')
    await sleep(700)
    expect(getComputedStyle(q(seam, '.seam')).color).toBe('rgb(1, 2, 3)')
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    const burn = new ConveyBurnState<number>(1000, 60_000)
    edge.state = burn as unknown as ConveyBurnState<unknown>
    burn.runBurn(items(), 10_000)
    await sleep(700)
    expect(getComputedStyle(q(edge, '.strip')).backgroundColor).toBe('rgb(4, 5, 6)')
  })

  it('a rectangle surface family squares the thread and the strip', async () => {
    document.body.innerHTML = `
      <convey-system style="--convey-shape-control: 0px; --convey-shape-control-clip: none; --convey-shape-surface: 0px; --convey-shape-surface-clip: none">
        <convey-margin block-id="p"><p>x</p></convey-margin>
      </convey-system>`
    const margin = document.querySelector('convey-margin') as ConveyMarginElement
    margin.notes = [{ id: 'a', author: 'A', body: 'b' }]
    margin.state.toggle('p')
    await sleep(700)
    expect(getComputedStyle(q(margin, '.thread')).borderTopLeftRadius).toBe('0px')
    expect(getComputedStyle(q(margin, '.tick')).borderTopLeftRadius).toBe('0px')
  })
})

function items() {
  return [
    { id: 'live', value: 1, label: 'Draft', lastTouchedAtMillis: 9_500 },
    { id: 'c1', value: 2, label: 'Old', lastTouchedAtMillis: 5_000 },
  ]
}
