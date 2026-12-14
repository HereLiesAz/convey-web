import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/slider.js'
import { conveySliderValueAt, type ConveySliderElement } from '../src/components/slider.js'
import { ConveyWiggleRegistry } from '../src/wiggle.js'

// The slider against a real engine: where the handle sits, what a press, a tap and a drag do,
// what the browser is told about scrolling, the lock bands, the elastic give and the wiggle.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

interface Mounted {
  el: ConveySliderElement
  area: HTMLElement
  slot: HTMLElement
  face: HTMLElement
  title: HTMLElement
  changes: number[]
  attempts: Array<readonly [number, number]>
}

function mount(attrs = '', wrapStyle = 'width:340px;padding:40px'): Mounted {
  document.body.innerHTML = `<convey-system><div style="${wrapStyle}"><convey-slider label="Opacity" tell="false" wiggle="false" auto ${attrs}></convey-slider></div></convey-system>`
  const el = document.querySelector('convey-slider') as ConveySliderElement
  const root = el.shadowRoot!
  const changes: number[] = []
  const attempts: Array<readonly [number, number]> = []
  el.addEventListener('convey-change', (e) => changes.push((e as CustomEvent).detail.value))
  el.addEventListener('convey-locked-attempt', (e) => attempts.push((e as CustomEvent).detail.range))
  return {
    el,
    area: root.querySelector('.area') as HTMLElement,
    slot: root.querySelector('.slot') as HTMLElement,
    face: root.querySelector('.face') as HTMLElement,
    title: root.querySelector('.title') as HTMLElement,
    changes,
    attempts,
  }
}

const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

/** A pointer event as a finger sends it. Returns whether it was cancelled (`preventDefault`ed). */
function pointer(target: Element, type: string, x: number, y: number, pointerType = 'touch'): boolean {
  const e = new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType, isPrimary: true, bubbles: true, cancelable: true, composed: true })
  target.dispatchEvent(e)
  return e.defaultPrevented
}

/** The area's own x for `along` px from the minimum end of a horizontal slider, in viewport px. */
const viewX = (m: Mounted, along: number) => m.area.getBoundingClientRect().left + along
const viewY = (m: Mounted) => centre(m.area.getBoundingClientRect()).y

describe('layout', () => {
  it('fills the line, sizes the handle from its diameter and puts its centre where the value says', () => {
    const m = mount('value="50" diameter="56"')
    expect(m.area.getBoundingClientRect().width).toBeCloseTo(340, 0)
    expect(m.face.getBoundingClientRect().height).toBeCloseTo(56, 0)
    expect(m.face.getBoundingClientRect().width).toBeCloseTo(56, 0)
    expect(m.area.getBoundingClientRect().height).toBeCloseTo(56, 0)
    // d/2 + fraction * (length - d) = 28 + 0.5 * 284
    expect(centre(m.face.getBoundingClientRect()).x - m.area.getBoundingClientRect().left).toBeCloseTo(170, 0)
    m.el.value = 0
    expect(centre(m.face.getBoundingClientRect()).x - m.area.getBoundingClientRect().left).toBeCloseTo(28, 0)
    m.el.value = 100
    expect(centre(m.face.getBoundingClientRect()).x - m.area.getBoundingClientRect().left).toBeCloseTo(312, 0)
  })

  it('a fixed length is the area, a handle shape follows the family and the title slides across at half-way', async () => {
    const m = mount('value="20" length="200" shape="rounded" diameter="40"')
    expect(m.area.getBoundingClientRect().width).toBeCloseTo(200, 0)
    expect(getComputedStyle(m.face).borderTopLeftRadius).toBe('10px')
    const at = () => m.title.getBoundingClientRect()
    const area = m.area.getBoundingClientRect()
    // Handle in the lower half: the title is at the maximum end.
    expect(area.right - at().right).toBeLessThan(1)
    m.el.value = 70
    await sleep(900)
    expect(at().left - area.left).toBeLessThan(1)
    m.el.value = 10
    await sleep(900)
    expect(area.right - at().right).toBeLessThan(1)
  })

  it('a circle handle follows the control corner family', () => {
    document.body.innerHTML = `<convey-system shape="rectangle"><convey-slider label="A" tell="false" wiggle="false" value="10"></convey-slider></convey-system>`
    const face = document.querySelector('convey-slider')!.shadowRoot!.querySelector('.face') as HTMLElement
    const radius = getComputedStyle(face).borderTopLeftRadius
    expect(radius).not.toBe('999px')
    expect(parseFloat(radius)).toBeLessThan(40)
  })

  it('a vertical slider has its minimum at the bottom and grows upward', () => {
    const m = mount('value="0" orientation="vertical" length="200"', 'padding:40px;height:300px')
    const area = m.area.getBoundingClientRect()
    expect(area.height).toBeCloseTo(200, 0)
    const y = () => centre(m.face.getBoundingClientRect()).y
    expect(area.bottom - y()).toBeCloseTo(28, 0)
    m.el.value = 100
    expect(y() - area.top).toBeCloseTo(28, 0)
  })

  it('a title written across a vertical slider widens the area; one written along does not', () => {
    const across = mount('value="0" orientation="vertical" length="200" label="A rather long name" diameter="40"')
    expect(across.area.getBoundingClientRect().width).toBeGreaterThan(40)
    const along = mount('value="0" orientation="vertical" title-orientation="vertical" length="200" label="A rather long name" diameter="40"')
    expect(along.area.getBoundingClientRect().width).toBeCloseTo(40, 0)
    expect(getComputedStyle(along.title).rotate).toBe('-90deg')
  })

  it('draws each locked stretch as a hatched band between its values', () => {
    const m = mount('value="10" locked-ranges="[[80,100]]" diameter="56"')
    const band = m.el.shadowRoot!.querySelector('.lock') as HTMLElement
    const r = band.getBoundingClientRect()
    const area = m.area.getBoundingClientRect()
    expect(r.left - area.left).toBeCloseTo(28 + 0.8 * 284, 0)
    expect(r.right - area.left).toBeCloseTo(28 + 284, 0)
    expect(r.height).toBeCloseTo(10, 0)
    expect(getComputedStyle(band).backgroundImage).toContain('repeating-linear-gradient')
  })

  it('mirrors in a right-to-left page', () => {
    const m = mount('value="0"', 'width:340px;padding:40px;direction:rtl')
    expect(m.area.getBoundingClientRect().right - centre(m.face.getBoundingClientRect()).x).toBeCloseTo(28, 0)
  })
})

