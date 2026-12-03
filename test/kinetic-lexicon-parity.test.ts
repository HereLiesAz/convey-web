import { beforeAll, describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  DEFAULT_KOTLIN_DIR,
  KNOWN,
  compareLexicons,
  kotlinBlob,
  readKotlinBlobs,
  readWebBlobs,
  sections,
  summarize,
  // @ts-expect-error plain ESM script, no declaration file
} from '../scripts/lexicon-parity.mjs'

describe('compareLexicons', () => {
  const verb = (ref: string, domain = 9): string =>
    ['##SYN', `00000100\t${domain}\tmove`, '##LEM', 'run\t00000100', '##EXC', '##REF', ref].join('\n')
  const noun = ['##SYN', '00000001\t18\t1\t0\tan animal', '##LEM', 'dog\t00000001', '##EXC'].join('\n')

  it('reports no differences for identical data', () => {
    const report = compareLexicons({ verb: verb('00000100\t1'), noun }, { verb: verb('00000100\t1'), noun })
    expect(report.verb.refDiffs).toEqual([])
    expect(report.verb.primarySenseClassDiffs).toBe(0)
  })

  it('ignores offset zero padding and underscore/space lemma spelling, which are encoding not meaning', () => {
    const web = { verb: ['##SYN', '00000100\t9\tmove', '##LEM', 'give up\t00000100', '##EXC', '##REF', '00000100\t1'].join('\n'), noun }
    const kotlin = { verb: ['##SYN', '100\t9\tmove', '##LEM', 'give_up\t100', '##EXC', '##REF', '100\t1'].join('\n'), noun }
    const report = compareLexicons(web, kotlin)
    expect(report.verb.refDiffs).toEqual([])
    expect(report.verb.lemmaOffsetOrderDiffs).toBe(0)
  })

  it('reports a refinement that differs between the two', () => {
    const report = compareLexicons({ verb: verb('00000100\t1'), noun }, { verb: verb('00000100\t0'), noun })
    expect(report.verb.refDiffs).toEqual([['100', 'PurePath', 'MannerAgent']].map(([o, k, w]) => [o, k, w]))
  })

  it('reports a sense only one side refines', () => {
    const report = compareLexicons({ verb: verb('00000100\t1'), noun }, { verb: verb(''), noun })
    expect(report.verb.refOnlyWeb).toEqual([['100', 'MannerAgent']])
  })
})

describe('kotlinBlob', () => {
  it('joins the raw-string chunks of a generated Kotlin file', () => {
    const source = 'val x = listOf("""##SYN\n1\t2\tg\n""", """##LEM\na\t1\n""")'
    expect(sections(kotlinBlob(source))).toEqual({ SYN: [['1', '2', 'g']], LEM: [['a', '1']] })
  })
})

describe.skipIf(!existsSync(join(DEFAULT_KOTLIN_DIR, 'ConveyVerbData.kt')))(
  'the shipped data against the sibling Kotlin library',
  () => {
    // Read in beforeAll, not in the suite body: vitest still evaluates the body of a skipped
    // suite, and the sibling's files are exactly what is missing when it is skipped.
    let report: ReturnType<typeof compareLexicons>
    let known: unknown
    beforeAll(() => {
      report = compareLexicons(readWebBlobs(), readKotlinBlobs(DEFAULT_KOTLIN_DIR))
      known = JSON.parse(readFileSync(KNOWN, 'utf8'))
    })

    it('differs from the sibling in exactly the reviewed list, no more and no less', () => {
      expect(summarize(report)).toEqual(known)
    })

    it('agrees on every verb synset domain, exception and lemma sense order', () => {
      expect(report.verb.synsetDomainDiffs).toBe(0)
      expect(report.verb.excOnlyKotlin).toBe(0)
      expect(report.verb.excOnlyWeb).toBe(0)
      expect(report.verb.excDifferentBase).toBe(0)
      expect(report.verb.lemmaOffsetOrderDiffs).toBe(0)
    })

    it('agrees on every noun property and lemma', () => {
      expect(report.noun.animacyOrCountabilityDiffs).toBe(0)
      expect(report.noun.lemmaDiffs).toBe(0)
    })

    it('misses none of the sibling refinements (1494 of 1502 are identical, the rest are listed)', () => {
      expect(report.verb.refOnlyKotlin).toEqual([])
      expect(report.verb.refDiffs.length).toBeLessThanOrEqual(8)
    })
  },
)
