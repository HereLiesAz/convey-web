import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/tell.js'
import {
  TELL_DOT_INSET,
  TELL_DOT_RADIUS,
  TELL_NUDGE,
  TELL_REPLAY_DELAY_MS,
  TELL_TRAVEL_FRACTION,
  tellDecay,
  tellDescription,
  tellDirection,
  tellDotPosition,
  tellFrame,
  tellShouldTeach,
  type ConveyTellElement,
} from '../src/tell.js'
import { ConveyPracticeRegistry, decayed } from '../src/practice.js'
import type { ConveySystemElement } from '../src/system.js'
import { ConveyGrammar } from '../src/grammar.js'

// Mirrors convey's ConveyTellTest: the pure logic of the Tell.

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the numbers', () => {
  it('are convey\'s', () => {
    expect(TELL_DOT_RADIUS).toBe(14)
    expect(TELL_DOT_INSET).toBe(14)
    expect(TELL_NUDGE).toBe(26)
    expect(TELL_REPLAY_DELAY_MS).toBe(900)
    expect(TELL_TRAVEL_FRACTION).toBe(0.667)
  })
})

describe('tellFrame', () => {
  it('the finger appears and grows over the first 15%', () => {
    expect(tellFrame(0)).toEqual({ dotAlpha: 0, dotScale: 0.6, dotAdvance: 0, nudge: 0 })
    const half = tellFrame(0.075)
    expect(half.dotAlpha).toBeCloseTo(0.5)
    expect(half.dotScale).toBeCloseTo(0.8)
    expect(half.dotAdvance).toBe(0)
    expect(tellFrame(0.15)).toEqual({ dotAlpha: 1, dotScale: 1, dotAdvance: 0, nudge: 0 })
  })
  it('drags until 70% with the content leaning in step', () => {
    const mid = tellFrame(0.425)
    expect(mid.dotAlpha).toBe(1)
    expect(mid.dotAdvance).toBeCloseTo(0.5)
    expect(mid.nudge).toBeCloseTo(0.5)
    expect(tellFrame(0.7)).toEqual({ dotAlpha: 1, dotScale: 1, dotAdvance: 1, nudge: 1 })
  })
  it('then fades out while drifting 10% farther, and the content returns', () => {
    const late = tellFrame(0.85)
    expect(late.dotAlpha).toBeCloseTo(0.5)
    expect(late.dotAdvance).toBeCloseTo(1.05)
    expect(late.nudge).toBeCloseTo(0.5)
    const end = tellFrame(1)
    expect(end.dotAlpha).toBeCloseTo(0)
    expect(end.dotAdvance).toBeCloseTo(1.1)
    expect(end.nudge).toBeCloseTo(0)
  })
  it('clamps progress into 0..1', () => {
    expect(tellFrame(-3)).toEqual(tellFrame(0))
    expect(tellFrame(7)).toEqual(tellFrame(1))
  })
})

describe('tellDecay', () => {
  it('is rate^count and 0 from silenceAfter on', () => {
    expect(tellDecay(0)).toBe(1)
    expect(tellDecay(1)).toBeCloseTo(0.75)
    expect(tellDecay(2)).toBeCloseTo(0.5625)
    expect(tellDecay(3)).toBe(0)
    expect(tellDecay(10)).toBe(0)
    expect(tellDecay(1, 0.5, 5)).toBe(0.5)
    expect(tellDecay(-2)).toBe(1)
    expect(tellDecay(0, 1, 0)).toBe(0)
  })
  it('rejects a rate outside (0, 1]', () => {
    expect(() => tellDecay(0, 0)).toThrow(RangeError)
    expect(() => tellDecay(0, 1.5)).toThrow(RangeError)
    expect(() => tellDecay(0, Number.NaN)).toThrow(RangeError)
    expect(() => tellDecay(0, 1)).not.toThrow()
  })
  it('shortens the tell spec by `decayed`: 1400, 1050, 787 ms', () => {
    const spec = ConveyGrammar.Default.get('tell')
    const durations = [0, 1, 2].map((n) => (decayed(spec, tellDecay(n)) as { durationMillis: number }).durationMillis)
    expect(durations).toEqual([1400, 1050, 787])
  })
})

describe('tellShouldTeach', () => {
  it('only in a state that accepts the act and is not mid-press, and fewer than silenceAfter uses, not snapped', () => {
    for (const s of ['rest', 'focused', 'selected'] as const) expect(tellShouldTeach(s, 0, 3, false), s).toBe(true)
    for (const s of ['pressed', 'blocked', 'yielding', 'settled', 'refused', 'residue'] as const) {
      expect(tellShouldTeach(s, 0, 3, false), s).toBe(false)
    }
    expect(tellShouldTeach('rest', 2, 3, false)).toBe(true)
    expect(tellShouldTeach('rest', 3, 3, false)).toBe(false)
    expect(tellShouldTeach('rest', 0, 0, false)).toBe(false)
    expect(tellShouldTeach('rest', 0, 3, true)).toBe(false)
  })
})

describe('tellDirection', () => {
  it('end and start flip in right-to-left layouts, down and up do not', () => {
    expect(tellDirection('swipe-end', false)).toEqual([1, 0])
    expect(tellDirection('swipe-end', true)).toEqual([-1, 0])
    expect(tellDirection('swipe-start', false)).toEqual([-1, 0])
    expect(tellDirection('swipe-start', true)).toEqual([1, 0])
    expect(tellDirection('swipe-down', true)).toEqual([0, 1])
    expect(tellDirection('swipe-up', false)).toEqual([0, -1])
  })
})

