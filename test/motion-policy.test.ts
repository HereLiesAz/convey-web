import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConveyMotionPolicy, animateChange, safeAnimate } from '../src/tokens/motion.js'

interface FakeAnim {
  keyframes: Keyframe[]
  options: KeyframeAnimationOptions
  cancel: ReturnType<typeof vi.fn>
  commitStyles: ReturnType<typeof vi.fn>
  addEventListener: (type: string, fn: () => void) => void
  fire: (type: string) => void
}

/** A WAAPI stand-in that records what was played, since jsdom has no Element.animate. */
function installAnimate(el: HTMLElement): FakeAnim[] {
  const played: FakeAnim[] = []
  ;(el as unknown as { animate: unknown }).animate = (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    const listeners = new Map<string, Array<() => void>>()
    const anim: FakeAnim = {
      keyframes,
      options,
      cancel: vi.fn(() => anim.fire('cancel')),
      commitStyles: vi.fn(),
      addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
      fire: (type) => (listeners.get(type) ?? []).forEach((fn) => fn()),
    }
    played.push(anim)
    return anim
  }
  return played
}

beforeEach(() => {
  ConveyMotionPolicy.clear('test')
})
afterEach(() => {
  ConveyMotionPolicy.clear('test')
  ConveyMotionPolicy.clear('other')
})

describe('ConveyMotionPolicy', () => {
  it('defaults to full when nothing is fed in', () => {
    expect(ConveyMotionPolicy.current).toBe('full')
  })

  it('the most restrictive source wins and withdrawing it restores the rest', () => {
    ConveyMotionPolicy.set('test', 'economy')
    expect(ConveyMotionPolicy.current).toBe('economy')
    ConveyMotionPolicy.set('other', 'rest')
    expect(ConveyMotionPolicy.current).toBe('rest')
    ConveyMotionPolicy.clear('other')
    expect(ConveyMotionPolicy.current).toBe('economy')
  })

  it('a source cannot ask for more motion than another already allows', () => {
    ConveyMotionPolicy.set('test', 'rest')
    ConveyMotionPolicy.set('other', 'full')
    expect(ConveyMotionPolicy.current).toBe('rest')
  })

  it('notifies subscribers only when the effective level changes, until unsubscribed', () => {
    const seen: string[] = []
    const off = ConveyMotionPolicy.subscribe((l) => seen.push(l))
    ConveyMotionPolicy.set('test', 'economy')
    ConveyMotionPolicy.set('other', 'economy') // effective level unchanged
    ConveyMotionPolicy.set('test', 'rest')
    expect(seen).toEqual(['economy', 'rest'])
    off()
    ConveyMotionPolicy.clear('test')
    expect(seen).toEqual(['economy', 'rest'])
  })
})

describe('safeAnimate under the policy', () => {
  it('without WAAPI, a held fill lands the end style inline and a transient one does nothing', () => {
    const el = document.createElement('div')
    expect(safeAnimate(el, [{ opacity: '0' }, { opacity: '1' }], { duration: 100, fill: 'forwards' })).toBeUndefined()
    expect(el.style.opacity).toBe('1')

    const other = document.createElement('div')
    safeAnimate(other, [{ opacity: '0' }, { opacity: '1' }], { duration: 100 })
    expect(other.style.opacity).toBe('')
  })

  it('under rest it does not call animate() even when WAAPI exists, but still lands held fills', () => {
    const el = document.createElement('div')
    const played = installAnimate(el)
    ConveyMotionPolicy.set('test', 'rest')
    safeAnimate(el, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 100, fill: 'forwards' })
    expect(played).toHaveLength(0)
    expect(el.style.transform).toBe('scale(1)')
  })

  it('under economy durations halve and an endless loop plays once', () => {
    const el = document.createElement('div')
    const played = installAnimate(el)
    ConveyMotionPolicy.set('test', 'economy')
    safeAnimate(el, [{ opacity: '0' }, { opacity: '1' }], { duration: 400, iterations: Infinity })
    expect(played[0]!.options.duration).toBe(200)
    expect(played[0]!.options.iterations).toBe(1)
  })

  it('a held fill is committed to inline style on finish and then cancelled, so later writes win', () => {
    const el = document.createElement('div')
    const played = installAnimate(el)
    safeAnimate(el, [{ opacity: '0' }, { opacity: '1' }], { duration: 100, fill: 'forwards' })
    const anim = played[0]!
    anim.fire('finish')
    expect(anim.commitStyles).toHaveBeenCalledTimes(1)
    expect(anim.cancel).toHaveBeenCalledTimes(1)
  })

  it('a newer held animation over the same property commits and cancels the older one', () => {
    const el = document.createElement('div')
    const played = installAnimate(el)
    safeAnimate(el, [{ opacity: '0' }, { opacity: '1' }], { duration: 100, fill: 'forwards' })
    safeAnimate(el, [{ opacity: '1' }, { opacity: '0.5' }], { duration: 100, fill: 'forwards' })
    expect(played[0]!.commitStyles).toHaveBeenCalled()
    expect(played[0]!.cancel).toHaveBeenCalled()
    expect(played[1]!.cancel).not.toHaveBeenCalled()
  })
})

describe('animateChange', () => {
  it('always performs the mutation, and plays nothing without WAAPI', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const result = animateChange(el, ['opacity'], () => {
      el.style.opacity = '0.4'
    })
    expect(result).toBeUndefined()
    expect(el.style.opacity).toBe('0.4')
  })

  it('under rest the mutation still lands and no animation starts', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const played = installAnimate(el)
    ConveyMotionPolicy.set('test', 'rest')
    animateChange(el, ['opacity'], () => {
      el.style.opacity = '0.4'
    })
    expect(played).toHaveLength(0)
    expect(el.style.opacity).toBe('0.4')
  })

  it('animates from the value on screen to the mutated value, with no fill', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    el.style.opacity = '1'
    const played = installAnimate(el)
    animateChange(el, ['opacity'], () => {
      el.style.opacity = '0.25'
    }, { duration: 120 })
    expect(played).toHaveLength(1)
    expect(played[0]!.keyframes).toEqual([{ opacity: '1' }, { opacity: '0.25' }])
    expect(played[0]!.options.fill).toBeUndefined()
  })

  it('does not animate when nothing changed', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    el.style.opacity = '1'
    const played = installAnimate(el)
    animateChange(el, ['opacity'], () => {
      el.style.opacity = '1'
    })
    expect(played).toHaveLength(0)
  })

  it('cancels its own earlier in-flight animation over the same property when retargeted', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    el.style.opacity = '1'
    const played = installAnimate(el)
    animateChange(el, ['opacity'], () => (el.style.opacity = '0.5'))
    animateChange(el, ['opacity'], () => (el.style.opacity = '0.2'))
    expect(played).toHaveLength(2)
    expect(played[0]!.cancel).toHaveBeenCalled()
  })

  it('animate: false mutates without playing', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    el.style.opacity = '1'
    const played = installAnimate(el)
    animateChange(el, ['opacity'], () => (el.style.opacity = '0.5'), { animate: false })
    expect(played).toHaveLength(0)
    expect(el.style.opacity).toBe('0.5')
  })
})
