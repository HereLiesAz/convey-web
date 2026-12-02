import { beforeAll, describe, expect, it } from 'vitest'
import { glyphUnits, lookupForm, tokenize, wordsOf } from '../src/kinetic/text.js'
import { classify as classifyVerb, lemmatize as lemmatizeVerb, loadConveyVerbData } from '../src/kinetic/verb.js'
import { classify as classifyNoun, loadConveyNounData } from '../src/kinetic/noun.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t9\tmove quickly using the legs on a path',
  '00000002\t9\ttravel in a naive manner',
  '##LEM',
  'run\t00000001',
  'say\t00000002',
  '##EXC',
  'ran\trun',
  'said\tsay',
  '##REF',
].join('\n')

const NOUN_BLOB = [
  '##SYN',
  '00000001\t18\t1\t0\tan animal that runs on four legs',
  '##LEM',
  'cheetah\t00000001',
  '##EXC',
].join('\n')

beforeAll(async () => {
  await loadConveyVerbData(VERB_BLOB)
  await loadConveyNounData(NOUN_BLOB)
})

describe('tokenizing', () => {
  it('keeps accented words whole instead of splitting at the accent', () => {
    expect(wordsOf('A naïve café, déjà vu')).toEqual(['a', 'naïve', 'café', 'déjà', 'vu'])
  })

  it('keeps inner apostrophes, straight or curly, in one word', () => {
    expect(wordsOf("don't stop, it’s fine")).toEqual(["don't", 'stop', "it's", 'fine'])
  })

  it('separates the lookup form from the rendered token', () => {
    expect(tokenize('He ran.')).toEqual([
      { text: 'He', lookup: 'He' },
      { text: 'ran.', lookup: 'ran' },
    ])
    expect(lookupForm('"said,"')).toBe('said')
    expect(tokenize('—')[0]!.lookup).toBe('')
  })

  it('normalises composed and decomposed forms to the same lookup', () => {
    expect(lookupForm('café')).toBe(lookupForm('café'))
  })
})

describe('classification ignores surrounding punctuation', () => {
  it('classifies a verb with trailing punctuation as the bare verb', () => {
    expect(classifyVerb('ran.', 'He ran.')).toBe('Motion')
    expect(classifyVerb('"said,"', 'he said')).toBe('Motion')
    expect(lemmatizeVerb('ran,')).toBe('run')
  })

  it('classifies a noun with surrounding punctuation as the bare noun', () => {
    expect(classifyNoun('(cheetah)', 'a cheetah')?.animacy).toBe('Animate')
  })
})

describe('glyphUnits', () => {
  it('never splits an emoji', () => {
    expect(glyphUnits('a🐕b')).toEqual(['a', '🐕', 'b'])
  })

  it('keeps a family emoji (joined with ZWJ) as one unit', () => {
    expect(glyphUnits('👨‍👩‍👧')).toHaveLength(1)
  })

  it('keeps a letter and its combining accent together', () => {
    expect(glyphUnits('éx')).toEqual(['é', 'x'])
  })

  it('animates a cursive word as one unit so its letters still join', () => {
    expect(glyphUnits('مرحبا')).toEqual(['مرحبا'])
    expect(glyphUnits('hi مرحبا')).toEqual(['h', 'i', ' ', 'مرحبا'])
  })

  it('keeps whitespace as units so spacing survives', () => {
    expect(glyphUnits('a b').join('')).toBe('a b')
  })
})
