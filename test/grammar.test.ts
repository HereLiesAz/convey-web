import { describe, expect, it } from 'vitest'
import { buildConveyGrammar, ConveyGrammar, librarySpec } from '../src/grammar.js'
import { ConveyMotion } from '../src/tokens/motion.js'

describe('ConveyGrammar', () => {
  it("Default declares the eleven named meanings, Kotlin's eight plus refuse, yield and tell", () => {
    expect([...ConveyGrammar.Default.vocabulary].sort()).toEqual(
      ['confirm', 'delight', 'dismiss', 'error', 'load', 'morph', 'navigate', 'reveal', 'refuse', 'yield', 'tell'].sort(),
    )
  })

  it("refuse, yield and tell equal convey's Kotlin specs", () => {
    // ConveyGrammar.kt: refuse tween(260, CubicBezierEasing(0.2, 0, 0, 1)); yield tween(1100,
    // FastOutSlowInEasing); tell tween(1400, FastOutSlowInEasing). FastOutSlowIn is (0.4, 0, 0.2, 1).
    expect(ConveyGrammar.Default.get('refuse')).toEqual({ kind: 'tween', durationMillis: 260, easing: 'cubic-bezier(0.2, 0, 0, 1)' })
    expect(ConveyGrammar.Default.get('yield')).toEqual({ kind: 'tween', durationMillis: 1100, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    expect(ConveyGrammar.Default.get('tell')).toEqual({ kind: 'tween', durationMillis: 1400, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    expect(ConveyMotion.Easing.Emphasized).toBe('cubic-bezier(0.2, 0, 0, 1)')
    expect(ConveyMotion.Easing.Standard).toBe('cubic-bezier(0.4, 0, 0.2, 1)')
  })

  it('has() reports declared meanings', () => {
    expect(ConveyGrammar.Default.has('refuse')).toBe(true)
    expect(ConveyGrammar.Default.has('teleport')).toBe(false)
  })

  it('extend() adopts every existing entry and adds new ones', () => {
    const extended = ConveyGrammar.Default.extend((g) => g.meaning('reorder', 'Items swapped places.', { kind: 'snap' }))
    expect(extended.get('reorder')).toEqual({ kind: 'snap' })
    for (const meaning of ConveyGrammar.Default.vocabulary) {
      expect(extended.get(meaning)).toBe(ConveyGrammar.Default.get(meaning))
    }
    expect(ConveyGrammar.Default.has('reorder')).toBe(false)
  })

  it('extend() refuses to redeclare an existing meaning', () => {
    expect(() => ConveyGrammar.Default.extend((g) => g.meaning('refuse', 'x', { kind: 'snap' }))).toThrow(/already declared/)
  })

  it('librarySpec() reads the grammar, and falls back to the default for a grammar that omits the meaning', () => {
    const custom = buildConveyGrammar((g) => {
      g.meaning('refuse', 'slow refuse', { kind: 'tween', durationMillis: 900, easing: 'linear' })
    })
    expect(librarySpec(custom, 'refuse')).toEqual({ kind: 'tween', durationMillis: 900, easing: 'linear' })
    expect(librarySpec(custom, 'yield')).toBe(ConveyGrammar.Default.get('yield'))
    expect(librarySpec(custom, 'tell')).toBe(ConveyGrammar.Default.get('tell'))
  })

  it('get() returns the declared spec', () => {
    const spec = ConveyGrammar.Default.get('navigate')
    expect(spec.kind).toBe('spring')
  })

  it('get() throws on an unknown meaning, listing the real vocabulary', () => {
    expect(() => ConveyGrammar.Default.get('teleport')).toThrowError(/not in this grammar's vocabulary/)
  })

  it('error meaning is a snap — it does not animate', () => {
    expect(ConveyGrammar.Default.get('error')).toEqual({ kind: 'snap' })
  })

  it('Builder rejects a blank meaning', () => {
    expect(() =>
      buildConveyGrammar((g) => {
        g.meaning('', 'x', { kind: 'snap' })
      }),
    ).toThrow(/cannot be blank/)
  })

  it('Builder rejects declaring the same meaning twice', () => {
    expect(() =>
      buildConveyGrammar((g) => {
        g.meaning('navigate', 'a', { kind: 'snap' })
        g.meaning('navigate', 'b', { kind: 'snap' })
      }),
    ).toThrow(/already declared/)
  })

  it('audit() lists every meaning and warns past MAX_RECOMMENDED_MEANINGS (11)', () => {
    expect(ConveyGrammar.MAX_RECOMMENDED_MEANINGS).toBe(11)
    const report = ConveyGrammar.Default.audit()
    expect(report).toContain('navigate')
    expect(report).toContain('tell')
    expect(report).not.toContain('⚠')
    const twelve = ConveyGrammar.Default.extend((g) => g.meaning('reorder', 'x', { kind: 'snap' }))
    expect(twelve.audit()).toContain('⚠ 12 motion meanings')
  })
})
