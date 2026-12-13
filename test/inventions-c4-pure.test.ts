import { describe, expect, it } from 'vitest'
import {
  ConveyMarginState, marginTickLabel, marginTickText, marginNoteText, marginIsOpen, ConveyMarginJobs,
  ConveyFidelityState, fidelityLabelText, fidelityDescription, ConveyFidelityJobs,
  ConveyScopeState, scopeBlockState, ConveyScopeJobs,
  ConveyGraftState, conveyGraftRelocate, graftSeamText, graftSeamDescription, ConveyGraftJobs,
  ConveyNucleationState, conveyNucleationRadius, nucleationRingAlpha, nucleationTintAlpha, nucleationAnnouncement, ConveyNucleationJobs,
  ConveyBurnState, conveyBurnPartition, conveyBurnAnnouncement, conveyBurnStripText, ConveyBurnJobs,
  ConveyEmploymentRegistry,
} from '../src/index.js'
import type { ConveyBurnItem } from '../src/index.js'

// The numbers and sentences below are convey's, from ConveyAuthoringTest / ConveyNucleationAndBurnTest
// and the composables' own strings.

describe('ConveyMargin (pure)', () => {
  it('toggles in-place annotation per block, and closeAll closes them all', () => {
    const margin = new ConveyMarginState()
    expect(margin.isOpen('p1')).toBe(false)
    margin.toggle('p1')
    margin.toggle('p2')
    expect(margin.isOpen('p1')).toBe(true)
    expect(margin.isOpen('p2')).toBe(true)
    margin.toggle('p2')
    expect(margin.isOpen('p2')).toBe(false)
    margin.closeAll()
    expect(margin.isOpen('p1')).toBe(false)
  })

  it('says what convey says', () => {
    expect(marginTickText(3)).toBe('│ 3')
    expect(marginTickLabel(3, false)).toBe('Open 3 margin notes')
    expect(marginTickLabel(3, true)).toBe('Close 3 margin notes')
    expect(marginNoteText({ id: 'n', author: 'Ada', body: 'Cut this.' })).toBe('Ada: Cut this.')
  })

  it('a thread is open only when the state says so and there are notes', () => {
    const s = new ConveyMarginState()
    s.toggle('p1')
    expect(marginIsOpen(s, 'p1', 0)).toBe(false)
    expect(marginIsOpen(s, 'p1', 2)).toBe(true)
    expect(marginIsOpen(s, 'p2', 2)).toBe(false)
  })

  it('notifies subscribers only on a change', () => {
    const s = new ConveyMarginState()
    let n = 0
    const off = s.onChange(() => n++)
    s.closeAll()
    expect(n).toBe(0)
    s.toggle('a')
    s.closeAll()
    expect(n).toBe(2)
    off()
    s.toggle('a')
    expect(n).toBe(2)
  })
})

describe('ConveyFidelity (pure)', () => {
  it('toggles between raw and rendered, as convey does', () => {
    const f = new ConveyFidelityState(1)
    expect(f.isRaw).toBe(false)
    f.toggle()
    expect(f.isRaw).toBe(true)
    expect(f.fidelity).toBe(0)
    f.adjustTo(0.8)
    expect(f.isRaw).toBe(false)
  })

  it('raw is strictly below one half; the value clamps into 0..1', () => {
    const f = new ConveyFidelityState(0.49)
    expect(f.isRaw).toBe(true)
    f.adjustTo(0.5)
    expect(f.isRaw).toBe(false)
    f.adjustTo(7)
    expect(f.fidelity).toBe(1)
    f.adjustTo(-3)
    expect(f.fidelity).toBe(0)
    expect(new ConveyFidelityState(9).fidelity).toBe(1)
    expect(new ConveyFidelityState().fidelity).toBe(1)
  })

  it('says what convey says', () => {
    expect(fidelityLabelText(true)).toBe('Raw · tap for Rendered')
    expect(fidelityLabelText(false)).toBe('Rendered · tap for Raw')
    expect(fidelityDescription(true)).toBe('Switch to rendered view')
    expect(fidelityDescription(false)).toBe('Switch to raw view')
  })
})