describe('tellDotPosition', () => {
  it('starts inset from the edge the gesture leaves from, centred across, and travels two thirds', () => {
    expect(tellDotPosition(300, 100, 1, 0, 0, 28)).toEqual([28, 50])
    const [x, y] = tellDotPosition(300, 100, 1, 0, 1, 28)
    expect(x).toBeCloseTo(28 + 0.667 * 300)
    expect(y).toBe(50)
    expect(tellDotPosition(300, 100, -1, 0, 0, 28)).toEqual([272, 50])
    const [lx] = tellDotPosition(300, 100, -1, 0, 1, 28)
    expect(lx).toBeCloseTo(272 - 0.667 * 300)
    expect(tellDotPosition(300, 100, 0, 1, 0, 28)).toEqual([150, 28])
    const [, uy] = tellDotPosition(300, 100, 0, -1, 0.5, 28)
    expect(uy).toBeCloseTo(72 - 0.5 * 0.667 * 100)
  })
})

describe('tellDescription', () => {
  const labels = { rest: 'Swipe to archive', blocked: 'Nothing to archive', refused: 'Already archived' }
  it('is the hint while teaching, the reason when blocked or refused, otherwise null', () => {
    expect(tellDescription('rest', true, labels)).toBe('Swipe to archive')
    expect(tellDescription('rest', false, labels)).toBeNull()
    expect(tellDescription('selected', true, labels)).toBe('Swipe to archive')
    expect(tellDescription('blocked', false, labels)).toBe('Nothing to archive')
    expect(tellDescription('refused', false, labels)).toBe('Already archived')
    expect(tellDescription('refused', false, { blocked: 'Nothing to archive' })).toBe('Nothing to archive')
    expect(tellDescription('yielding', true, labels)).toBeNull()
    expect(tellDescription('settled', true, labels)).toBeNull()
    expect(tellDescription('blocked', false, {})).toBeNull()
  })
})

describe('<convey-tell>', () => {
  it('counts uses in the surface\'s practice registry and shares a count between equal keys', () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-tell id="a" practice-key="swipe">x</convey-tell>
        <convey-tell id="b" practice-key="swipe">y</convey-tell>
        <convey-tell id="c">z</convey-tell>
      </convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const [a, b, c] = ['a', 'b', 'c'].map((id) => document.getElementById(id) as ConveyTellElement)
    expect(a!.registry).toBe(system.practiceRegistry)
    a!.used()
    expect(system.practiceRegistry.operationCount('swipe')).toBe(1)
    expect(b!.count).toBe(1)
    expect(c!.count).toBe(0)
    c!.used()
    expect(system.practiceRegistry.operationCount(c)).toBe(1)
  })

  it('takes a registry property and an event from inside as one genuine use', () => {
    document.body.innerHTML = '<convey-tell practice-key="k"><button>x</button></convey-tell>'
    const tell = document.querySelector('convey-tell') as ConveyTellElement
    const registry = new ConveyPracticeRegistry()
    tell.registry = registry
    tell.querySelector('button')!.dispatchEvent(new CustomEvent('convey-tell-used', { bubbles: true }))
    expect(registry.operationCount('k')).toBe(1)
    registry.seed('k', 5)
    expect(tell.count).toBe(5)
  })

  it('publishes the hint while teaching and nothing once silenced; the reason while blocked', () => {
    document.body.innerHTML = `<convey-tell practice-key="d" labels='{"rest":"Swipe to archive","blocked":"Nothing to archive"}'>x</convey-tell>`
    const tell = document.querySelector('convey-tell') as ConveyTellElement
    tell.registry = new ConveyPracticeRegistry()
    // jsdom has no matchMedia: motion is at `full`, so the tell is due.
    expect(tell.teaching).toBe(true)
    expect(tell.getAttribute('aria-description')).toBe('Swipe to archive')
    tell.state = 'blocked'
    expect(tell.getAttribute('aria-description')).toBe('Nothing to archive')
    tell.state = 'rest'
    tell.registry.seed('d', 3)
    tell.used()
    expect(tell.teaching).toBe(false)
    expect(tell.hasAttribute('aria-description')).toBe(false)
  })

  it('throws for a decay-rate outside (0, 1]', () => {
    const errors: unknown[] = []
    const onError = (e: ErrorEvent): void => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    document.body.innerHTML = '<convey-tell decay-rate="1.5">x</convey-tell>'
    window.removeEventListener('error', onError)
    expect(errors[0]).toBeInstanceOf(RangeError)
  })

  it('reads gesture, repeat-count and silence-after with convey\'s defaults', () => {
    document.body.innerHTML = '<convey-tell>x</convey-tell>'
    const tell = document.querySelector('convey-tell') as ConveyTellElement
    expect(tell.gesture).toBe('swipe-end')
    expect(tell.repeatCount).toBe(2)
    expect(tell.decayRate).toBe(0.75)
    expect(tell.silenceAfter).toBe(3)
    tell.setAttribute('gesture', 'bogus')
    expect(tell.gesture).toBe('swipe-end')
    tell.setAttribute('gesture', 'swipe-up')
    expect(tell.gesture).toBe('swipe-up')
  })

  it('does not set a pulse going without animation support', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-tell>x</convey-tell>'
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow()
    vi.useRealTimers()
  })
})
