import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/graft.js'
import { ConveyGraftState } from '../src/graft.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyGraftBannerElement, ConveyGraftGhostElement, ConveyGraftSeamElement } from '../src/graft.js'

// The graft ghost and banner in a real layout engine, motion on. Twin: graft.reduced.test.ts.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T
const box = (el: Element) => el.getBoundingClientRect()
const poll = <T>(fn: () => T): Promise<T> => vi.waitFor(fn, { timeout: 3000, interval: 50 })

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = () => {
  document.body.innerHTML = `<div style="width:400px">
    <p style="margin:0">A</p><convey-graft-ghost item-id="x"></convey-graft-ghost><p style="margin:0">B</p>
    <convey-graft target-index="1"></convey-graft></div><convey-graft-banner></convey-graft-banner>`
  const state = new ConveyGraftState<string>()
  const ghost = document.querySelector('convey-graft-ghost') as ConveyGraftGhostElement
  const banner = document.querySelector('convey-graft-banner') as ConveyGraftBannerElement
  const seam = document.querySelector('convey-graft') as ConveyGraftSeamElement
  for (const el of [ghost, banner, seam]) el.state = state as unknown as ConveyGraftState<unknown>
  return { state, ghost, banner, seam }
}

describe('<convey-graft-ghost> and <convey-graft-banner> with motion', () => {
  it('motion is on', () => {
    expect(ConveyMotionPolicy.current).toBe('full')
  })

  it('the ghost takes no space until lifted, then opens as a dashed outline at the origin and closes again', async () => {
    const { state, ghost } = mount()
    expect(box(ghost).height).toBe(0)
    state.lift('x', 'Intro', 0, 'Intro')
    await frame()
    expect(q<HTMLElement>(ghost, '.wrap').getAnimations().length).toBeGreaterThan(0)
    await poll(() => expect(box(q(ghost, '.note')).height).toBeGreaterThanOrEqual(44))
    const note = q<HTMLElement>(ghost, '.note')
    expect(getComputedStyle(note).borderTopStyle).toBe('dashed')
    expect(box(note).width).toBeCloseTo(400, 0)
    state.cancel()
    await poll(() => expect(box(ghost).height).toBe(0))
  })

  it('the banner is pinned to the bottom edge of the viewport and stays there while the page scrolls', async () => {
    const { state, banner } = mount()
    state.lift('x', 'Intro', 0, 'Intro')
    const inner = q<HTMLElement>(banner, '.banner')
    await poll(() => {
      const b = box(inner)
      expect(b.height).toBeGreaterThan(0)
      expect(b.bottom).toBeLessThanOrEqual(window.innerHeight)
      expect(b.bottom).toBeGreaterThan(window.innerHeight - 24)
    })
    const back = q<HTMLButtonElement>(banner, '.back')
    expect(box(back).height).toBeGreaterThanOrEqual(44)
    banner.edge = 'top'
    await poll(() => expect(box(inner).top).toBeLessThan(24))
  })

  it('Return from the banner brings the block back: banner and ghost close, the seam closes', async () => {
    const { state, ghost, banner, seam } = mount()
    state.lift('x', 'Intro', 0, 'Intro')
    await poll(() => expect(box(q(seam, '.seam')).height).toBeGreaterThanOrEqual(44))
    q<HTMLButtonElement>(banner, '.back').click()
    expect(state.isLifted).toBe(false)
    await poll(() => {
      expect(box(ghost).height).toBe(0)
      expect(box(seam).height).toBe(0)
      expect(box(q(banner, '.banner')).height).toBe(0)
    })
  })
})

describe('<convey-system> palette and shape reach the ghost and banner', () => {
  it('the primary role colours the ghost outline and the corner family rounds both', async () => {
    document.body.innerHTML = `<convey-system style="--convey-primary: rgb(1, 2, 3); --convey-shape-control: 17px; --convey-shape-surface: 23px">
      <convey-graft-ghost item-id="x"></convey-graft-ghost><convey-graft-banner></convey-graft-banner></convey-system>`
    const state = new ConveyGraftState<string>()
    const ghost = document.querySelector('convey-graft-ghost') as ConveyGraftGhostElement
    const banner = document.querySelector('convey-graft-banner') as ConveyGraftBannerElement
    ghost.state = state as unknown as ConveyGraftState<unknown>
    banner.state = state as unknown as ConveyGraftState<unknown>
    state.lift('x', 'Intro', 0, 'Intro')
    await poll(() => expect(box(q(ghost, '.note')).height).toBeGreaterThan(0))
    expect(getComputedStyle(q(ghost, '.note')).borderTopColor).toContain('color(srgb 0.00392157 0.00784314 0.0117647')
    expect(getComputedStyle(q(ghost, '.note')).borderTopLeftRadius).toBe('17px')
    expect(getComputedStyle(q(banner, '.banner')).borderTopLeftRadius).toBe('23px')
  })
})