describe('touch-action: a scroll that starts on the slider scrolls what scrolls it', () => {
  it('lets the browser pan across the slider, and keeps the handle itself for the slider', () => {
    const h = mount('value="50"')
    expect(getComputedStyle(h.area).touchAction).toBe('pan-y')
    expect(getComputedStyle(h.slot).touchAction).toBe('none')
    const v = mount('value="50" orientation="vertical"', 'padding:40px;height:300px')
    expect(getComputedStyle(v.area).touchAction).toBe('pan-x')
  })
})

describe('a press on the handle', () => {
  it('moves nothing on touch-down and then follows from where it was held', () => {
    const m = mount('value="50" diameter="56"')
    const y = viewY(m)
    const heldAt = viewX(m, 170 + 15) // 15px right of the handle's centre
    pointer(m.area, 'pointerdown', heldAt, y)
    expect(m.el.value).toBe(50)
    expect(m.changes).toEqual([])
    expect(m.el.dragging).toBe(true)
    pointer(m.area, 'pointermove', viewX(m, 200 + 15), y)
    // The handle's centre is 30px further along, not under the finger.
    expect(centre(m.face.getBoundingClientRect()).x - m.area.getBoundingClientRect().left).toBeCloseTo(200, 0)
    expect(m.el.value).toBeCloseTo(conveySliderValueAt(200, 340, 28, [0, 100]), 3)
    pointer(m.area, 'pointerup', viewX(m, 215), y)
    expect(m.el.dragging).toBe(false)
  })

  it('grows while held and settles back', async () => {
    const m = mount('value="50"')
    pointer(m.area, 'pointerdown', viewX(m, 170), viewY(m))
    await sleep(700)
    expect(parseFloat(getComputedStyle(m.face).scale)).toBeCloseTo(1.25, 2)
    pointer(m.area, 'pointerup', viewX(m, 170), viewY(m))
    await sleep(700)
    expect(['none', '1']).toContain(getComputedStyle(m.face).scale)
  })

  it('counts a use in the practice registry and reports the end of the gesture', () => {
    const m = mount('value="50"')
    const ends: number[] = []
    m.el.addEventListener('convey-change-end', (e) => ends.push((e as CustomEvent).detail.value))
    expect(m.el.practiceRegistry.operationCount('ConveySlider')).toBe(0)
    pointer(m.area, 'pointerdown', viewX(m, 170), viewY(m))
    pointer(m.area, 'pointermove', viewX(m, 250), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, 250), viewY(m))
    expect(m.el.practiceRegistry.operationCount('ConveySlider')).toBe(1)
    expect(ends).toHaveLength(1)
  })
})

