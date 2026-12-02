import { afterEach, describe, expect, it, vi } from 'vitest'
import { conveyLongPress, conveyPress, conveyRipple, conveySwipe } from '../src/interaction.js'

// jsdom has no global PointerEvent constructor at all (production code only *listens* for
// pointer events -- it never constructs one -- so this is a test-infrastructure gap, not a
// source bug). A MouseEvent carries every field these listeners actually read (clientX/
// clientY); the one field it lacks, pointerId, is only read inside an
// `if (typeof el.setPointerCapture === 'function')` guard that itself never enters here,
// since jsdom doesn't implement pointer capture either.
function pointerEvent(type: string, init: Partial<MouseEventInit> = {}): MouseEvent {
  return new MouseEvent(type, { clientX: 0, clientY: 0, ...init })
}

afterEach(() => {
  vi.useRealTimers()
})

describe('conveyRipple', () => {
  it('creates and removes an overlay element on pointerdown/animation finish', () => {
    document.body.innerHTML = '<button>Click</button>'
    const el = document.querySelector('button')!
    document.body.appendChild(el) // ensure attached for getBoundingClientRect
    conveyRipple(el)
    el.dispatchEvent(pointerEvent('pointerdown'))
    // jsdom has no WAAPI, so safeAnimate's fallback path removes the ripple synchronously.
    expect(el.children.length).toBe(0)
  })

  it('sets position: relative on an unpositioned element', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    conveyRipple(el)
    expect(el.style.position).toBe('relative')
  })

  it('stop() restores the position the author had set (or none)', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    const handle = conveyRipple(el)
    expect(el.style.position).toBe('relative')
    handle.stop()
    expect(el.style.position).toBe('')
  })

  it('stop() detaches the listener', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    const handle = conveyRipple(el)
    handle.stop()
    el.dispatchEvent(pointerEvent('pointerdown'))
    expect(el.children.length).toBe(0)
  })
})

describe('conveyPress', () => {
  it('calls onClick on a genuine pointerdown -> pointerup -> click sequence', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicked = false
    conveyPress(el, { onClick: () => (clicked = true) })
    el.dispatchEvent(pointerEvent('pointerdown'))
    el.dispatchEvent(pointerEvent('pointerup'))
    expect(clicked).toBe(false) // a bare pointerup is not a click
    el.dispatchEvent(new MouseEvent('click'))
    expect(clicked).toBe(true)
  })

  it('calls onClick for keyboard activation, which never produces a pointer sequence', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicks = 0
    conveyPress(el, { onClick: () => clicks++ })
    el.dispatchEvent(new MouseEvent('click')) // what Enter/Space on a button dispatch
    expect(clicks).toBe(1)
  })

  it('does not call onClick when the pointer is cancelled', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicked = false
    conveyPress(el, { onClick: () => (clicked = true) })
    el.dispatchEvent(pointerEvent('pointerdown'))
    el.dispatchEvent(pointerEvent('pointercancel'))
    expect(clicked).toBe(false)
  })

  it('does not call onClick when the pointer leaves before release', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicked = false
    conveyPress(el, { onClick: () => (clicked = true) })
    el.dispatchEvent(pointerEvent('pointerdown'))
    el.dispatchEvent(pointerEvent('pointerleave'))
    expect(clicked).toBe(false)
  })

  it('a pointerup with no preceding pointerdown does not call onClick', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicked = false
    conveyPress(el, { onClick: () => (clicked = true) })
    el.dispatchEvent(pointerEvent('pointerup'))
    expect(clicked).toBe(false)
  })

  it('stop() detaches every listener', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    let clicked = false
    const handle = conveyPress(el, { onClick: () => (clicked = true) })
    handle.stop()
    el.dispatchEvent(pointerEvent('pointerdown'))
    el.dispatchEvent(pointerEvent('pointerup'))
    expect(clicked).toBe(false)
  })
})

