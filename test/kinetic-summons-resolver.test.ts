import { beforeAll, describe, expect, it } from 'vitest'
import { loadConveyVerbData, verbSenses } from '../src/kinetic/verb.js'
import { conveyVerbResolver, nearestKnownVerb } from '../src/kinetic/summons-resolver.js'

// Against the real bundled WordNet data: an unknown word resolves to the nearest verb a page
// already offers, or to nothing.
beforeAll(async () => {
  await loadConveyVerbData()
})

const known = ['destroy', 'account', 'delete', 'send', 'invoice', 'alter', 'change', 'archive', 'thread']

describe('nearestKnownVerb (WordNet)', () => {
  it('finds a synonym: a shared synset', () => {
    expect(nearestKnownVerb('erase', known)).toBe('delete')
    expect(nearestKnownVerb('mail', known)).toBe('send')
    expect(nearestKnownVerb('modify', known)).toBe('alter')
  })

  it('folds inflections first: an inflected form of a known verb is that verb', () => {
    expect(nearestKnownVerb('sending', known)).toBe('send')
    expect(nearestKnownVerb('erased', known)).toBe('delete')
  })

  it('finds a verb named in the word\'s gloss when no synonym is known', () => {
    expect(verbSenses('trash')[0]!.gloss).toMatch(/dispose/)
    expect(nearestKnownVerb('trash', ['dispose', 'send'])).toBe('dispose')
  })

  it('finds nothing rather than guessing from a shared domain', () => {
    expect(nearestKnownVerb('sing', known)).toBeNull()
    expect(nearestKnownVerb('zzznotaword', known)).toBeNull()
    expect(nearestKnownVerb('erase', ['account', 'invoice'])).toBeNull()
  })

  it('the resolver loads the data itself and answers asynchronously', async () => {
    await expect(conveyVerbResolver('erase', known)).resolves.toBe('delete')
  })
})
