#!/usr/bin/env node
// Diffs this package's lexicon blobs against the sibling `convey` (Compose Multiplatform)
// library's compiled copies, so "the same sentence classifies the same way on both platforms"
// is checked rather than asserted. Offsets are compared numerically (the Kotlin blobs drop
// WordNet's zero padding); only decoded meaning is compared, never byte layout.
//
// Usage:
//   node scripts/lexicon-parity.mjs [--kotlin <dir holding ConveyVerbData.kt, ConveyNounData.kt>]
//                                   [--json] [--update-known]
// The default directory is the sibling checkout at ../convey/convey/src/commonMain/kotlin/
// compose/conveyance/internal. Exits 1 when the diff no longer equals the reviewed list in
// test/fixtures/kotlin-parity-known.json (`--update-known` rewrites it after review).

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Plain path arithmetic instead of `new URL(..., import.meta.url)`: a test environment that
// swaps in its own URL class (jsdom) would otherwise reject the file: URL.
const HERE = dirname(fileURLToPath(import.meta.url))

export const DEFAULT_KOTLIN_DIR = resolve(
  HERE,
  '../../convey/convey/src/commonMain/kotlin/compose/conveyance/internal',
)

const REFINEMENTS = ['PurePath', 'MannerAgent', 'SubtleBody', 'StateMetaphor', 'Contact', 'Punctual', 'Scalar', 'Emotion', 'Perception']
const VERB_DOMAINS = [
  'Body', 'Change', 'Cognition', 'Communication', 'Competition', 'Consumption', 'Contact',
  'Creation', 'Emotion', 'Motion', 'Perception', 'Possession', 'Social', 'Stative', 'Weather',
]

/** Joins the raw-string chunks of a generated Kotlin data file back into the blob. */
export function kotlinBlob(source) {
  return [...source.matchAll(/"""([\s\S]*?)"""/g)].map((m) => m[1]).join('')
}

export function sections(blob) {
  const out = {}
  let current = null
  for (const line of blob.split('\n')) {
    if (line.startsWith('##')) {
      current = line.slice(2)
      out[current] = []
    } else if (line.length > 0 && current !== null) {
      out[current].push(line.split('\t'))
    }
  }
  return out
}

const num = (offset) => String(Number(offset))
// The sibling keeps WordNet's underscores in multi-word lemmas; this package stores spaces.
const key = (lemma) => lemma.replace(/_/g, ' ')

function lemmaOffsets(secs) {
  return new Map(secs.LEM.map(([lemma, offs]) => [key(lemma), offs.split(',').map(num)]))
}

function effectiveClass(synsets, refs, offset) {
  const ref = refs.get(offset)
  if (ref !== undefined) return REFINEMENTS[Number(ref)]
  const domain = synsets.get(offset)
  return domain === undefined ? 'Unclassified' : VERB_DOMAINS[Number(domain)]
}

/**
 * @param {{verb: string, noun: string}} web    this package's blobs
 * @param {{verb: string, noun: string}} kotlin the sibling's blobs
 */
export function compareLexicons(web, kotlin) {
  const wv = sections(web.verb)
  const kv = sections(kotlin.verb)
  const wsyn = new Map(wv.SYN.map(([o, d]) => [num(o), d]))
  const ksyn = new Map(kv.SYN.map(([o, d]) => [num(o), d]))
  const wref = new Map(wv.REF.map(([o, c]) => [num(o), c]))
  const kref = new Map(kv.REF.map(([o, c]) => [num(o), c]))

  const refDiffs = []
  const refOnlyKotlin = []
  const refOnlyWeb = []
  for (const [o, c] of kref) {
    if (!wref.has(o)) refOnlyKotlin.push([o, REFINEMENTS[Number(c)]])
    else if (wref.get(o) !== c) refDiffs.push([o, REFINEMENTS[Number(c)], REFINEMENTS[Number(wref.get(o))]])
  }
  for (const [o, c] of wref) if (!kref.has(o)) refOnlyWeb.push([o, REFINEMENTS[Number(c)]])

  let domainDiffs = 0
  let synsOnlyKotlin = 0
  for (const [o, d] of ksyn) {
    if (!wsyn.has(o)) synsOnlyKotlin++
    else if (wsyn.get(o) !== d) domainDiffs++
  }
  const synsOnlyWeb = [...wsyn.keys()].filter((o) => !ksyn.has(o)).length

  const wlem = lemmaOffsets(wv)
  const klem = lemmaOffsets(kv)
  let lemmaOrderDiffs = 0
  for (const [lemma, offs] of klem) {
    if (wlem.has(lemma) && wlem.get(lemma).join() !== offs.join()) lemmaOrderDiffs++
  }

  const wexc = new Map(wv.EXC.map(([a, b]) => [key(a), key(b)]))
  const kexc = new Map(kv.EXC.map(([a, b]) => [key(a), key(b)]))
  const excOnlyKotlin = [...kexc.keys()].filter((k) => !wexc.has(k)).length
  const excOnlyWeb = [...wexc.keys()].filter((k) => !kexc.has(k)).length
  const excDiffs = [...kexc].filter(([k, v]) => wexc.has(k) && wexc.get(k) !== v).length

  const wsynClass = new Map(wv.SYN.map(([o, d]) => [num(o), d]))
  const ksynClass = new Map(kv.SYN.map(([o, d]) => [num(o), d]))
  let primarySenseDiffs = 0
  let primarySenseCompared = 0
  for (const [lemma, offs] of klem) {
    if (!wlem.has(lemma)) continue
    primarySenseCompared++
    const a = effectiveClass(ksynClass, kref, offs[0])
    const b = effectiveClass(wsynClass, wref, wlem.get(lemma)[0])
    if (a !== b) primarySenseDiffs++
  }

  const wn = sections(web.noun)
  const kn = sections(kotlin.noun)
  const wnProps = new Map(wn.SYN.map(([o, , a, m]) => [num(o), `${a}/${m}`]))
  let nounPropDiffs = 0
  let nounSynsets = 0
  for (const [o, , a, m] of kn.SYN) {
    nounSynsets++
    if (wnProps.get(num(o)) !== `${a}/${m}`) nounPropDiffs++
  }
  const wnl = lemmaOffsets(wn)
  const knl = lemmaOffsets(kn)
  const nounLemmaDiffs = [...knl].filter(([k, v]) => !wnl.has(k) || wnl.get(k).join() !== v.join()).length + [...wnl.keys()].filter((k) => !knl.has(k)).length

  return {
    verb: {
      refKotlin: kref.size,
      refWeb: wref.size,
      refIdentical: kref.size - refDiffs.length - refOnlyKotlin.length,
      refDiffs,
      refOnlyKotlin,
      refOnlyWeb,
      synsetDomainDiffs: domainDiffs,
      synsetsOnlyKotlin: synsOnlyKotlin,
      synsetsOnlyWeb: synsOnlyWeb,
      lemmaOffsetOrderDiffs: lemmaOrderDiffs,
      lemmasComparedForPrimarySense: primarySenseCompared,
      primarySenseClassDiffs: primarySenseDiffs,
      excOnlyKotlin,
      excOnlyWeb,
      excDifferentBase: excDiffs,
    },
    noun: { synsetsCompared: nounSynsets, animacyOrCountabilityDiffs: nounPropDiffs, lemmaDiffs: nounLemmaDiffs },
  }
}

