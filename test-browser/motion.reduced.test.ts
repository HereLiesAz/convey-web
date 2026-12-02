import { afterEach, describe, expect, it } from 'vitest'
import { ConveyMotionPolicy, safeAnimate } from '../src/tokens/motion.js'
import { applyConveyLife, triggerConveyLifeBurst } from '../src/life.js'
import { applyConveyAffordance } from '../src/affordance.js'
import { ConveyScrollParallaxController } from '../src/scroll-parallax.js'
import '../src/yield.js'
import '../src/migration.js'
import '../src/components/switch.js'

// This file runs in the browser project whose context has `prefers-reduced-motion: reduce`
// switched on, i.e. what a person who asked their system for less motion gets. Before the
// policy existed every one of these animated regardless.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function mount<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html
  return document.body.firstElementChild as T
}

afterEach(() => {
  document.body.innerHTML = ''
})

it('the engine reports the preference and the policy follows it', () => {
  expect(matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(true)
  expect(ConveyMotionPolicy.current).toBe('rest')
})

describe('under rest nothing loops and everything still lands', () => {
  it('idle life does not run', () => {
    const el = mount<HTMLElement>('<div style="width:20px;height:20px">o</div>')
    const life = applyConveyLife(el, { kind: 'breathe' })
    triggerConveyLifeBurst(el)
    expect(el.getAnimations()).toHaveLength(0)
    life.stop()
  })

  it('the drag hint does not run and does not claim to have taught anything', () => {
    const el = mount<HTMLElement>('<div style="width:20px;height:20px">o</div>')
    const handle = applyConveyAffordance(el, { kind: 'drag-hint' })
    expect(el.getAnimations()).toHaveLength(0)
    expect(handle.played).toBe(false)
    handle.stop()
  })

  it('a held fill writes its end state straight to inline style', () => {
    const el = mount<HTMLElement>('<div style="opacity:1">x</div>')
    expect(safeAnimate(el, [{ opacity: '1' }, { opacity: '0.25' }], { duration: 300, fill: 'forwards' })).toBeUndefined()
    expect(getComputedStyle(el).opacity).toBe('0.25')
    expect(el.getAnimations()).toHaveLength(0)
  })

  it('scroll-linked entrances are settled, not parked at opacity 0', async () => {
    const box = mount<HTMLElement>('<div style="height:100px;overflow:auto"><div style="height:600px"></div><p id="late">late</p></div>')
    const late = document.getElementById('late') as HTMLElement
    const controller = new ConveyScrollParallaxController(box)
    controller.register({ element: late, direction: 'vertical', distancePx: 48 })
    await frame()
    await frame()
    expect(getComputedStyle(late).opacity).toBe('1')
    expect(getComputedStyle(late).transform).toBe('none')
    controller.destroy()
  })

  it('convey-yield indeterminate rests on the working tint instead of looping', async () => {
    const el = mount<HTMLElement>('<convey-yield state="indeterminate"><button>Save</button></convey-yield>')
    await frame()
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.getAnimations()).toHaveLength(0)
    expect(fill.style.width).toBe('100%')
    expect(fill.style.opacity).toBe('0.5')
    expect(el.getAttribute('aria-busy')).toBe('true')
  })

  it('convey-migration relocates at once', async () => {
    const wrap = mount<HTMLElement>(
      '<div style="position:relative;width:400px;height:300px"><convey-migration empty><div slot="content">list</div><button slot="creation-control">+</button></convey-migration></div>',
    )
    const mig = wrap.firstElementChild as HTMLElement
    await frame()
    mig.removeAttribute('empty')
    const box = mig.shadowRoot!.querySelector('.control-box') as HTMLElement
    expect(box.getAnimations()).toHaveLength(0)
    const host = mig.getBoundingClientRect()
    const rect = box.getBoundingClientRect()
    expect(rect.width).toBeCloseTo(56, 0)
    expect(host.right - rect.right).toBeCloseTo(16, 0)
  })

  it('convey-switch moves the thumb without animating', async () => {
    const sw = mount<HTMLElement>('<convey-switch></convey-switch>')
    await frame()
    const thumb = sw.shadowRoot!.querySelector('.thumb') as HTMLElement
    const off = thumb.getBoundingClientRect().left
    sw.setAttribute('checked', '')
    expect(thumb.getAnimations()).toHaveLength(0)
    await sleep(0)
    expect(thumb.getBoundingClientRect().left).toBeGreaterThan(off + 10)
  })
})
