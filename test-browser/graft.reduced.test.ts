import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/graft.js'
import { ConveyGraftState } from '../src/graft.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyGraftBannerElement, ConveyGraftGhostElement } from '../src/graft.js'

// With `prefers-reduced-motion: reduce` (policy `rest`) the ghost and banner never animate; the
// change still lands at once on the state the animation would have ended on.

const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T
const box = (el: Element) => el.getBoundingClientRect()
const animating = (host: Element) => host.shadowRoot!.getAnimations().length

afterEach(() => {
  document.body.innerHTML = ''
})

describe('graft ghost and banner under reduced motion', () => {
  it('the policy is rest', () => {
    expect(ConveyMotionPolicy.current).toBe('rest')
  })

  it('the ghost and banner appear and disappear at once, with nothing running', () => {
    document.body.innerHTML = '<convey-graft-ghost item-id="x"></convey-graft-ghost><convey-graft-banner></convey-graft-banner>'
    const ghost = document.querySelector('convey-graft-ghost') as ConveyGraftGhostElement
    const banner = document.querySelector('convey-graft-banner') as ConveyGraftBannerElement
    const state = new ConveyGraftState<string>()
    ghost.state = state as unknown as ConveyGraftState<unknown>
    banner.state = state as unknown as ConveyGraftState<unknown>
    expect(box(ghost).height).toBe(0)
    state.lift('x', 'Intro', 0, 'Intro')
    expect(box(q(ghost, '.note')).height).toBeGreaterThanOrEqual(44)
    expect(box(q(banner, '.banner')).height).toBeGreaterThan(0)
    expect(animating(ghost)).toBe(0)
    expect(animating(banner)).toBe(0)
    q<HTMLButtonElement>(banner, '.back').click()
    expect(box(ghost).height).toBe(0)
    expect(box(q(banner, '.banner')).height).toBe(0)
    expect(animating(ghost)).toBe(0)
  })
})
