import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-expect-error plain ESM script, no declaration file
import { generateNounData, generateVerbData, parseVerbNetClass } from '../scripts/lexicon-pipeline.mjs'

const LICENCE = [
  '  1 This software and database is being provided to you, the LICENSEE, by',
  '  2 Princeton University under the following license.',
]

let root: string
let wordnet: string

function writeWordnet(): void {
  const write = (name: string, records: string[]): void =>
    writeFileSync(join(wordnet, name), [...LICENCE, ...records].join('\n') + '\n')
  write('data.verb', [
    '00000100 38 v 01 run 0 000 | move fast on foot',
    '00000200 38 v 01 jog 0 000 | run slowly',
  ])
  write('index.verb', ['run v 1 0 1 0 00000100', 'jog v 1 0 1 0 00000200'])
  write('verb.exc', ['ran run'])
  write('index.sense', ['run%2:38:00:: 00000100 1 0', 'jog%2:38:00:: 00000200 1 0'])
  write('data.noun', [
    '00007846 18 n 01 person 0 000 | a human being',
    '00015388 05 n 01 animal 0 000 | a living creature',
    '00001000 05 n 01 dog 0 001 @ 00015388 n 0000 | a domesticated canine',
    '00002000 27 n 01 water 0 000 | a clear liquid',
  ])
  write('index.noun', [
    'person n 1 0 1 0 00007846',
    'animal n 1 0 1 0 00015388',
    'dog n 1 0 1 0 00001000',
    'water n 1 0 1 0 00002000',
  ])
  write('noun.exc', ['children child'])
}

function writeVerbNet(dir: string, files: Record<string, string>): void {
  mkdirSync(dir, { recursive: true })
  for (const [name, xml] of Object.entries(files)) writeFileSync(join(dir, name), xml)
}

const classXml = (id: string, member: string): string =>
  `<VNCLASS ID="${id}"><MEMBERS><MEMBER name="x" wn="${member}"/></MEMBERS></VNCLASS>`

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'convey-pipeline-'))
  wordnet = join(root, 'wordnet')
  mkdirSync(wordnet)
  writeWordnet()
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('WordNet licence header', () => {
  it('produces no empty-offset synset and no empty lemma from the indented header lines', () => {
    writeVerbNet(join(root, 'vn'), {})
    const { blob } = generateVerbData(wordnet, join(root, 'vn')) as { blob: string }
    const syn = blob.split('##LEM')[0]!.split('\n').slice(1).filter(Boolean)
    expect(syn.map((l) => l.split('\t')[0])).toEqual(['00000100', '00000200'])
    const lem = blob.split('##LEM')[1]!.split('##EXC')[0]!.split('\n').filter(Boolean)
    expect(lem.every((l) => l.split('\t')[0] !== '')).toBe(true)
    expect(lem).toHaveLength(2)
    expect(blob.split('##EXC')[1]!.split('##REF')[0]!.split('\n').filter(Boolean)).toEqual(['ran\trun'])
  })

  it('skips the header in the noun files too', () => {
    const { blob, synsetCount, lemmaCount } = generateNounData(wordnet) as { blob: string; synsetCount: number; lemmaCount: number }
    expect(synsetCount).toBe(4)
    expect(lemmaCount).toBe(4)
    expect(blob).not.toMatch(/^\t/m)
  })
})

describe('noun properties', () => {
  it('derives animacy from the hypernym chain and mass from the substance lexfile', () => {
    const { blob } = generateNounData(wordnet) as { blob: string }
    const syn = new Map(blob.split('##LEM')[0]!.split('\n').slice(1).filter(Boolean).map((l) => [l.split('\t')[0]!, l.split('\t')]))
    expect(syn.get('00001000')![2]).toBe('1') // dog -> animal
    expect(syn.get('00002000')![3]).toBe('1') // water is a substance
    expect(syn.get('00002000')![2]).toBe('0')
    expect(syn.get('00001000')![3]).toBe('0')
  })
})

describe('VerbNet refinement override order', () => {
  const refOf = (blob: string): string[] => blob.split('##REF')[1]!.split('\n').filter(Boolean)

  it('lets the class whose id sorts last claim a sense two classes both list, whatever the file order', () => {
    const escape = classXml('escape-51.1', 'run%2:38:00') // PurePath
    const run = classXml('run-51.3.2', 'run%2:38:00') // MannerAgent
    writeVerbNet(join(root, 'vn-a'), { 'a.xml': escape, 'b.xml': run })
    writeVerbNet(join(root, 'vn-b'), { 'a.xml': run, 'b.xml': escape })
    const a = (generateVerbData(wordnet, join(root, 'vn-a')) as { blob: string }).blob
    const b = (generateVerbData(wordnet, join(root, 'vn-b')) as { blob: string }).blob
    expect(refOf(a)).toEqual(['00000100\t1']) // MannerAgent is index 1
    expect(b).toBe(a)
  })

  it('refines every subclass of a Levin chapter and nothing past the number boundary', () => {
    writeVerbNet(join(root, 'vn'), {
      'run.xml': `<VNCLASS ID="run-51.3.2"><MEMBERS/><SUBCLASSES><VNSUBCLASS ID="run-51.3.2-1"><MEMBERS><MEMBER wn="run%2:38:00"/></MEMBERS></VNSUBCLASS></SUBCLASSES></VNCLASS>`,
      'other.xml': classXml('weird-51.30', 'jog%2:38:00'),
    })
    const { blob } = generateVerbData(wordnet, join(root, 'vn')) as { blob: string }
    expect(refOf(blob)).toEqual(['00000100\t1'])
  })

  it('gives a subclass its parent predicates, so a predicate-only class still refines its members', () => {
    const xml = `<VNCLASS ID="odd-99"><MEMBERS/><FRAMES><FRAME><SEMANTICS><PRED value="emotional_state"/></SEMANTICS></FRAME></FRAMES><SUBCLASSES><VNSUBCLASS ID="odd-99-1"><MEMBERS><MEMBER wn="jog%2:38:00"/></MEMBERS></VNSUBCLASS></SUBCLASSES></VNCLASS>`
    writeVerbNet(join(root, 'vn'), { 'odd.xml': xml })
    const { blob } = generateVerbData(wordnet, join(root, 'vn')) as { blob: string }
    expect(refOf(blob)).toEqual(['00000200\t7']) // Emotion
  })
})

describe('parseVerbNetClass', () => {
  it('attributes a predicate to the innermost open class', () => {
    const tree = parseVerbNetClass(
      '<VNCLASS ID="a-1"><PRED value="outer"/><SUBCLASSES><VNSUBCLASS ID="a-1-1"><PRED value="inner"/></VNSUBCLASS></SUBCLASSES></VNCLASS>',
    ) as { preds: string[]; kids: { preds: string[] }[] }
    expect(tree.preds).toEqual(['outer'])
    expect(tree.kids[0]!.preds).toEqual(['inner'])
  })
})