describe('ConveyScope (pure)', () => {
  it('compresses every other block while one is focused, and none after clear', () => {
    const scope = new ConveyScopeState()
    expect(scope.isCompressed('b1')).toBe(false)
    scope.focus('b2')
    expect(scope.isFocused('b2')).toBe(true)
    expect(scope.isCompressed('b2')).toBe(false)
    expect(scope.isCompressed('b1')).toBe(true)
    expect(scope.isCompressed('b3')).toBe(true)
    scope.clear()
    expect(scope.focusedBlockId).toBeNull()
    expect(scope.isCompressed('b1')).toBe(false)
  })

  it('can start focused', () => {
    expect(new ConveyScopeState('b1').isFocused('b1')).toBe(true)
  })

  it('names each block the way convey does for assistive technology', () => {
    const s = new ConveyScopeState()
    expect(scopeBlockState(s, 'a')).toBe('open')
    s.focus('a')
    expect(scopeBlockState(s, 'a')).toBe('focused')
    expect(scopeBlockState(s, 'b')).toBe('landmark')
  })
})

describe('ConveyGraft (pure)', () => {
  it('relocates a block without clipboard loss (convey test)', () => {
    const graft = new ConveyGraftState<string>()
    const blocks = ['Intro', 'Body', 'Conclusion']
    graft.lift('b3', 'Conclusion', 2, 'Conclusion')
    expect(graft.isLifted).toBe(true)
    expect(graft.graftInto(blocks, 0)).toEqual(['Conclusion', 'Intro', 'Body'])
    expect(graft.isLifted).toBe(false)
    expect(blocks).toEqual(['Intro', 'Body', 'Conclusion']) // the input is never mutated
  })

  it('conveyGraftRelocate: clamps the target, ignores a bad origin, no-ops return the same list', () => {
    const items = ['a', 'b', 'c', 'd']
    expect(conveyGraftRelocate(items, 0, 3)).toEqual(['b', 'c', 'd', 'a'])
    expect(conveyGraftRelocate(items, 0, 99)).toEqual(['b', 'c', 'd', 'a'])
    expect(conveyGraftRelocate(items, 3, -5)).toEqual(['d', 'a', 'b', 'c'])
    expect(conveyGraftRelocate(items, 1, 1)).toBe(items)
    expect(conveyGraftRelocate(items, -1, 2)).toBe(items)
    expect(conveyGraftRelocate(items, 4, 2)).toBe(items)
    expect(conveyGraftRelocate([], 0, 0)).toEqual([])
  })

  it('grafting with nothing lifted returns the list as is; cancel clears the lift', () => {
    const graft = new ConveyGraftState<number>()
    const items = [1, 2, 3]
    expect(graft.graftInto(items, 1)).toBe(items)
    graft.lift('x', 'Two', 1, 2)
    expect(graft.lifted).toEqual({ id: 'x', label: 'Two', originIndex: 1, value: 2 })
    graft.cancel()
    expect(graft.isLifted).toBe(false)
    expect(graft.graftInto(items, 0)).toBe(items)
  })

  it('says what convey says', () => {
    expect(graftSeamText('Conclusion')).toBe('Place "Conclusion" here')
    expect(graftSeamDescription('Conclusion')).toBe('Graft Conclusion here')
  })
})

