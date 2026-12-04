import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/enter.js'
import '../src/system.js'
import { ConveyOriginRegistry } from '../src/enter.js'
import type { ConveyOriginElement } from '../src/enter.js'

describe('ConveyOriginRegistry', () => {
  it('returns undefined for an unregistered key', () => {
    const registry = new ConveyOriginRegistry()
    expect(registry.boundsFor('nope')).toBeUndefined()
  })

  it('returns the bounds registered for a key', () => {
    const registry = new ConveyOriginRegistry()
    const bounds = { x: 1, y: 2, width: 3, height: 4 }
    registry.register('a', bounds)
    expect(registry.boundsFor('a')).toEqual(bounds)
  })

  it('a later register() for the same key overwrites the earlier one', () => {
    const registry = new ConveyOriginRegistry()
    registry.register('a', { x: 0, y: 0, width: 10, height: 10 })
    registry.register('a', { x: 5, y: 5, width: 20, height: 20 })
    expect(registry.boundsFor('a')).toEqual({ x: 5, y: 5, width: 20, height: 20 })
  })
})

describe('convey-origin', () => {
  it('registers its own bounds into the nearest ancestor registry on connect', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & {
      originRegistry: ConveyOriginRegistry
    }
    const origin = document.createElement('convey-origin') as ConveyOriginElement
    origin.setAttribute('key', 'message-41')
    system.appendChild(origin)

    // jsdom's getBoundingClientRect() always returns zeros (no real layout engine), but the
    // registration itself -- the thing this test actually verifies -- still happens.
    expect(system.originRegistry.boundsFor('message-41')).toBeDefined()
  })

  it('recordBounds() re-registers on demand', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & {
      originRegistry: ConveyOriginRegistry
    }
    const origin = document.createElement('convey-origin') as ConveyOriginElement
    origin.setAttribute('key', 'message-41')
    system.appendChild(origin)

    const registerSpy = vi.spyOn(system.originRegistry, 'register')
    origin.recordBounds()
    expect(registerSpy).toHaveBeenCalledWith('message-41', expect.any(Object))
  })

  it('does nothing when key is absent', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & {
      originRegistry: ConveyOriginRegistry
    }
    const origin = document.createElement('convey-origin') as ConveyOriginElement
    system.appendChild(origin)
    const registerSpy = vi.spyOn(system.originRegistry, 'register')
    origin.recordBounds()
    expect(registerSpy).not.toHaveBeenCalled()
  })
})

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('convey-origin bounds', () => {
  it('records the bounds of its first element child, not the display:contents host', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
    const origin = document.createElement('convey-origin') as ConveyOriginElement
    origin.setAttribute('key', 'row')
    const row = document.createElement('div')
    origin.appendChild(row)
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(rect(10, 20, 300, 40))
    vi.spyOn(origin, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 0, 0))
    system.appendChild(origin)
    expect(origin.style.display).toBe('contents')
    expect(system.originRegistry.boundsFor('row')).toEqual({ x: 10, y: 20, width: 300, height: 40 })
  })

  it('with no element child it is an inline-block box and records its own bounds', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
    const origin = document.createElement('convey-origin') as ConveyOriginElement
    origin.setAttribute('key', 'bare')
    vi.spyOn(origin, 'getBoundingClientRect').mockReturnValue(rect(5, 6, 7, 8))
    system.appendChild(origin)
    expect(origin.style.display).toBe('inline-block')
    origin.recordBounds()
    expect(system.originRegistry.boundsFor('bare')).toEqual({ x: 5, y: 6, width: 7, height: 8 })
  })

  it('re-measures on window scroll and resize through one shared listener pair', () => {
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    const add = vi.spyOn(window, 'addEventListener')
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
    const origins = [1, 2, 3].map((n) => {
      const o = document.createElement('convey-origin') as ConveyOriginElement
      o.setAttribute('key', `k${n}`)
      o.appendChild(document.createElement('div'))
      return o
    })
    origins.forEach((o) => system.appendChild(o))
    const calls = add.mock.calls.filter(([type]) => type === 'scroll' || type === 'resize')
    expect(calls).toHaveLength(2) // one pair for three origins, not three pairs

    const spy = vi.spyOn(system.originRegistry, 'register')
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('resize'))
    // Only the frame callbacks of the first event schedule work: one measurement pass.
    frames.splice(0).forEach((cb) => cb())
    expect(spy).toHaveBeenCalledTimes(3)
  })

  it('removes the window listeners once the last origin disconnects', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    document.body.innerHTML = '<convey-origin key="solo"><div></div></convey-origin>'
    document.body.innerHTML = ''
    const types = remove.mock.calls.map(([type]) => type)
    expect(types).toContain('scroll')
    expect(types).toContain('resize')
  })
})