describe('a press elsewhere', () => {
  it('moves nothing on touch-down', () => {
    const m = mount('value="50"')
    pointer(m.area, 'pointerdown', viewX(m, 300), viewY(m))
    expect(m.el.value).toBe(50)
    expect(m.changes).toEqual([])
    expect(m.el.dragging).toBe(false)
  })

  it('a tap (released within the slop) moves the handle to the touch, on release', () => {
    const m = mount('value="50" step="1"')
    const y = viewY(m)
    pointer(m.area, 'pointerdown', viewX(m, 300), y)
    pointer(m.area, 'pointermove', viewX(m, 303), y + 2)
    expect(m.el.value).toBe(50)
    pointer(m.area, 'pointerup', viewX(m, 303), y + 2)
    expect(m.el.value).toBe(Math.round(conveySliderValueAt(300, 340, 28, [0, 100])))
    expect(m.changes).toHaveLength(1)
  })

  it('jump-to-touch="false" leaves a tap off the handle alone', () => {
    const m = mount('value="50" jump-to-touch="false"')
    pointer(m.area, 'pointerdown', viewX(m, 300), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, 300), viewY(m))
    expect(m.el.value).toBe(50)
    expect(m.changes).toEqual([])
    // The handle itself is still movable.
    pointer(m.area, 'pointerdown', viewX(m, 170), viewY(m))
    pointer(m.area, 'pointermove', viewX(m, 230), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, 230), viewY(m))
    expect(m.el.value).toBeGreaterThan(50)
  })

  it('a drag along the slider past the slop takes over: the handle goes to the finger and follows', () => {
    const m = mount('value="50"')
    const y = viewY(m)
    pointer(m.area, 'pointerdown', viewX(m, 300), y)
    pointer(m.area, 'pointermove', viewX(m, 296), y)
    expect(m.el.value).toBe(50) // still inside the slop
    pointer(m.area, 'pointermove', viewX(m, 280), y)
    expect(m.el.dragging).toBe(true)
    expect(m.el.value).toBeCloseTo(conveySliderValueAt(280, 340, 28, [0, 100]), 3)
    pointer(m.area, 'pointermove', viewX(m, 120), y)
    expect(m.el.value).toBeCloseTo(conveySliderValueAt(120, 340, 28, [0, 100]), 3)
    pointer(m.area, 'pointerup', viewX(m, 120), y)
    expect(m.el.dragging).toBe(false)
  })

  it('a drag across the slider is left alone: nothing moves, nothing is prevented, and it is not a tap', () => {
    const m = mount('value="50"')
    const y = viewY(m)
    pointer(m.area, 'pointerdown', viewX(m, 300), y)
    const prevented = [
      pointer(m.area, 'pointermove', viewX(m, 301), y - 20),
      pointer(m.area, 'pointermove', viewX(m, 302), y - 60),
      pointer(m.area, 'pointermove', viewX(m, 302), y - 120),
    ]
    expect(prevented).toEqual([false, false, false])
    pointer(m.area, 'pointerup', viewX(m, 302), y - 120)
    expect(m.el.value).toBe(50)
    expect(m.changes).toEqual([])
    expect(m.el.dragging).toBe(false)
  })

  it('a gesture the browser cancels (it began to scroll) leaves the value alone', () => {
    const m = mount('value="50"')
    pointer(m.area, 'pointerdown', viewX(m, 300), viewY(m))
    pointer(m.area, 'pointercancel', viewX(m, 300), viewY(m))
    expect(m.el.value).toBe(50)
    expect(m.changes).toEqual([])
  })

  it('a vertical slider claims a drag along its own axis and leaves a sideways one alone', () => {
    const m = mount('value="0" orientation="vertical" length="200"', 'padding:40px;height:300px')
    const r = m.area.getBoundingClientRect()
    const x = r.left + r.width / 2
    pointer(m.area, 'pointerdown', x, r.top + 20)
    pointer(m.area, 'pointermove', x + 60, r.top + 21)
    expect(m.el.dragging).toBe(false)
    pointer(m.area, 'pointermove', x + 60, r.top + 60)
    expect(m.el.dragging).toBe(true)
    expect(m.el.value).toBeGreaterThan(50)
    pointer(m.area, 'pointerup', x, r.top + 60)
  })

  it('works with a mouse: a click off the handle jumps, a primary-button drag follows', () => {
    const m = mount('value="50"')
    pointer(m.area, 'pointerdown', viewX(m, 300), viewY(m), 'mouse')
    pointer(m.area, 'pointerup', viewX(m, 300), viewY(m), 'mouse')
    expect(m.el.value).toBeGreaterThan(50)
  })
})