export function readKotlinBlobs(dir) {
  return {
    verb: kotlinBlob(readFileSync(join(dir, 'ConveyVerbData.kt'), 'utf8')),
    noun: kotlinBlob(readFileSync(join(dir, 'ConveyNounData.kt'), 'utf8')),
  }
}

export function readWebBlobs(dir = resolve(HERE, '../src/kinetic/data')) {
  return {
    verb: readFileSync(join(dir, 'verb-data.txt'), 'utf8'),
    noun: readFileSync(join(dir, 'noun-data.txt'), 'utf8'),
  }
}

const KNOWN = resolve(HERE, '../test/fixtures/kotlin-parity-known.json')

/** The reviewed, pinned diff: what the two platforms are known to disagree on. */
export function summarize(report) {
  return {
    verbRefDiffs: report.verb.refDiffs,
    verbRefOnlyKotlin: report.verb.refOnlyKotlin,
    verbRefOnlyWeb: report.verb.refOnlyWeb,
    verbPrimarySenseClassDiffs: report.verb.primarySenseClassDiffs,
    verbSynsetDomainDiffs: report.verb.synsetDomainDiffs,
    verbExcOnlyKotlin: report.verb.excOnlyKotlin,
    verbExcOnlyWeb: report.verb.excOnlyWeb,
    verbExcDifferentBase: report.verb.excDifferentBase,
    verbLemmaOffsetOrderDiffs: report.verb.lemmaOffsetOrderDiffs,
    nounAnimacyOrCountabilityDiffs: report.noun.animacyOrCountabilityDiffs,
    nounLemmaDiffs: report.noun.lemmaDiffs,
  }
}

export { KNOWN }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const flag = (name) => args.includes(name)
  const kIdx = args.indexOf('--kotlin')
  const dir = kIdx >= 0 ? args[kIdx + 1] : DEFAULT_KOTLIN_DIR
  if (!existsSync(join(dir, 'ConveyVerbData.kt'))) {
    console.error(`No Kotlin lexicon data under ${dir}. Pass --kotlin <dir>.`)
    process.exit(2)
  }
  const report = compareLexicons(readWebBlobs(), readKotlinBlobs(dir))
  const summary = summarize(report)
  if (flag('--json')) console.log(JSON.stringify(report, null, 2))
  else {
    const v = report.verb
    console.log(`Verb VerbNet refinements: kotlin ${v.refKotlin}, web ${v.refWeb}; identical ${v.refIdentical}, different code ${v.refDiffs.length}, only kotlin ${v.refOnlyKotlin.length}, only web ${v.refOnlyWeb.length}`)
    console.log(`Verb primary-sense class differs: ${v.primarySenseClassDiffs} of ${v.lemmasComparedForPrimarySense} lemmas`)
    console.log(`Verb synsets: domain diffs ${v.synsetDomainDiffs}, only kotlin ${v.synsetsOnlyKotlin}, only web ${v.synsetsOnlyWeb}; lemma offset-order diffs ${v.lemmaOffsetOrderDiffs}`)
    console.log(`Verb exceptions: only kotlin ${v.excOnlyKotlin}, only web ${v.excOnlyWeb}, different base ${v.excDifferentBase}`)
    console.log(`Noun: animacy/countability diffs ${report.noun.animacyOrCountabilityDiffs} of ${report.noun.synsetsCompared} synsets; lemma diffs ${report.noun.lemmaDiffs}`)
  }
  if (flag('--update-known')) {
    writeFileSync(KNOWN, `${JSON.stringify(summary, null, 2)}\n`)
    console.log(`Wrote ${KNOWN}`)
  } else if (existsSync(KNOWN)) {
    const pinned = JSON.parse(readFileSync(KNOWN, 'utf8'))
    if (JSON.stringify(pinned) !== JSON.stringify(summary)) {
      console.error('Parity diff differs from test/fixtures/kotlin-parity-known.json. Review, then re-run with --update-known.')
      process.exit(1)
    }
  }
}