describe('convey-enter', () => {
  function frameLoop() {
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    return () => frames.splice(0).forEach((cb) => cb())
  }

  it('with no matching origin it just appears: nothing animates', () => {
    const flush = frameLoop()
    const animate = vi.fn()
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = animate
    try {
      document.body.innerHTML = '<convey-system><convey-enter key="never"><div>Detail</div></convey-enter></convey-system>'
      flush()
      expect(animate).not.toHaveBeenCalled()
    } finally {
      delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    }
  })

  it('grows from the origin rectangle: a translate to its centre and a scale by the size ratio', () => {
    const flush = frameLoop()
    const calls: Array<{ keyframes: Keyframe[] }> = []
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = (keyframes: Keyframe[]) => {
      calls.push({ keyframes })
      return { addEventListener() {}, cancel() {}, commitStyles() {} }
    }
    try {
      document.body.innerHTML = '<convey-system></convey-system>'
      const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
      // Origin 100x50 centred at (100, 100); destination 400x200 centred at (300, 300).
      system.originRegistry.register('m', { x: 50, y: 75, width: 100, height: 50 })
      const enter = document.createElement('convey-enter')
      enter.setAttribute('key', 'm')
      vi.spyOn(enter, 'getBoundingClientRect').mockReturnValue(rect(100, 200, 400, 200))
      system.appendChild(enter)
      flush()
      expect(calls).toHaveLength(1)
      expect(calls[0]!.keyframes).toEqual([{ transform: 'translate(-200px, -200px) scale(0.25, 0.25)' }, { transform: 'none' }])
    } finally {
      delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    }
  })

  it('a zero-sized destination (not laid out yet) does not animate', () => {
    const flush = frameLoop()
    const animate = vi.fn()
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = animate
    try {
      document.body.innerHTML = '<convey-system></convey-system>'
      const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
      system.originRegistry.register('m', { x: 0, y: 0, width: 10, height: 10 })
      const enter = document.createElement('convey-enter')
      enter.setAttribute('key', 'm')
      system.appendChild(enter)
      flush()
      expect(animate).not.toHaveBeenCalled()
    } finally {
      delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    }
  })
})

describe('convey-enter enters once', () => {
  function frameLoop() {
    const frames: Array<() => void> = []
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      frames[id - 1] = () => {}
    })
    return () => frames.splice(0).forEach((cb) => cb())
  }

  function mountWithOrigin() {
    const calls: Keyframe[][] = []
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = (keyframes: Keyframe[]) => {
      calls.push(keyframes)
      return { addEventListener() {}, cancel() {}, commitStyles() {} }
    }
    document.body.innerHTML = '<convey-system><div id="a"></div><div id="b"></div></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { originRegistry: ConveyOriginRegistry }
    system.originRegistry.register('m', { x: 50, y: 75, width: 100, height: 50 })
    const enter = document.createElement('convey-enter')
    enter.setAttribute('key', 'm')
    vi.spyOn(enter, 'getBoundingClientRect').mockReturnValue(rect(100, 200, 400, 200))
    return { calls, enter }
  }

  afterEach(() => {
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    vi.unstubAllGlobals()
  })

  it('moving it after it entered does not replay the growth', () => {
    const flush = frameLoop()
    const { calls, enter } = mountWithOrigin()
    document.querySelector('#a')!.appendChild(enter)
    flush()
    expect(calls).toHaveLength(1)
    document.querySelector('#b')!.appendChild(enter)
    flush()
    expect(calls).toHaveLength(1)
  })

  it('removed before its first frame it does not enter, and enters when inserted again', () => {
    const flush = frameLoop()
    const { calls, enter } = mountWithOrigin()
    document.querySelector('#a')!.appendChild(enter)
    enter.remove()
    flush()
    expect(calls).toHaveLength(0)
    document.querySelector('#b')!.appendChild(enter)
    flush()
    expect(calls).toHaveLength(1)
  })
})
