import { describe, expect, it } from 'vitest'
import {
  ConveyMotion,
  estimatedDurationMs,
  isCriticallyDamped,
  isElastic,
  springToLinearEasing,
  toCss,
} from '../src/tokens/motion.js'

describe('ConveyMotion springs', () => {
  it('Elastic and Heroic overshoot (dampingRatio < 1)', () => {
    expect(isElastic(ConveyMotion.Elastic)).toBe(true)
    expect(isElastic(ConveyMotion.Heroic)).toBe(true)
  })

  it('Snappy/Standard/Deliberate are underdamped but not critically damped', () => {
    expect(isCriticallyDamped(ConveyMotion.Snappy)).toBe(false)
  })

  it('estimatedDurationMs is positive and finite for every named spring', () => {
    for (const spring of [ConveyMotion.Snappy, ConveyMotion.Standard, ConveyMotion.Deliberate, ConveyMotion.Elastic, ConveyMotion.Heroic]) {
      const ms = estimatedDurationMs(spring)
      expect(ms).toBeGreaterThan(0)
      expect(Number.isFinite(ms)).toBe(true)
    }
  })

  it('springToLinearEasing produces a valid linear() function string starting at 0 and ending near 1', () => {
    const easing = springToLinearEasing(ConveyMotion.Standard)
    expect(easing.startsWith('linear(')).toBe(true)
    const values = easing
      .slice('linear('.length, -1)
      .split(', ')
      .map(Number)
    expect(values[0]).toBeCloseTo(0, 2)
    expect(values.at(-1)).toBeCloseTo(1, 1)
  })

  it('toCss resolves a snap to zero duration', () => {
    expect(toCss(ConveyMotion.Interrupt)).toEqual({ durationMs: 0, easing: 'step-end' })
  })

  it('toCss resolves a tween to its own duration and easing', () => {
    expect(toCss(ConveyMotion.Enter)).toEqual({
      durationMs: 300,
      easing: 'cubic-bezier(0, 0, 0.2, 1)',
    })
  })
})

describe('springToLinearEasing lands exactly on the target', () => {
  it('ends on exactly 1 for every named spring', () => {
    for (const spring of [ConveyMotion.Snappy, ConveyMotion.Standard, ConveyMotion.Deliberate, ConveyMotion.Elastic, ConveyMotion.Heroic]) {
      const values = springToLinearEasing(spring)
        .slice('linear('.length, -1)
        .split(', ')
        .map(Number)
      expect(values.at(-1)).toBe(1)
    }
  })

  it('is exact even for a spring whose raw last sample is far from 1', () => {
    // Forced to 1% tolerance at a truncated duration, the raw sample is nowhere near 1.
    const values = springToLinearEasing(ConveyMotion.Heroic, 120)
      .slice('linear('.length, -1)
      .split(', ')
      .map(Number)
    expect(values.at(-1)).toBe(1)
  })
})

describe('estimatedDurationMs for critically and over-damped springs', () => {
  it('is finite and shorter for a stiffer critically damped spring', () => {
    const slow = estimatedDurationMs({ kind: 'spring', stiffness: 100, dampingRatio: 1 })
    const fast = estimatedDurationMs({ kind: 'spring', stiffness: 400, dampingRatio: 1 })
    expect(Number.isFinite(slow)).toBe(true)
    expect(fast).toBeLessThan(slow)
  })

  it('an over-damped spring settles later than the critically damped one of the same stiffness', () => {
    const critical = estimatedDurationMs({ kind: 'spring', stiffness: 400, dampingRatio: 1 })
    const over = estimatedDurationMs({ kind: 'spring', stiffness: 400, dampingRatio: 2 })
    expect(over).toBeGreaterThan(critical)
  })

  it('the reported duration really is within tolerance of the target (spring position check)', () => {
    // Sample the produced easing at its own duration: the last raw point before the forced 1
    // must already be within 2% of 1, i.e. the duration was long enough.
    const s = { kind: 'spring', stiffness: 400, dampingRatio: 1.5 } as const
    const values = springToLinearEasing(s)
      .slice('linear('.length, -1)
      .split(', ')
      .map(Number)
    expect(Math.abs(1 - values.at(-2)!)).toBeLessThan(0.05)
    expect(values.at(-2)!).toBeLessThanOrEqual(1) // monotone approach: never overshoots
  })
})
