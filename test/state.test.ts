import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ConveyState,
  ConveyStateController,
  ConveyStates,
  SETTLE_MILLIS,
  acceptsAct,
  conveyFieldSubmit,
  conveyInPlaceReason,
  conveyStateDescription,
  isConveyState,
  isTransient,
  labelForState,
  parseConveyLabels,
  parseConveyState,
  refuseMillis,
  yieldMaxMotion,
  yieldPeriodMillis,
} from '../src/state.js'
import { ConveyGrammar, buildConveyGrammar } from '../src/grammar.js'
import type { AnimationSpec } from '../src/tokens/motion.js'

const withMeaning = (name: string, spec: AnimationSpec): ConveyGrammar =>
  buildConveyGrammar((b) => b.meaning(name, 'test', spec))

// Mirrors convey's ConveyStateTest, ConveyFieldTest (in-place reason) and the refuse/yield helpers.

describe('the nine states', () => {
  it('are exactly the nine words, in convey\'s order', () => {
    expect(ConveyStates).toEqual(['rest', 'pressed', 'focused', 'selected', 'blocked', 'yielding', 'settled', 'refused', 'residue'])
    expect(Object.keys(ConveyState)).toEqual(['Rest', 'Pressed', 'Focused', 'Selected', 'Blocked', 'Yielding', 'Settled', 'Refused', 'Residue'])
  })

  it('isConveyState/parseConveyState accept the nine words only', () => {
    for (const s of ConveyStates) expect(isConveyState(s)).toBe(true)
    expect(isConveyState('disabled')).toBe(false)
    expect(isConveyState(undefined)).toBe(false)
    expect(parseConveyState(' Blocked ')).toBe('blocked')
    expect(parseConveyState('disabled')).toBe('rest')
    expect(parseConveyState(null)).toBe('rest')
    expect(parseConveyState('nope', 'selected')).toBe('selected')
  })

  it('only pressed, refused and settled are transient', () => {
    expect(ConveyStates.filter(isTransient)).toEqual(['pressed', 'settled', 'refused'])
  })

  it('a blocked, yielding, refused, settled or removed element does not accept the act', () => {
    for (const s of ['blocked', 'yielding', 'refused', 'settled', 'residue'] as const) expect(acceptsAct(s), s).toBe(false)
    for (const s of ['rest', 'focused', 'selected', 'pressed'] as const) expect(acceptsAct(s), s).toBe(true)
  })
})

describe('ConveyLabels', () => {
  it('falls back to rest, and refused falls back to blocked first', () => {
    const labels = { rest: 'Send', blocked: 'Needs a recipient', settled: 'Sent' }
    expect(labelForState(labels, 'rest')).toBe('Send')
    expect(labelForState(labels, 'pressed')).toBe('Send')
    expect(labelForState(labels, 'focused')).toBe('Send')
    expect(labelForState(labels, 'yielding')).toBe('Send')
    expect(labelForState(labels, 'settled')).toBe('Sent')
    expect(labelForState(labels, 'refused')).toBe('Needs a recipient')
    expect(labelForState({ ...labels, refused: 'Why not' }, 'refused')).toBe('Why not')
    expect(labelForState({}, 'rest')).toBeNull()
    expect(labelForState({ rest: 'Pick', selected: 'Picked', residue: 'Removed' }, 'selected')).toBe('Picked')
    expect(labelForState({ rest: 'Pick', selected: 'Picked', residue: 'Removed' }, 'residue')).toBe('Removed')
  })

  it('parses JSON or an object, dropping anything that is not a string label', () => {
    expect(parseConveyLabels('{"rest":"Send","blocked":"Needs a recipient","bogus":"x","settled":3}')).toEqual({
      rest: 'Send',
      blocked: 'Needs a recipient',
    })
    expect(parseConveyLabels({ yielding: 'Sending', nope: 'x' })).toEqual({ yielding: 'Sending' })
    expect(parseConveyLabels('not json')).toEqual({})
    expect(parseConveyLabels('[1]')).toEqual({})
    expect(parseConveyLabels(null)).toEqual({})
  })
})

describe('the in-place reason (convey\'s conveyInPlaceReason)', () => {
  const labels = { blocked: 'Locked while verified elsewhere.' }
  it('is the blocked label while blocked and refused, nothing else', () => {
    expect(conveyInPlaceReason('blocked', labels)).toBe('Locked while verified elsewhere.')
    expect(conveyInPlaceReason('refused', labels)).toBe('Locked while verified elsewhere.')
    expect(conveyInPlaceReason('rest', labels)).toBeNull()
    expect(conveyInPlaceReason('yielding', labels)).toBeNull()
    expect(conveyInPlaceReason('settled', labels)).toBeNull()
  })
  it('prefers the refused words and ignores missing or blank ones', () => {
    expect(conveyInPlaceReason('refused', { blocked: 'Locked.', refused: 'Needs an @.' })).toBe('Needs an @.')
    expect(conveyInPlaceReason('blocked', { blocked: 'Locked.', refused: 'Needs an @.' })).toBe('Locked.')
    expect(conveyInPlaceReason('blocked', {})).toBeNull()
    expect(conveyInPlaceReason('refused', { refused: '  ' })).toBeNull()
  })
})

describe('the state description (convey\'s conveyFieldStateDescription)', () => {
  it('a supplied label wins; the fallbacks keep an unlabelled element from being silent', () => {
    expect(conveyStateDescription('blocked', {})).toBe('locked')
    expect(conveyStateDescription('refused', {})).toBe('refused')
    expect(conveyStateDescription('yielding', {})).toBe('checking')
    expect(conveyStateDescription('settled', {})).toBe('accepted')
    expect(conveyStateDescription('blocked', { blocked: 'Needs a recipient' })).toBe('Needs a recipient')
    expect(conveyStateDescription('yielding', { yielding: 'Verifying' })).toBe('Verifying')
    expect(conveyStateDescription('settled', { settled: '  ' })).toBe('accepted')
    expect(conveyStateDescription('rest', { rest: 'x' })).toBeNull()
    expect(conveyStateDescription('selected', {})).toBeNull()
  })
})

