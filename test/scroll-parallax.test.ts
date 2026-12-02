import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { ConveyScrollParallax, ConveyScrollParallaxController } from '../src/scroll-parallax.js'

describe('ConveyScrollParallax.entranceProgress', () => {
  it('is zero when the item sits at or below the viewport bottom', () => {
    expect(ConveyScrollParallax.entranceProgress(600, 600)).toBe(0)
    expect(ConveyScrollParallax.entranceProgress(900, 600)).toBe(0)
  })

  it('is one once the item has fully crossed the entrance zone', () => {
    expect(ConveyScrollParallax.entranceProgress(300, 600)).toBe(1)
    expect(ConveyScrollParallax.entranceProgress(0, 600)).toBe(1)
    expect(ConveyScrollParallax.entranceProgress(-200, 600)).toBe(1)
  })

  it('is linear inside the zone', () => {
    const progress = ConveyScrollParallax.entranceProgress(450, 600)
    expect(progress).toBeGreaterThanOrEqual(0.4)
    expect(progress).toBeLessThanOrEqual(0.6)
  })

  it('respects a custom zone fraction', () => {
    const wide = ConveyScrollParallax.entranceProgress(500, 600, 0.5)
    const narrow = ConveyScrollParallax.entranceProgress(500, 600, 0.25)
    expect(narrow).toBeGreaterThan(wide)
  })

  it('treats a degenerate viewport height as fully entered', () => {
    expect(ConveyScrollParallax.entranceProgress(100, 0)).toBe(1)
  })
})

describe('ConveyScrollParallax.translation', () => {
  it('is full distance at zero progress and zero at full progress', () => {
    expect(ConveyScrollParallax.translation(0, 48)).toBe(48)
    expect(ConveyScrollParallax.translation(1, 48)).toBe(0)
  })

  it('is linear in progress', () => {
    expect(ConveyScrollParallax.translation(0.5, 48)).toBe(24)
  })

  it('clamps progress outside zero to one', () => {
    expect(ConveyScrollParallax.translation(-1, 48)).toBe(48)
    expect(ConveyScrollParallax.translation(2, 48)).toBe(0)
  })
})

describe('ConveyScrollParallaxController', () => {
  function mockRect(top: number, height: number): DOMRect {
    return { top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect
  }

  it('applies a transform to a registered item on recompute', () => {
    const container = document.createElement('div')
    const item = document.createElement('span')
    document.body.appendChild(container)
    container.appendChild(item)

    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(mockRect(0, 600))
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(mockRect(300, 20))

    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'horizontal', distancePx: 48 })
    controller.recompute()

    expect(item.style.transform).toContain('translateX')
    expect(item.style.opacity).not.toBe('')
  })

  it('uses translateY for the vertical direction', () => {
    const container = document.createElement('div')
    const item = document.createElement('span')
    document.body.appendChild(container)
    container.appendChild(item)

    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(mockRect(0, 600))
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(mockRect(450, 20))

    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    controller.recompute()

    expect(item.style.transform).toContain('translateY')
  })

  it('stops updating an item once unregistered', () => {
    const container = document.createElement('div')
    const item = document.createElement('span')
    document.body.appendChild(container)
    container.appendChild(item)

    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(mockRect(0, 600))
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(mockRect(300, 20))

    const controller = new ConveyScrollParallaxController(container)
    const unregister = controller.register({ element: item, direction: 'horizontal', distancePx: 48 })
    controller.recompute()
    const firstTransform = item.style.transform

    unregister()
    item.style.transform = ''
    controller.recompute()

    expect(item.style.transform).toBe('')
    expect(firstTransform).not.toBe('')
  })

  it('destroy removes the scroll listener and clears items', () => {
    const container = document.createElement('div')
    const removeSpy = vi.spyOn(container, 'removeEventListener')
    const controller = new ConveyScrollParallaxController(container)
    controller.destroy()
    expect(removeSpy).toHaveBeenCalledWith('scroll', expect.any(Function))
  })
})

