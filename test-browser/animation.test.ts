import { afterEach, describe, expect, it } from 'vitest'
import { safeAnimate, animateChange } from '../src/tokens/motion.js'
import { applyConveyLife, triggerConveyLifeBurst } from '../src/life.js'
import { conveySwipe } from '../src/interaction.js'
import { conveyScaleIn, conveySlideIn } from '../src/transform.js'
import '../src/yield.js'
import '../src/components/switch.js'
import '../src/migration.js'

// Real Web Animations: the behaviours jsdom cannot show. Each test names the old failure.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function mount<T extends HTMLElement>(html: string): T {
  document.body.innerHTML = html
  return document.body.firstElementChild as T
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('fill: forwards no longer outranks later inline writes', () => {
  it('commits the end state and leaves no held animation behind', async () => {
    const el = mount<HTMLElement>('<div style="width:50px;height:50px;opacity:1">x</div>')
    const anim = safeAnimate(el, [{ opacity: '1' }, { opacity: '0.25' }], { duration: 40, fill: 'forwards' })!
    await anim.finished.catch(() => {})
    await frame()
    expect(el.getAnimations()).toHaveLength(0)
    expect(el.style.opacity).toBe('0.25')

    // The old held fill kept computed opacity at 0.25 whatever inline style said.
    el.style.opacity = '0.9'
    expect(getComputedStyle(el).opacity).toBe('0.9')
  })

  it('a newer held animation over the same property replaces the older, freezing what it drew', async () => {
    const el = mount<HTMLElement>('<div style="opacity:1">x</div>')
    const first = safeAnimate(el, [{ opacity: '1' }, { opacity: '0' }], { duration: 400, fill: 'forwards' })!
    first.pause()
    first.currentTime = 200
    safeAnimate(el, [{ opacity: '0.5' }, { opacity: '0.75' }], { duration: 30, fill: 'forwards' })!
    expect(first.playState).toBe('idle')
    await sleep(120)
    expect(el.getAnimations()).toHaveLength(0)
    expect(el.style.opacity).toBe('0.75')
  })
})

describe('animateChange plays from where the element is drawn, with no fill', () => {
  it('interrupting retargets from the on-screen value instead of jumping', async () => {
    const el = mount<HTMLElement>('<div style="position:absolute;left:0px;width:20px;height:20px">x</div>')
    const first = animateChange(el, ['left'], () => (el.style.left = '200px'), { duration: 1000, easing: 'linear' })!
    first.pause()
    first.currentTime = 500
    const midway = getComputedStyle(el).left
    expect(Number.parseFloat(midway)).toBeCloseTo(100, 0)

    const second = animateChange(el, ['left'], () => (el.style.left = '0px'), { duration: 1000, easing: 'linear' })!
    expect(first.playState).toBe('idle')
    const keyframes = second.effect!.getKeyframes()
    expect(Number.parseFloat(String(keyframes[0]!.left))).toBeCloseTo(100, 0)
    expect(el.style.left).toBe('0px')
  })
})

describe('conveySwipe', () => {
  function drag(el: HTMLElement, from: number, to: number): void {
    const init = { pointerId: 1, bubbles: true, clientY: 0 }
    el.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: from }))
    el.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: to }))
  }
  const release = (el: HTMLElement, at: number) =>
    el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true, clientX: at, clientY: 0 }))

  it('a second drag after the spring-back still follows the pointer', async () => {
    const el = mount<HTMLElement>('<div style="width:100px;height:40px">row</div>')
    const swipes: string[] = []
    const handle = conveySwipe(el, { resistance: 1, maxDragPx: 100, onSwipe: (d) => swipes.push(d) })

    drag(el, 0, 80)
    release(el, 80)
    expect(swipes).toEqual(['right'])
    await sleep(600)
    expect(el.getAnimations()).toHaveLength(0)

    // Old behaviour: the spring-back fill outranked inline transform, so this drag never showed.
    drag(el, 0, 60)
    expect(getComputedStyle(el).transform).toBe('matrix(1, 0, 0, 1, 60, 0)')
    handle.stop()
  })

  it('a drag that starts mid spring-back takes over from where the element is drawn', async () => {
    const el = mount<HTMLElement>('<div style="width:100px;height:40px">row</div>')
    const handle = conveySwipe(el, { resistance: 1, maxDragPx: 100, onSwipe: () => {} })
    drag(el, 0, 90)
    release(el, 90)
    const springBack = el.getAnimations()[0]!
    springBack.pause()
    springBack.currentTime = (springBack.effect!.getTiming().duration as number) / 2

    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, bubbles: true, clientX: 0, clientY: 0 }))
    expect(springBack.playState).toBe('idle')
    el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, bubbles: true, clientX: 30, clientY: 0 }))
    expect(getComputedStyle(el).transform).toBe('matrix(1, 0, 0, 1, 30, 0)')
    handle.stop()
  })
})