describe('a submit', () => {
  it('refuses while blocked, is ignored while yielding, and submits otherwise', () => {
    expect(conveyFieldSubmit('blocked')).toBe('refuse')
    expect(conveyFieldSubmit('yielding')).toBe('ignore')
    for (const s of ['rest', 'focused', 'selected', 'pressed', 'refused', 'settled', 'residue'] as const) {
      expect(conveyFieldSubmit(s), s).toBe('submit')
    }
  })
})

describe('the grammar durations', () => {
  it('refuse is the tween duration (260 in the default), a snap is 0, a spring is 260', () => {
    expect(refuseMillis(ConveyGrammar.Default)).toBe(260)
    expect(refuseMillis(withMeaning('refuse', { kind: 'snap' }))).toBe(0)
    expect(refuseMillis(withMeaning('refuse', { kind: 'spring', stiffness: 300, dampingRatio: 0.8 }))).toBe(260)
    expect(refuseMillis(withMeaning('refuse', { kind: 'tween', durationMillis: 400, easing: 'linear' }))).toBe(400)
  })
  it('a grammar built before refuse/yield existed reads the default grammar\'s', () => {
    const old = buildConveyGrammar((g) => g.meaning('navigate', 'n', { kind: 'snap' }))
    expect(refuseMillis(old)).toBe(260)
    expect(yieldPeriodMillis(old)).toBe(1100)
  })
  it('yield period is the tween duration, 1100 for a snap, and a snap yield may not loop', () => {
    expect(yieldPeriodMillis(ConveyGrammar.Default)).toBe(1100)
    const snap = withMeaning('yield', { kind: 'snap' })
    expect(yieldPeriodMillis(snap)).toBe(1100)
    expect(yieldMaxMotion(snap)).toBe('rest')
    expect(yieldMaxMotion(ConveyGrammar.Default)).toBe('full')
    const fast = withMeaning('yield', { kind: 'tween', durationMillis: 0, easing: 'linear' })
    expect(yieldPeriodMillis(fast)).toBe(1)
  })
})

describe('ConveyStateController', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('refuse shows refused for the duration then returns to where it was', async () => {
    const c = new ConveyStateController('blocked', 260)
    const seen: string[] = []
    c.onChange((s) => seen.push(s))
    const done = c.refuse()
    expect(c.state).toBe('refused')
    await vi.advanceTimersByTimeAsync(259)
    expect(c.state).toBe('refused')
    await vi.advanceTimersByTimeAsync(2)
    await done
    expect(c.state).toBe('blocked')
    expect(seen).toEqual(['refused', 'blocked'])
  })

  it('refuse from an arbitrary state returns to it; from refused it goes to blocked', async () => {
    const c = new ConveyStateController('selected')
    const p = c.refuse()
    await vi.advanceTimersByTimeAsync(260)
    await p
    expect(c.state).toBe('selected')
    c.set('refused')
    const q = c.refuse()
    await vi.advanceTimersByTimeAsync(260)
    await q
    expect(c.state).toBe('blocked')
  })

  it('yieldWhile yields during the work, settles for the settle time, then rests', async () => {
    const c = new ConveyStateController('rest', 260, SETTLE_MILLIS)
    expect(SETTLE_MILLIS).toBe(500)
    let during: string | undefined
    const done = c.yieldWhile(async () => {
      during = c.state
      return true
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(during).toBe('yielding')
    expect(c.state).toBe('settled')
    await vi.advanceTimersByTimeAsync(499)
    expect(c.state).toBe('settled')
    await vi.advanceTimersByTimeAsync(2)
    expect(await done).toBe(true)
    expect(c.state).toBe('rest')
  })

  it('a false result (or a throw) refuses and ends at failedTo', async () => {
    const c = new ConveyStateController('rest', 260)
    const done = c.yieldWhile(async () => false, 'blocked')
    await vi.advanceTimersByTimeAsync(0)
    expect(c.state).toBe('refused')
    await vi.advanceTimersByTimeAsync(260)
    expect(await done).toBe(false)
    expect(c.state).toBe('blocked')

    const thrown = c.yieldWhile(async () => {
      throw new Error('nope')
    })
    await vi.advanceTimersByTimeAsync(0)
    expect(c.state).toBe('refused')
    await vi.advanceTimersByTimeAsync(260)
    expect(await thrown).toBe(false)
    expect(c.state).toBe('rest')
  })

  it('cancel leaves the state where it is', async () => {
    const c = new ConveyStateController('rest')
    const p = c.refuse()
    c.cancel()
    await vi.advanceTimersByTimeAsync(1000)
    await p
    expect(c.state).toBe('refused')
  })

  it('forGrammar takes the refuse duration from the grammar', async () => {
    const c = ConveyStateController.forGrammar(withMeaning('refuse', { kind: 'snap' }))
    expect(c.refuseMillis).toBe(0)
    expect(ConveyStateController.forGrammar(ConveyGrammar.Default).refuseMillis).toBe(260)
  })

  it('unsubscribe stops the listener', () => {
    const c = new ConveyStateController()
    const seen: string[] = []
    const off = c.onChange((s) => seen.push(s))
    c.set('blocked')
    off()
    c.set('rest')
    expect(seen).toEqual(['blocked'])
  })
})
