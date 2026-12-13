import { describe, expect, it } from 'vitest'
import {
  BLOCKED_LEAN_PX,
  PRESSED_SCALE,
  REFUSE_SHAKE_AMPLITUDE_PX,
  SETTLED_OVERSHOOT_SCALE,
  YIELDING_SCALE,
  applyStateMotion,
  focusShowsRing,
  refuseShakeDurations,
  refuseShakeKeyframes,
  refuseShakeSteps,
  stateLean,
  stateScale,
} from '../src/state-motion.js'

// Mirrors convey's ConveyStateMotion.kt: the numbers and the shake's split of the refuse duration.

describe('the engine\'s numbers', () => {
  it('are convey\'s', () => {
    expect(BLOCKED_LEAN_PX).toBe(10)
    expect(REFUSE_SHAKE_AMPLITUDE_PX).toBe(6)
    expect(PRESSED_SCALE).toBe(0.96)
    expect(SETTLED_OVERSHOOT_SCALE).toBe(1.06)
    expect(YIELDING_SCALE).toBe(0.97)
  })

  it('a pressed element squeezes to 96%, a yielding one to 97%, the rest rest at 1', () => {
    expect(stateScale('pressed')).toBe(0.96)
    expect(stateScale('yielding')).toBe(0.97)
    for (const s of ['rest', 'focused', 'selected', 'blocked', 'settled', 'refused', 'residue'] as const) expect(stateScale(s), s).toBe(1)
  })

  it('only a blocked element leans, 10 toward the gate by default and signed for the other side', () => {
    expect(stateLean('blocked')).toBe(10)
    expect(stateLean('blocked', 10, -1)).toBe(-10)
    expect(stateLean('blocked', 4)).toBe(4)
    for (const s of ['rest', 'pressed', 'focused', 'selected', 'yielding', 'settled', 'refused', 'residue'] as const) {
      expect(stateLean(s), s).toBe(0)
    }
  })
})

describe('the refuse shake', () => {
  it('goes left, right, back past the centre, home: 20/30/25/25 % of the duration', () => {
    expect(refuseShakeSteps(6)).toEqual([
      [-6, 20],
      [6, 30],
      [-3, 25],
      [0, 25],
    ])
  })

  it('splits the duration so the parts add up to exactly the total', () => {
    expect(refuseShakeDurations(260, [20, 30, 25, 25])).toEqual([52, 78, 65, 65])
    for (const total of [1, 2, 3, 7, 99, 100, 101, 259, 260, 261, 1000]) {
      const parts = refuseShakeDurations(total, [20, 30, 25, 25])
      expect(parts.reduce((a, b) => a + b, 0), `total ${total}`).toBe(total)
      expect(Math.min(...parts), `total ${total}`).toBeGreaterThanOrEqual(0)
    }
  })

  it('a very short refuse has zero-length steps (snaps), as convey\'s does', () => {
    expect(refuseShakeDurations(1, [20, 30, 25, 25])).toEqual([0, 1, 0, 0])
  })

  it('becomes keyframes at the cumulative offsets, starting and ending at rest', () => {
    const frames = refuseShakeKeyframes(6, 260)
    expect(frames.map((f) => f.offset)).toEqual([0, 0.2, 0.5, 0.75, 1])
    expect(frames.map((f) => f.translate)).toEqual(['0px 0px', '-6px 0px', '6px 0px', '-3px 0px', '0px 0px'])
  })

  it('plays nothing for a snap refuse', () => {
    expect(refuseShakeKeyframes(6, 0)).toEqual([])
    expect(refuseShakeKeyframes(6, -5)).toEqual([])
  })
})

describe('applyStateMotion without a layout engine (jsdom)', () => {
  it('writes the resting look of each state to the element, and clears it on destroy', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const motion = applyStateMotion(el, 'rest')
    expect(el.style.translate).toBe('')
    expect(el.style.scale).toBe('')
    motion.update('blocked')
    expect(el.style.translate).toBe('10px 0px')
    motion.update('pressed')
    expect(el.style.translate).toBe('')
    expect(el.style.scale).toBe('0.96')
    motion.update('yielding')
    expect(el.style.scale).toBe('0.97')
    motion.update('rest')
    expect(el.style.scale).toBe('')
    motion.update('blocked')
    motion.destroy()
    expect(el.style.translate).toBe('')
    el.remove()
  })

  it('leans toward the inline end, mirrored in a right-to-left page, and the other way with leanToward', () => {
    const wrap = document.createElement('div')
    const el = document.createElement('div')
    el.style.direction = 'rtl'
    wrap.append(el)
    document.body.append(wrap)
    const rtl = applyStateMotion(el, 'blocked')
    expect(el.style.translate).toBe('-10px 0px')
    rtl.destroy()
    const start = applyStateMotion(el, 'blocked', { leanToward: 'start' })
    expect(el.style.translate).toBe('10px 0px')
    start.destroy()
    wrap.remove()
  })

  it('honours a lean override', () => {
    const el = document.createElement('div')
    document.body.append(el)
    const motion = applyStateMotion(el, 'blocked', { lean: 4 })
    expect(el.style.translate).toBe('4px 0px')
    motion.destroy()
    el.remove()
  })

  it('a settled element lands at scale 1 (no overshoot where nothing animates)', async () => {
    const el = document.createElement('div')
    document.body.append(el)
    const motion = applyStateMotion(el, 'rest')
    motion.update('settled')
    await motion.finished()
    expect(el.style.scale).toBe('')
    motion.destroy()
    el.remove()
  })
})

describe('focusShowsRing (the base ring for a host whose focus is inside it)', () => {
  const fake = (hostMatches: boolean | 'throws', inner?: { matches: boolean }) => {
    const host = document.createElement('div')
    ;(host as { matches: (s: string) => boolean }).matches = () => {
      if (hostMatches === 'throws') throw new SyntaxError('no :focus-visible')
      return hostMatches
    }
    const target = document.createElement('input')
    ;(target as { matches: (s: string) => boolean }).matches = () => inner?.matches ?? false
    const event = { composedPath: () => [target, host] } as unknown as Event
    return { host, event }
  }

  it('shows for a host that is itself focus-visible', () => {
    const { host, event } = fake(true, { matches: false })
    expect(focusShowsRing(host, event)).toBe(true)
  })

  it('shows when the inner control that took focus is focus-visible, though the host is not', () => {
    const { host, event } = fake(false, { matches: true })
    expect(focusShowsRing(host, event)).toBe(true)
  })

  it('stays hidden when neither the host nor the inner control is focus-visible (a mouse press on a button)', () => {
    const { host, event } = fake(false, { matches: false })
    expect(focusShowsRing(host, event)).toBe(false)
  })

  it('counts any focus where :focus-visible is not supported', () => {
    const { host, event } = fake('throws')
    expect(focusShowsRing(host, event)).toBe(true)
  })

  it('a host that is the event target decides alone', () => {
    const host = document.createElement('div')
    ;(host as { matches: (s: string) => boolean }).matches = () => false
    const event = { composedPath: () => [host] } as unknown as Event
    expect(focusShowsRing(host, event)).toBe(false)
  })
})