describe('the title stays off the locked bands', () => {
  const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

  it.each([
    ['a lock at the maximum end (the title would sit there)', 'value="40" locked-ranges="[[80,100]]"'],
    ['a lock at the minimum end, handle past half-way', 'value="70" locked-ranges="[[0,20]]"'],
  ])('%s', (_name, attrs) => {
    const m = mount(`${attrs} diameter="56"`)
    const title = m.title.getBoundingClientRect()
    for (const band of m.el.shadowRoot!.querySelectorAll('.lock')) {
      expect(overlaps(title, band.getBoundingClientRect())).toBe(false)
    }
  })
})

describe('the title in the widest gap when neither end is clear', () => {
  it('the Quality demo (locked 30-45 and 70-100, handle at 10) keeps the title off every band', () => {
    const m = mount('value="10" step="1" state="blocked" locked-ranges="[[30,45],[70,100]]"')
    const title = m.title.getBoundingClientRect()
    const bands = Array.from(m.el.shadowRoot!.querySelectorAll('.lock'))
    expect(bands.length).toBe(2)
    for (const band of bands) {
      const b = band.getBoundingClientRect()
      expect(title.left < b.right && title.right > b.left && title.top < b.bottom && title.bottom > b.top).toBe(false)
    }
  })
})

describe('locked ranges', () => {
  it('stop a drag at the edge, give elastically, report once per reach and settle back on release', async () => {
    const m = mount('value="70" step="1" locked-ranges="[[80,100]]"')
    const y = viewY(m)
    pointer(m.area, 'pointerdown', viewX(m, centreOf(70)), y)
    pointer(m.area, 'pointermove', viewX(m, centreOf(78)), y)
    expect(m.attempts).toEqual([])
    pointer(m.area, 'pointermove', viewX(m, centreOf(88)), y)
    pointer(m.area, 'pointermove', viewX(m, centreOf(92)), y)
    pointer(m.area, 'pointermove', viewX(m, centreOf(97)), y)
    expect(m.el.value).toBe(80)
    expect(m.attempts).toEqual([[80, 100]]) // once per reach, not once per move
    const strain = parseFloat(m.slot.style.translate)
    expect(strain).toBeGreaterThan(0)
    expect(strain).toBeLessThanOrEqual(8)
    // Backing out and reaching in again is a second reach.
    pointer(m.area, 'pointermove', viewX(m, centreOf(60)), y)
    expect(m.slot.style.translate).toBe('')
    pointer(m.area, 'pointermove', viewX(m, centreOf(90)), y)
    expect(m.attempts).toHaveLength(2)
    pointer(m.area, 'pointerup', viewX(m, centreOf(90)), y)
    await sleep(500)
    expect(m.slot.style.translate).toBe('')
  })

  it('a tap that jumps past a lock stops at its edge and reports it', () => {
    const m = mount('value="10" step="1" locked-ranges="[[40,50]]"')
    pointer(m.area, 'pointerdown', viewX(m, centreOf(70)), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, centreOf(70)), viewY(m))
    expect(m.el.value).toBe(40)
    expect(m.attempts).toEqual([[40, 50]])
  })

  it('a slider blocked as a whole refuses a press without moving, and shakes its handle', async () => {
    const m = mount(`value="30" state="blocked" labels='{"blocked":"Locked"}'`)
    const refusals: unknown[] = []
    m.el.addEventListener('convey-refuse', (e) => refusals.push((e as CustomEvent).detail))
    pointer(m.area, 'pointerdown', viewX(m, 300), viewY(m))
    pointer(m.area, 'pointermove', viewX(m, 100), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, 100), viewY(m))
    expect(m.el.value).toBe(30)
    expect(m.attempts).toEqual([[0, 100]])
    expect(refusals).toEqual([{ reason: 'Locked' }])
    await sleep(60)
    expect(m.el.state).toBe('refused')
    expect(m.el.shadowRoot!.querySelector('.handle')!.getAnimations().length).toBeGreaterThan(0)
    expect(m.face.hasAttribute('data-refused')).toBe(true)
  })

  it('a yielding slider ignores a press', () => {
    const m = mount('value="30" state="yielding"')
    pointer(m.area, 'pointerdown', viewX(m, 170), viewY(m))
    pointer(m.area, 'pointermove', viewX(m, 250), viewY(m))
    pointer(m.area, 'pointerup', viewX(m, 250), viewY(m))
    expect(m.el.value).toBe(30)
    expect(m.attempts).toEqual([])
  })
})