describe('conveyLongPress', () => {
  it('does not fire before the hold duration elapses', () => {
    document.body.innerHTML = '<button></button>'
    const el = document.querySelector('button')!
    let fired = false
    conveyLongPress(el, { durationMs: 600, initiationDelay: 100, onLongPress: () => (fired = true) })
    el.dispatchEvent(pointerEvent('pointerdown'))
    el.dispatchEvent(pointerEvent('pointerup'))
    expect(fired).toBe(false)
  })

  it('fires at durationMs on its own timer even though jsdom has no WAAPI', () => {
    vi.useFakeTimers()
    const el = document.createElement('button')
    document.body.appendChild(el)
    let fired = 0
    conveyLongPress(el, { durationMs: 600, onLongPress: () => fired++ })
    el.dispatchEvent(pointerEvent('pointerdown'))
    vi.advanceTimersByTime(599)
    expect(fired).toBe(0)
    vi.advanceTimersByTime(1)
    expect(fired).toBe(1)
  })

  it('releasing before durationMs never fires', () => {
    vi.useFakeTimers()
    const el = document.createElement('button')
    document.body.appendChild(el)
    let fired = 0
    conveyLongPress(el, { durationMs: 600, onLongPress: () => fired++ })
    el.dispatchEvent(pointerEvent('pointerdown'))
    vi.advanceTimersByTime(300)
    el.dispatchEvent(pointerEvent('pointerup'))
    vi.advanceTimersByTime(1000)
    expect(fired).toBe(0)
  })

  it('stop() cancels an in-flight hold and restores the author position', () => {
    vi.useFakeTimers()
    const el = document.createElement('button')
    el.style.position = 'sticky'
    document.body.appendChild(el)
    let fired = 0
    const handle = conveyLongPress(el, { durationMs: 600, onLongPress: () => fired++ })
    el.dispatchEvent(pointerEvent('pointerdown'))
    handle.stop()
    vi.advanceTimersByTime(1000)
    expect(fired).toBe(0)
    expect(el.style.position).toBe('sticky')
  })

  it('sets position: relative on an unpositioned element', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    conveyLongPress(el, { onLongPress: () => {} })
    expect(el.style.position).toBe('relative')
  })
})

describe('conveySwipe', () => {
  it('the offset depends on distance travelled, not on how many pointer events delivered it', () => {
    const one = document.createElement('div')
    const many = document.createElement('div')
    document.body.append(one, many)
    conveySwipe(one, { onSwipe: () => {} })
    conveySwipe(many, { onSwipe: () => {} })

    one.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    one.dispatchEvent(pointerEvent('pointermove', { clientX: 100 }))

    many.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    for (let x = 5; x <= 100; x += 5) many.dispatchEvent(pointerEvent('pointermove', { clientX: x }))

    expect(many.style.transform).toBe(one.style.transform)
    // Saturating in distance: maxDragPx * tanh(resistance * distance / maxDragPx).
    const px = parseFloat(/translateX\((-?[\d.]+)px\)/.exec(one.style.transform)![1]!)
    expect(px).toBeCloseTo(120 * Math.tanh((0.4 * 100) / 120), 5)
  })

  it('fires onSwipe once the resisted offset passes the threshold', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const swipes: string[] = []
    conveySwipe(el, { onSwipe: (dir) => swipes.push(dir) })
    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 200 }))
    el.dispatchEvent(pointerEvent('pointerup', { clientX: 200 }))
    expect(swipes).toEqual(['right'])
  })

  it("a 'left' swipe never reports 'right', and a rightward drag does not move it", () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const swipes: string[] = []
    conveySwipe(el, { direction: 'left', onSwipe: (dir) => swipes.push(dir) })
    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 300 }))
    expect(el.style.transform).toBe('translateX(0px)')
    el.dispatchEvent(pointerEvent('pointerup', { clientX: 300 }))
    expect(swipes).toEqual([])

    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 300 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointerup', { clientX: 0 }))
    expect(swipes).toEqual(['left'])
  })

  it('vertical directions read clientY and report up/down', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const swipes: string[] = []
    conveySwipe(el, { direction: 'vertical', onSwipe: (dir) => swipes.push(dir) })
    el.dispatchEvent(pointerEvent('pointerdown', { clientY: 300 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientY: 0 }))
    expect(el.style.transform).toMatch(/^translateY\(-/)
    el.dispatchEvent(pointerEvent('pointerup', { clientY: 0 }))
    expect(swipes).toEqual(['up'])
  })

  it('pointercancel springs back without reporting a swipe', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const swipes: string[] = []
    conveySwipe(el, { onSwipe: (dir) => swipes.push(dir) })
    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 400 }))
    el.dispatchEvent(pointerEvent('pointercancel'))
    expect(swipes).toEqual([])
    expect(el.style.transform).toBe('')
  })

  it('sets touch-action for the drag axis and stop() restores the author value', () => {
    const el = document.createElement('div')
    el.style.touchAction = 'manipulation'
    document.body.appendChild(el)
    const handle = conveySwipe(el, { onSwipe: () => {} })
    expect(el.style.touchAction).toBe('pan-y')
    handle.stop()
    expect(el.style.touchAction).toBe('manipulation')
  })

  it('a small drag below threshold does not fire onSwipe', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    let fired = false
    conveySwipe(el, { onSwipe: () => (fired = true) })

    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 2 }))
    el.dispatchEvent(pointerEvent('pointerup', { clientX: 2 }))
    expect(fired).toBe(false)
  })

  it('stop() detaches every listener', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    let fired = false
    const handle = conveySwipe(el, { onSwipe: () => (fired = true) })
    handle.stop()
    el.dispatchEvent(pointerEvent('pointerdown', { clientX: 0 }))
    el.dispatchEvent(pointerEvent('pointermove', { clientX: 150 }))
    el.dispatchEvent(pointerEvent('pointerup', { clientX: 150 }))
    expect(fired).toBe(false)
  })
})