describe('ConveyNucleation (pure)', () => {
  it('sweeps from the seed and obeys hysteresis on exit (convey test)', () => {
    const state = new ConveyNucleationState<string>(0.65)
    expect(state.isActive).toBe(false)

    state.nucleate('Select', { x: 20, y: 30 })
    expect(state.phase).toBe('crystallizing')
    expect(state.isActive).toBe(true)

    state.finishCrystallizing()
    expect(state.phase).toBe('solid')

    expect(state.pullMelt(0.4)).toBe(false)
    expect(state.phase).toBe('melting')
    state.cancelMelt()
    expect(state.phase).toBe('solid')
    expect(state.mode).toBe('Select')

    expect(state.pullMelt(0.7)).toBe(true)
    expect(state.phase).toBe('liquid')
    expect(state.mode).toBeNull()
    expect(state.seedInRoot).toBeNull()

    expect(conveyNucleationRadius({ x: 0, y: 0 }, { left: 0, top: 0, right: 30, bottom: 40 }, 1)).toBeCloseTo(50, 2)
  })

  it('the exit commits exactly at the threshold, not before', () => {
    const s = new ConveyNucleationState<string>(0.65)
    s.nucleate('m', { x: 1, y: 1 })
    s.finishCrystallizing()
    expect(s.pullMelt(0.6499)).toBe(false)
    expect(s.pullMelt(0.65)).toBe(true)
  })

  it('pullMelt on a liquid surface does nothing; finishCrystallizing only finishes crystallizing', () => {
    const s = new ConveyNucleationState<string>()
    expect(s.pullMelt(1)).toBe(false)
    expect(s.phase).toBe('liquid')
    s.finishCrystallizing()
    expect(s.phase).toBe('liquid')
    s.nucleate('m', { x: 0, y: 0 })
    s.finishCrystallizing()
    s.finishCrystallizing()
    expect(s.phase).toBe('solid')
  })

  it('cancelMelt only acts while melting; meltImmediately always exits', () => {
    const s = new ConveyNucleationState<string>()
    s.nucleate('m', { x: 0, y: 0 })
    s.finishCrystallizing()
    s.cancelMelt()
    expect(s.phase).toBe('solid')
    s.meltImmediately()
    expect(s.phase).toBe('liquid')
    expect(s.mode).toBeNull()
  })

  it('meltThreshold must be within 0.1..1 (convey requires it)', () => {
    expect(() => new ConveyNucleationState(0.09)).toThrow(RangeError)
    expect(() => new ConveyNucleationState(1.01)).toThrow(RangeError)
    expect(() => new ConveyNucleationState(Number.NaN)).toThrow(RangeError)
    expect(new ConveyNucleationState(0.1).meltThreshold).toBe(0.1)
    expect(new ConveyNucleationState(1).meltThreshold).toBe(1)
    expect(new ConveyNucleationState().meltThreshold).toBe(0.65)
  })

  it('a fresh nucleation resets the melt progress', () => {
    const s = new ConveyNucleationState<string>()
    s.nucleate('a', { x: 0, y: 0 })
    s.finishCrystallizing()
    s.pullMelt(0.3)
    expect(s.meltProgress).toBe(0.3)
    s.nucleate('b', { x: 5, y: 5 })
    expect(s.meltProgress).toBe(0)
    expect(s.mode).toBe('b')
  })

  describe('conveyNucleationRadius', () => {
    const bounds = { left: 0, top: 0, right: 100, bottom: 50 }
    it('is 0 at or below t = 0, and scales linearly to the farthest corner', () => {
      expect(conveyNucleationRadius({ x: 10, y: 10 }, bounds, 0)).toBe(0)
      expect(conveyNucleationRadius({ x: 10, y: 10 }, bounds, -1)).toBe(0)
      const full = conveyNucleationRadius({ x: 10, y: 10 }, bounds, 1)
      expect(full).toBeCloseTo(Math.hypot(90, 40), 6)
      expect(conveyNucleationRadius({ x: 10, y: 10 }, bounds, 0.5)).toBeCloseTo(full / 2, 6)
      expect(conveyNucleationRadius({ x: 10, y: 10 }, bounds, 5)).toBeCloseTo(full, 6)
    })
    it('picks the farthest of the four corners wherever the seed is', () => {
      expect(conveyNucleationRadius({ x: 100, y: 50 }, bounds, 1)).toBeCloseTo(Math.hypot(100, 50), 6)
      expect(conveyNucleationRadius({ x: 50, y: 25 }, bounds, 1)).toBeCloseTo(Math.hypot(50, 25), 6)
      expect(conveyNucleationRadius({ x: 0, y: 50 }, bounds, 1)).toBeCloseTo(Math.hypot(100, 50), 6)
    })
  })

  it('paints with convey\'s alphas', () => {
    expect(nucleationRingAlpha(0)).toBe(1)
    expect(nucleationRingAlpha(1)).toBeCloseTo(0.4, 6)
    expect(nucleationTintAlpha(0)).toBeCloseTo(0.08, 6)
    expect(nucleationTintAlpha(1)).toBe(0)
    expect(nucleationTintAlpha(-5)).toBeCloseTo(0.08, 6)
    expect(nucleationAnnouncement('Select')).toBe('Entered Select mode')
  })
})