/** The area-px centre of the handle for a value, with the default 56px handle on a 340px line. */
function centreOf(value: number): number {
  return 28 + (value / 100) * 284
}

describe('the keyboard', () => {
  it('shows a ring on the handle for keyboard focus only', async () => {
    const m = mount('value="50"')
    m.el.focus()
    await sleep(400)
    const ring = m.el.shadowRoot!.querySelector('.hring') as HTMLElement
    expect(m.el.matches(':focus-visible')).toBe(true)
    expect(parseFloat(getComputedStyle(ring).opacity)).toBe(1)
  })

  it('arrows move the value and the handle with it', () => {
    const m = mount('value="50" step="10"')
    m.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    expect(m.el.value).toBe(60)
    expect(centre(m.face.getBoundingClientRect()).x - m.area.getBoundingClientRect().left).toBeCloseTo(centreOf(60), 0)
  })
})

let firstDuration = 0

describe('the first-use Tell', () => {
  it('nudges the handle toward the open side, along the axis only', async () => {
    document.body.innerHTML = `<convey-system><div style="width:340px;padding:40px"><convey-slider label="A" wiggle="false" value="10"></convey-slider></div></convey-system>`
    const el = document.querySelector('convey-slider') as ConveySliderElement
    const slot = el.shadowRoot!.querySelector('.slot') as HTMLElement
    await sleep(700)
    const anim = slot.getAnimations()[0]!
    expect(anim).toBeDefined()
    firstDuration = Number(anim.effect!.getTiming().duration)
    const frames = anim.effect!.getKeyframes() as unknown as Array<{ translate: string }>
    expect(frames.map((f) => f.translate)).toEqual(['0px', '14px', '0px', '14px', '0px'])
    // A use silences it.
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await sleep(50)
    expect(slot.getAnimations()).toHaveLength(0)
  })

  it('goes the other way from the upper half, and shortens with practice', async () => {
    document.body.innerHTML = `<convey-system><div style="width:340px;padding:40px"><convey-slider label="A" wiggle="false" value="90"></convey-slider></div></convey-system>`
    const el = document.querySelector('convey-slider') as ConveySliderElement
    el.practiceRegistry.seed('ConveySlider', 1)
    el.refresh()
    const slot = el.shadowRoot!.querySelector('.slot') as HTMLElement
    await sleep(700)
    const anim = slot.getAnimations()[0]!
    const frames = anim.effect!.getKeyframes() as unknown as Array<{ translate: string }>
    expect(frames[1]!.translate).toBe('-14px')
    // One use already: the legs are shorter than the first time's.
    expect(Number(anim.effect!.getTiming().duration)).toBeLessThan(firstDuration)
  })
})

describe('the idle wiggle', () => {
  it('plays four legs of the tell spring about 6px along the axis, then gives its turn back', async () => {
    document.body.innerHTML = `<convey-system><div style="width:340px;padding:40px"><convey-slider label="A" tell="false" value="10"></convey-slider></div></convey-system>`
    const el = document.querySelector('convey-slider') as ConveySliderElement
    const registry = new ConveyWiggleRegistry()
    el.wiggleRegistry = registry
    el.random = () => 0
    const slot = el.shadowRoot!.querySelector('.slot') as HTMLElement
    // The 7 s wait is skipped on a fake clock; the animation itself is the engine's.
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    el.wiggleRegistry = new ConveyWiggleRegistry() // restart the wait on the fake clock
    el.wiggleRegistry = registry
    await vi.advanceTimersByTimeAsync(7_100)
    vi.useRealTimers()
    expect(el.wiggling).toBe(true)
    expect(registry.isWiggling).toBe(true)
    const frames = slot.getAnimations()[0]!.effect!.getKeyframes() as unknown as Array<{ translate: string }>
    expect(frames.map((f) => f.translate)).toEqual(['0px', '6px', '-6px', '3px', '0px'])
    for (let i = 0; i < 40 && el.wiggling; i++) await sleep(100)
    expect(el.wiggling).toBe(false)
    expect(registry.isWiggling).toBe(false)
    expect(slot.style.translate).toBe('')
  })
})
