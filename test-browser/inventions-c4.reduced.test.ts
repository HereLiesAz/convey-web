import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/margin.js'
import '../src/fidelity.js'
import '../src/scope.js'
import '../src/graft.js'
import '../src/nucleation.js'
import '../src/burn.js'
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

// With `prefers-reduced-motion: reduce` (policy `rest`) nothing in tranche C4 may animate, and
// every change still lands at once on the state the animation would have ended on.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T
const box = (el: Element) => el.getBoundingClientRect()
const animating = (host: Element) => host.shadowRoot!.getAnimations().length

afterEach(() => {
  document.body.innerHTML = ''
})

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

describe('reduced motion', () => {
  it('margin: the thread appears and disappears at once, with no animation', async () => {
    document.body.innerHTML = '<convey-margin block-id="p"><p style="margin:0;height:30px">x</p></convey-margin>'
    const m = document.querySelector('convey-margin') as ConveyMarginElement
    m.notes = [{ id: 'a', author: 'Ada', body: 'Cut.' }]
    const h0 = box(m).height
    q<HTMLButtonElement>(m, '.tick').click()
    expect(q<HTMLElement>(m, '.thread').hidden).toBe(false)
    expect(animating(m)).toBe(0)
    expect(box(m).height).toBeGreaterThan(h0 + 20)
    q<HTMLButtonElement>(m, '.tick').click()
    expect(q<HTMLElement>(m, '.thread').hidden).toBe(true)
    expect(animating(m)).toBe(0)
    expect(box(m).height).toBeCloseTo(h0, 0)
  })

  it('fidelity: the faces swap at once', async () => {
    document.body.innerHTML = '<convey-fidelity><div slot="raw">r</div><div slot="rendered">x</div></convey-fidelity>'
    const f = document.querySelector('convey-fidelity') as ConveyFidelityElement
    f.toggle()
    expect(q<HTMLElement>(f, '.raw').hidden).toBe(false)
    expect(q<HTMLElement>(f, '.rendered').hidden).toBe(true)
    expect(animating(f)).toBe(0)
    expect(getComputedStyle(q(f, '.raw')).opacity).toBe('1')
  })

  it('scope: a block compresses and returns at once', async () => {
    document.body.innerHTML = `
      <convey-scope>
        <convey-scope-block block-id="a" landmark="A"><div style="height:100px">A</div></convey-scope-block>
        <convey-scope-block block-id="b" landmark="B"><div style="height:100px">B</div></convey-scope-block>
      </convey-scope>`
    const [a, b] = [...document.querySelectorAll('convey-scope-block')] as ConveyScopeBlockElement[]
    q<HTMLElement>(b!, '.frame').click()
    expect(box(a!).height).toBeLessThan(60)
    expect(animating(a!)).toBe(0)
    expect(q<HTMLElement>(a!, '.landmark').textContent).toBe('A')
    q<HTMLElement>(b!, '.frame').click()
    expect(box(a!).height).toBeGreaterThan(100)
  })

  it('graft: the seam opens and closes at once', async () => {
    document.body.innerHTML = '<convey-graft></convey-graft>'
    const seam = document.querySelector('convey-graft') as ConveyGraftSeamElement
    const state = new ConveyGraftState<string>()
    seam.state = state as unknown as ConveyGraftState<unknown>
    state.lift('x', 'Intro', 0, 'Intro')
    expect(box(q(seam, '.seam')).height).toBeGreaterThanOrEqual(44)
    expect(animating(seam)).toBe(0)
    state.cancel()
    expect(box(seam).height).toBe(0)
  })

  it('nucleation: the front is simply there (full radius, nothing running) and the mode settles to solid at once', async () => {
    document.body.innerHTML = '<convey-nucleation style="display:block;width:300px;height:200px"><p>x</p></convey-nucleation>'
    const host = document.querySelector('convey-nucleation') as ConveyNucleationElement
    const state = new ConveyNucleationState<string>()
    host.state = state as unknown as ConveyNucleationState<unknown>
    const hb = box(host)
    state.nucleate('Select', { x: hb.left + 40, y: hb.top + 30 })
    expect(animating(host)).toBe(0)
    expect(state.phase).toBe('solid')
    const fill = q<SVGCircleElement>(host, '.fill')
    const expected = conveyNucleationRadius({ x: 40, y: 30 }, { left: 0, top: 0, right: 300, bottom: 200 }, 1)
    expect(box(fill).width / 2).toBeCloseTo(expected, 0)
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(false)
    expect(q<HTMLElement>(host, '.status').textContent).toBe('Entered Select mode')
  })

  it('burn: the strip opens at once, and still commits when its window ends', async () => {
    document.body.innerHTML = '<convey-burn></convey-burn>'
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    const state = new ConveyBurnState<number>(1000, 200)
    edge.state = state as unknown as ConveyBurnState<unknown>
    let committed = 0
    edge.addEventListener('convey-burn-commit', () => committed++)
    state.runBurn([{ id: 'c', value: 1, label: 'Old', lastTouchedAtMillis: 0 }], 10_000)
    expect(box(q(edge, '.strip')).height).toBeGreaterThanOrEqual(44)
    expect(animating(edge)).toBe(0)
    await sleep(500)
    expect(committed).toBe(1)
    expect(box(edge).height).toBe(0)
  })
})