describe('conveyLife', () => {
  it('a burst does not freeze the idle loop', async () => {
    const el = mount<HTMLElement>('<div style="width:30px;height:30px">o</div>')
    const life = applyConveyLife(el, { kind: 'breathe', period: 400 })
    const loop = el.getAnimations()[0]!
    triggerConveyLifeBurst(el)
    const burst = el.getAnimations().find((a) => a !== loop)!
    await burst.finished
    await frame()
    // The burst ended and cleaned up; the loop is still the one running and still advancing.
    expect(el.getAnimations()).toEqual([loop])
    const before = loop.currentTime as number
    await frame()
    await frame()
    expect(loop.currentTime as number).not.toBe(before)
    expect(loop.playState).toBe('running')
    life.stop()
    expect(el.getAnimations()).toHaveLength(0)
  })
})

describe('convey-yield', () => {
  it('determinate to idle lets the fill width and wrapper transform be written afterwards', async () => {
    const el = mount<HTMLElement>(
      '<convey-yield state="determinate" progress="0.6"><button style="width:120px;height:40px">Save</button></convey-yield>',
    )
    await frame()
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.width).toBe('60%')
    el.setAttribute('state', 'idle')
    await sleep(350)
    expect(fill.style.width).toBe('0px')
    expect(getComputedStyle(fill).width).toBe('0px')
    const wrapper = el.shadowRoot!.querySelector('.wrapper') as HTMLElement
    expect(getComputedStyle(wrapper).transform).toBe('none')
  })

  it('indeterminate loops while motion is full and stops when state returns to idle', async () => {
    const el = mount<HTMLElement>('<convey-yield state="indeterminate" period="300"><button>Save</button></convey-yield>')
    await frame()
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    const loop = fill.getAnimations()
    expect(loop).toHaveLength(1)
    expect(loop[0]!.effect!.getComputedTiming().iterations).toBe(Infinity)
    el.setAttribute('state', 'idle')
    await sleep(300)
    expect(fill.getAnimations()).toHaveLength(0)
  })
})

describe('convey-switch', () => {
  it('toggling back off moves the thumb back and leaves no held animation', async () => {
    const el = mount<HTMLElement>('<convey-switch></convey-switch>')
    await frame()
    const thumb = el.shadowRoot!.querySelector('.thumb') as HTMLElement
    const at = () => thumb.getBoundingClientRect().left
    const off = at()
    el.setAttribute('checked', '')
    await sleep(500)
    const on = at()
    expect(on).toBeGreaterThan(off + 10)
    expect(thumb.getAnimations()).toHaveLength(0)
    el.removeAttribute('checked')
    await sleep(500)
    expect(at()).toBeCloseTo(off, 0)
    expect(thumb.getAnimations()).toHaveLength(0)
  })
})

describe('convey-migration', () => {
  it('re-emptying returns the control to the centre and the full size', async () => {
    const el = mount<HTMLElement>(
      '<div style="position:relative;width:400px;height:300px"><convey-migration empty><div slot="content">list</div><button slot="creation-control">+</button></convey-migration></div>',
    )
    const mig = el.firstElementChild as HTMLElement
    await frame()
    const box = mig.shadowRoot!.querySelector('.control-box') as HTMLElement
    mig.removeAttribute('empty')
    await sleep(700)
    mig.setAttribute('empty', '')
    await sleep(700)
    const host = mig.getBoundingClientRect()
    const rect = box.getBoundingClientRect()
    expect(rect.width).toBeCloseTo(96, 0)
    expect(rect.left + rect.width / 2).toBeCloseTo(host.left + host.width / 2, 0)
    expect(rect.top + rect.height / 2).toBeCloseTo(host.top + host.height / 2, 0)
    expect(box.getAnimations()).toHaveLength(0)
  })
})

describe('entrances play from the pose to the element\'s own style', () => {
  // A lone keyframe is the animation's END in Web Animations, so these used to start at rest
  // and slide out to the pose.
  it('conveyScaleIn starts at the pose and ends at rest', () => {
    const el = mount<HTMLElement>('<div style="width:100px;height:40px">x</div>')
    conveyScaleIn(el, { initialScale: 0.5, initialAlpha: 0.2 })
    const anim = el.getAnimations()[0]!
    anim.pause()
    anim.currentTime = 0
    expect(getComputedStyle(el).opacity).toBe('0.2')
    expect(el.getBoundingClientRect().width).toBeCloseTo(50, 0)
    anim.finish()
    expect(getComputedStyle(el).opacity).toBe('1')
    expect(el.getBoundingClientRect().width).toBeCloseTo(100, 0)
  })

  it('conveySlideIn starts offset and ends in place', () => {
    const el = mount<HTMLElement>('<div style="width:100px;height:40px">x</div>')
    const rest = el.getBoundingClientRect().top
    conveySlideIn(el, { offsetPx: 30 })
    const anim = el.getAnimations()[0]!
    anim.pause()
    anim.currentTime = 0
    expect(el.getBoundingClientRect().top).toBeCloseTo(rest + 30, 0)
    anim.finish()
    expect(el.getBoundingClientRect().top).toBeCloseTo(rest, 0)
  })
})
