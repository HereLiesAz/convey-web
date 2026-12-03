import { afterEach, describe, expect, it } from 'vitest'
import {
  conveyLiftOnHover,
  conveyRotateOnHover,
  conveyScaleIn,
  conveyScaleOnPress,
  conveySlideIn,
} from '../src/transform.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

function mouseEvent(type: string): MouseEvent {
  return new MouseEvent(type)
}

/** Records Element.animate() calls, which jsdom does not implement. */
function recordAnimate(el: HTMLElement): Array<{ keyframes: Keyframe[]; options: KeyframeAnimationOptions }> {
  const calls: Array<{ keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = []
  ;(el as unknown as { animate: unknown }).animate = (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    calls.push({ keyframes, options })
    return { addEventListener() {}, cancel() {}, commitStyles() {} }
  }
  return calls
}

afterEach(() => ConveyMotionPolicy.clear('test'))

describe('conveyScaleOnPress', () => {
  it('scales down on pointerdown and returns to the author transform on pointerup', () => {
    const el = document.createElement('button')
    el.style.transform = 'rotate(3deg)'
    document.body.appendChild(el)
    conveyScaleOnPress(el, { pressedScale: 0.9 })
    el.dispatchEvent(mouseEvent('pointerdown'))
    expect(el.style.transform).toBe('scale(0.9)')
    el.dispatchEvent(mouseEvent('pointerup'))
    expect(el.style.transform).toBe('rotate(3deg)')
  })

  it('a release the element never saw a press for does not touch the transform', () => {
    const el = document.createElement('button')
    el.style.transform = 'rotate(3deg)'
    document.body.appendChild(el)
    conveyScaleOnPress(el)
    el.dispatchEvent(mouseEvent('pointerleave'))
    expect(el.style.transform).toBe('rotate(3deg)')
  })

  it('stop() detaches the listeners and restores a transform left mid-press', () => {
    const el = document.createElement('button')
    document.body.appendChild(el)
    const handle = conveyScaleOnPress(el, { pressedScale: 0.9 })
    el.dispatchEvent(mouseEvent('pointerdown'))
    handle.stop()
    expect(el.style.transform).toBe('')
    el.dispatchEvent(mouseEvent('pointerdown'))
    expect(el.style.transform).toBe('')
  })
})

describe('conveyLiftOnHover', () => {
  it('lifts and scales on pointerenter, then restores on pointerleave', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    conveyLiftOnHover(el, { elevationPx: 10, scaleUp: 1.1 })
    el.dispatchEvent(mouseEvent('pointerenter'))
    expect(el.style.transform).toBe('translateY(-10px) scale(1.1)')
    el.dispatchEvent(mouseEvent('pointerleave'))
    expect(el.style.transform).toBe('')
  })

  it('a repeated enter does not capture the lifted pose as the pose to restore', () => {
    const el = document.createElement('div')
    el.style.transform = 'rotate(2deg)'
    document.body.appendChild(el)
    conveyLiftOnHover(el)
    el.dispatchEvent(mouseEvent('pointerenter'))
    el.dispatchEvent(mouseEvent('pointerenter'))
    el.dispatchEvent(mouseEvent('pointerleave'))
    expect(el.style.transform).toBe('rotate(2deg)')
  })

  it('a leave with no enter does nothing', () => {
    const el = document.createElement('div')
    el.style.transform = 'rotate(2deg)'
    document.body.appendChild(el)
    conveyLiftOnHover(el)
    el.dispatchEvent(mouseEvent('pointerleave'))
    expect(el.style.transform).toBe('rotate(2deg)')
  })

  it('stop() restores while lifted and detaches the listeners', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const handle = conveyLiftOnHover(el)
    el.dispatchEvent(mouseEvent('pointerenter'))
    handle.stop()
    expect(el.style.transform).toBe('')
    el.dispatchEvent(mouseEvent('pointerenter'))
    expect(el.style.transform).toBe('')
  })
})

describe('conveyRotateOnHover', () => {
  it('rotates on enter and restores on leave', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    conveyRotateOnHover(el, { degrees: 12 })
    el.dispatchEvent(mouseEvent('pointerenter'))
    expect(el.style.transform).toBe('rotate(12deg)')
    el.dispatchEvent(mouseEvent('pointerleave'))
    expect(el.style.transform).toBe('')
  })

  it('stop() restores while rotated', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const handle = conveyRotateOnHover(el)
    el.dispatchEvent(mouseEvent('pointerenter'))
    handle.stop()
    expect(el.style.transform).toBe('')
  })
})

describe('conveyScaleIn', () => {
  it('plays from the entrance pose to the element\'s own style (a lone keyframe would be the END pose)', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const calls = recordAnimate(el)
    conveyScaleIn(el, { initialScale: 0.5, initialAlpha: 0.2 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.keyframes).toEqual([
      { transform: 'scale(0.5)', opacity: '0.2' },
      { transform: 'none', opacity: '1' },
    ])
  })

  it('under rest nothing plays and the element is left untouched', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const calls = recordAnimate(el)
    ConveyMotionPolicy.set('test', 'rest')
    conveyScaleIn(el)
    expect(calls).toHaveLength(0)
    expect(el.style.transform).toBe('')
    expect(el.style.opacity).toBe('')
  })
})

describe('conveySlideIn', () => {
  it('translates along Y by default and along X when horizontal', () => {
    const vertical = document.createElement('div')
    const horizontal = document.createElement('div')
    document.body.append(vertical, horizontal)
    const v = recordAnimate(vertical)
    const h = recordAnimate(horizontal)
    conveySlideIn(vertical, { offsetPx: 20 })
    conveySlideIn(horizontal, { offsetPx: 20, horizontal: true })
    expect(v[0]!.keyframes).toEqual([{ transform: 'translateY(20px)' }, { transform: 'none' }])
    expect(h[0]!.keyframes).toEqual([{ transform: 'translateX(20px)' }, { transform: 'none' }])
  })

  it('reads the grammar when called, so an undeclared meaning fails at the call site', () => {
    const el = document.createElement('div')
    expect(() => conveySlideIn(el, { meaning: 'nope' })).toThrow(/nope/)
  })
})
