import { describe, expect, it } from 'vitest'
import { f32, refuseShakeKeyframes, refuseShakeOffset, roundToInt } from '../src/invention-support.js'

describe('refuseShakeOffset (convey conveyRefuseShakeOffset)', () => {
  it('starts and ends at rest', () => {
    expect(refuseShakeOffset(0, 6)).toBe(0)
    expect(refuseShakeOffset(1, 6)).toBeCloseTo(0, 6)
  })

  it('swings three times, decaying', () => {
    // sin(p * 6 pi) peaks at p = 1/12, 3/12, 5/12 with the (1 - p) decay on top.
    const a = refuseShakeOffset(1 / 12, 6)
    const b = refuseShakeOffset(3 / 12, 6)
    const c = refuseShakeOffset(5 / 12, 6)
    expect(a).toBeCloseTo(6 * (1 - 1 / 12), 4)
    expect(b).toBeCloseTo(-6 * (1 - 3 / 12), 4)
    expect(c).toBeCloseTo(6 * (1 - 5 / 12), 4)
    expect(Math.abs(a)).toBeGreaterThan(Math.abs(b))
  })

  it('clamps progress into 0..1', () => {
    expect(refuseShakeOffset(-1, 6)).toBe(0)
    expect(refuseShakeOffset(2, 6)).toBeCloseTo(0, 6)
  })

  it('samples into keyframes whose ends rest', () => {
    const frames = refuseShakeKeyframes(5, 12)
    expect(frames).toHaveLength(13)
    expect(frames[0]!.transform).toBe('translateX(0px)')
    expect(frames[12]!.transform).toBe('translateX(0px)')
    expect(frames[1]!.offset).toBeCloseTo(1 / 12, 6)
  })
})

describe('roundToInt', () => {
  it('rounds ties toward positive infinity, as Kotlin, and never yields -0', () => {
    expect(roundToInt(2.5)).toBe(3)
    expect(roundToInt(-2.5)).toBe(-2)
    expect(Object.is(roundToInt(-0.2), 0)).toBe(true)
  })
  it('f32 rounds to 32 bits', () => {
    expect(f32(0.1)).not.toBe(0.1)
    expect(f32(0.5)).toBe(0.5)
  })
})