describe('ConveyScrollParallaxController lifecycle', () => {
  function mockRect(top: number, height: number): DOMRect {
    return { top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect
  }

  class FakeResizeObserver {
    static instances: FakeResizeObserver[] = []
    observed = new Set<Element>()
    disconnected = false
    constructor(public callback: () => void) {
      FakeResizeObserver.instances.push(this)
    }
    observe(el: Element) {
      this.observed.add(el)
    }
    unobserve(el: Element) {
      this.observed.delete(el)
    }
    disconnect() {
      this.disconnected = true
      this.observed.clear()
    }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    ConveyMotionPolicy.clear('test')
    FakeResizeObserver.instances = []
  })

  function setup() {
    const container = document.createElement('div')
    const item = document.createElement('span')
    document.body.appendChild(container)
    container.appendChild(item)
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(mockRect(0, 600))
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(mockRect(590, 20))
    return { container, item }
  }

  it('destroy() gives every item back the inline style it had when registered', () => {
    const { container, item } = setup()
    item.style.opacity = '0.9'
    item.style.transform = 'rotate(1deg)'
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    controller.recompute()
    expect(item.style.opacity).not.toBe('0.9')
    controller.destroy()
    expect(item.style.opacity).toBe('0.9')
    expect(item.style.transform).toBe('rotate(1deg)')
  })

  it('unregistering restores that item and leaves the others controlled', () => {
    const { container, item } = setup()
    const other = document.createElement('span')
    container.appendChild(other)
    vi.spyOn(other, 'getBoundingClientRect').mockReturnValue(mockRect(590, 20))
    const controller = new ConveyScrollParallaxController(container)
    const off = controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    controller.register({ element: other, direction: 'vertical', distancePx: 48 })
    controller.recompute()
    off()
    expect(item.style.opacity).toBe('')
    expect(item.style.transform).toBe('')
    expect(other.style.opacity).not.toBe('')
  })

  it('a pending animation frame is cancelled by destroy() and never writes afterwards', () => {
    const { container, item } = setup()
    let frame: (() => void) | undefined
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      frame = cb
      return 7
    })
    const cancel = vi.fn()
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    controller.destroy()
    expect(cancel).toHaveBeenCalledWith(7)
    frame?.()
    expect(item.style.opacity).toBe('')
  })

  it('observes the container and each item for layout changes, and disconnects on destroy', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const { container, item } = setup()
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    const observer = FakeResizeObserver.instances[0]!
    expect(observer.observed.has(container)).toBe(true)
    expect(observer.observed.has(item)).toBe(true)
    controller.destroy()
    expect(observer.disconnected).toBe(true)
  })

  it('a layout change recomputes without any scroll event', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      cb()
      return 1
    })
    const { container, item } = setup()
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    item.style.opacity = 'sentinel'
    FakeResizeObserver.instances[0]!.callback()
    expect(item.style.opacity).not.toBe('sentinel')
    controller.destroy()
  })

  it('under rest items sit at their settled state instead of parked off-screen', () => {
    const { container, item } = setup()
    item.style.opacity = '0.7'
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    controller.recompute()
    expect(item.style.opacity).not.toBe('0.7') // entering, so partly transparent
    ConveyMotionPolicy.set('test', 'rest')
    controller.recompute()
    expect(item.style.opacity).toBe('0.7')
    expect(item.style.transform).toBe('')
    controller.destroy()
  })

  it('a policy change schedules a recompute', () => {
    const { container, item } = setup()
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    const controller = new ConveyScrollParallaxController(container)
    controller.register({ element: item, direction: 'vertical', distancePx: 48 })
    frames.splice(0).forEach((cb) => cb())
    ConveyMotionPolicy.set('test', 'rest')
    expect(frames.length).toBeGreaterThan(0)
    controller.destroy()
  })

  it('after destroy() the policy no longer drives it', () => {
    const { container } = setup()
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    const controller = new ConveyScrollParallaxController(container)
    controller.destroy()
    frames.length = 0
    ConveyMotionPolicy.set('test', 'rest')
    expect(frames).toHaveLength(0)
  })
})