describe('ConveyBurn (pure)', () => {
  const items: ConveyBurnItem<string>[] = [
    { id: 'live', value: 'v1', label: 'Active Draft', lastTouchedAtMillis: 9_500 },
    { id: 'cold1', value: 'v2', label: 'Old Tab', lastTouchedAtMillis: 5_000 },
    { id: 'cold2', value: 'v3', label: 'Stale Note', lastTouchedAtMillis: 2_000 },
  ]

  it('composts cold underbrush, preserves living items and supports restore (convey test)', () => {
    const state = new ConveyBurnState<string>(1000)
    const living = state.runBurn(items, 10_000)
    expect(living.map((i) => i.id)).toEqual(['live'])
    expect(state.compostedItems.map((i) => i.id)).toEqual(['cold1', 'cold2'])
    expect(conveyBurnAnnouncement(state.compostedItems.length)).toBe('2 cold items composted. Press to restore')

    expect(state.restore('cold1')?.id).toBe('cold1')
    expect(state.compostedItems).toHaveLength(1)

    expect(state.restoreAll().map((i) => i.id)).toEqual(['cold2'])
    expect(state.compostedItems).toHaveLength(0)
  })

  it('partition boundary: exactly coldAfterMillis untouched is already cold', () => {
    const [living, cold] = conveyBurnPartition(
      [
        { id: 'a', value: 1, label: 'a', lastTouchedAtMillis: 9_001 },
        { id: 'b', value: 2, label: 'b', lastTouchedAtMillis: 9_000 },
      ],
      10_000,
      1000,
    )
    expect(living.map((i) => i.id)).toEqual(['a'])
    expect(cold.map((i) => i.id)).toEqual(['b'])
  })

  it('partition rejects a non-positive window, and so does the state', () => {
    expect(() => conveyBurnPartition(items, 0, 0)).toThrow(RangeError)
    expect(() => conveyBurnPartition(items, 0, -5)).toThrow(RangeError)
    expect(() => new ConveyBurnState(0)).toThrow(RangeError)
    expect(() => new ConveyBurnState(1000, -1)).toThrow(RangeError)
    expect(new ConveyBurnState(1000, 0).ghostWindowMillis).toBe(0)
    expect(new ConveyBurnState(1000).ghostWindowMillis).toBe(10_000)
  })

  it('burning twice never composts the same id twice', () => {
    const state = new ConveyBurnState<string>(1000)
    state.runBurn(items, 10_000)
    state.runBurn(items, 10_000)
    expect(state.compostedItems.map((i) => i.id)).toEqual(['cold1', 'cold2'])
  })

  it('restore of an unknown id is undefined; empty restoreAll and commitCompost are empty', () => {
    const state = new ConveyBurnState<string>(1000)
    expect(state.restore('nope')).toBeUndefined()
    expect(state.restoreAll()).toEqual([])
    expect(state.commitCompost()).toEqual([])
  })

  it('commitCompost returns the batch and empties the strip', () => {
    const state = new ConveyBurnState<string>(1000)
    state.runBurn(items, 10_000)
    expect(state.commitCompost().map((i) => i.id)).toEqual(['cold1', 'cold2'])
    expect(state.compostedItems).toHaveLength(0)
  })

  it('announces singular and plural, and nothing for none', () => {
    expect(conveyBurnAnnouncement(0)).toBe('')
    expect(conveyBurnAnnouncement(-1)).toBe('')
    expect(conveyBurnAnnouncement(1)).toBe('1 cold item composted. Press to restore')
    expect(conveyBurnAnnouncement(3)).toBe('3 cold items composted. Press to restore')
    expect(conveyBurnStripText(1)).toBe('1 cold item composted · Restore')
    expect(conveyBurnStripText(2)).toBe('2 cold items composted · Restore')
  })
})

describe('employment jobs (convey\'s lists)', () => {
  it('each element names at least the registry minimum, in convey\'s own sets', () => {
    expect([...ConveyMarginJobs].sort()).toEqual(['confirm', 'group', 'invite', 'locate', 'report'])
    expect([...ConveyFidelityJobs].sort()).toEqual(['confirm', 'invite', 'navigate', 'report'])
    expect([...ConveyScopeJobs].sort()).toEqual(['invite', 'locate', 'report', 'separate'])
    expect([...ConveyGraftJobs].sort()).toEqual(['confirm', 'interrupt', 'invite', 'navigate', 'receive', 'report'])
    expect([...ConveyNucleationJobs].sort()).toEqual(['confirm', 'interrupt', 'locate', 'report', 'separate'])
    expect([...ConveyBurnJobs].sort()).toEqual(['confirm', 'group', 'invite', 'receive', 'report'])
    const registry = new ConveyEmploymentRegistry()
    let n = 0
    for (const jobs of [ConveyMarginJobs, ConveyFidelityJobs, ConveyScopeJobs, ConveyGraftJobs, ConveyNucleationJobs, ConveyBurnJobs]) {
      expect(() => registry.register(n++, new Set(jobs))).not.toThrow()
    }
  })
})
