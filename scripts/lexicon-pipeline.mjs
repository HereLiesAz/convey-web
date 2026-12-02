// The lexicon data pipeline: raw Princeton WordNet 3.0 + VerbNet 3.3 -> the two blobs under
// src/kinetic/data/. Pure functions over directories so the CLI (generate-lexicon-data.mjs)
// and the parity check (lexicon-parity.mjs) share one implementation.
//
// WordNet data/index files open with a licence header whose lines are indented; real records
// never start with whitespace, so every reader skips lines matching /^\s/ -- keeping them
// produced an empty-offset synset and an empty lemma in earlier output.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Matches ConveyVerbClass's declared enum order (Body..Weather) -- ##SYN lines encode the
// domain as an index into this array, and src/kinetic/verb.ts decodes it positionally.
export const VERB_DOMAINS = [
  'Body', 'Change', 'Cognition', 'Communication', 'Competition', 'Consumption', 'Contact',
  'Creation', 'Emotion', 'Motion', 'Perception', 'Possession', 'Social', 'Stative', 'Weather',
]
// WordNet's verb lexicographer files are numbered 29-43 (see lexnames), in that order.
export const VERB_LEXFILE_BASE = 29

// Must match REFINEMENT_BY_CODE in src/kinetic/verb.ts.
export const REFINEMENTS = [
  'PurePath', 'MannerAgent', 'SubtleBody', 'StateMetaphor', 'Contact', 'Punctual', 'Scalar',
  'Emotion', 'Perception',
]

const PERSON_OFFSET = '00007846'
const ANIMAL_OFFSET = '00015388'
const NOUN_SUBSTANCE_LEXFILE = 27 // "noun.substance" per lexnames

/** Records only: blank lines and WordNet's indented licence-header lines are dropped. */
function readRecords(path) {
  return readFileSync(path, 'utf8').split('\n').filter((l) => l.length > 0 && !/^\s/.test(l))
}

// data.verb / data.noun: synset_offset lex_filenum pos w_cnt word lex_id [...] p_cnt [ptr...]
// [frames...] | gloss. We need the offset, lex_filenum, '@'/'@i' pointers (hypernyms, nouns)
// and the gloss.
function parseDataLine(line) {
  const barIdx = line.indexOf(' | ')
  const gloss = barIdx >= 0 ? line.slice(barIdx + 3).trim() : ''
  const head = barIdx >= 0 ? line.slice(0, barIdx) : line
  const fields = head.split(/\s+/)
  const offset = fields[0]
  const lexFilenum = Number.parseInt(fields[1], 10)
  const wCnt = Number.parseInt(fields[3], 16)
  let idx = 4 + wCnt * 2
  const pCnt = Number.parseInt(fields[idx], 10)
  idx += 1
  const hypernyms = []
  for (let i = 0; i < pCnt; i++) {
    const symbol = fields[idx]
    const targetOffset = fields[idx + 1]
    if (symbol === '@' || symbol === '@i') hypernyms.push(targetOffset)
    idx += 4
  }
  return { offset, lexFilenum, hypernyms, gloss }
}

// index.verb / index.noun: lemma pos synset_cnt p_cnt [ptr_symbol...] sense_cnt tagsense_cnt offset...
function parseIndexLine(line) {
  const fields = line.split(/\s+/)
  const lemma = fields[0].replace(/_/g, ' ')
  const synsetCnt = Number.parseInt(fields[2], 10)
  const pCnt = Number.parseInt(fields[3], 10)
  const offsetsStart = 4 + pCnt + 2
  return { lemma, offsets: fields.slice(offsetsStart, offsetsStart + synsetCnt) }
}

// verb.exc / noun.exc: inflected base [base...]. The first base is the canonical one; the
// runtime stores one base per inflected form.
function parseExcFile(path) {
  const map = new Map()
  for (const line of readRecords(path)) {
    const [inflected, base] = line.split(/\s+/)
    if (inflected && base) map.set(inflected.replace(/_/g, ' '), base.replace(/_/g, ' '))
  }
  return map
}

// index.sense: sense_key offset sense_number tag_cnt
function buildSenseKeyIndex(wordnetDir) {
  const map = new Map()
  for (const line of readRecords(join(wordnetDir, 'index.sense'))) {
    const spaceIdx = line.indexOf(' ')
    map.set(line.slice(0, spaceIdx), line.slice(spaceIdx + 1).trim().split(/\s+/)[0])
  }
  return map
}

// ── VerbNet ──────────────────────────────────────────────────────────────────────────────

/**
 * Levin chapter numbers -> refinement. A (sub)class matches when its numeric id part equals
 * the key or continues it past a '.' or '-' boundary ("51.3" claims roll-51.3.1 and
 * run-51.3.2-1 but not 51.30). Keyed by number rather than class name so every subclass of a
 * chapter is covered without listing it.
 */
export const LEVIN_REFINEMENTS = [
  ['51.1', 'PurePath'], // escape
  ['51.2', 'PurePath'], // leave
  ['51.3', 'MannerAgent'], // roll, run
  ['51.5', 'MannerAgent'], // waltz
  ['40.6', 'SubtleBody'], // body_internal_states
  ['49.1', 'SubtleBody'], // body_internal_motion
  ['40.1.1', 'SubtleBody'], // hiccup
  ['40.1.2', 'SubtleBody'], // breathe
  ['45.3', 'StateMetaphor'], // cooking
  ['45.1', 'Punctual'], // break
  ['45.6', 'Scalar'], // calibratable_cos
  ['45.4', 'Scalar'], // other_cos
  ['18', 'Contact'], // hit, swat, spank, bump: contact by impact
  ['19', 'Contact'], // poke
]

function levinNumber(classId) {
  return classId.slice(classId.indexOf('-') + 1)
}

function refinementForId(classId) {
  const num = levinNumber(classId)
  for (const [key, refinement] of LEVIN_REFINEMENTS) {
    if (num === key || num.startsWith(`${key}.`) || num.startsWith(`${key}-`)) return refinement
  }
  return null
}

/**
 * Predicate fallback, first match wins, for a class no Levin number claims. VerbNet's
 * `contact` and `exert_force` predicates only co-occur in push/throw/compel/put classes,
 * which belong to no refinement here, so the rule rarely fires; it is kept because it is the
 * rule the sibling library documents.
 */
function refinementForPreds(preds) {
  if (preds.has('degradation_material_integrity')) return 'Punctual'
  if (preds.has('emotional_state')) return 'Emotion'
  if (preds.has('perceive')) return 'Perception'
  if (preds.has('contact') && preds.has('exert_force')) return 'Contact'
  return null
}

/**
 * Parses one VerbNet class file into a tree of { id, members, preds, kids }. A tiny tag
 * scanner rather than an XML dependency: only VNCLASS/VNSUBCLASS nesting, MEMBER@wn and
 * PRED@value matter. A PRED is attributed to the innermost class that is open at that point.
 */
export function parseVerbNetClass(xml) {
  const tagRe = /<(\/?)(VNCLASS|VNSUBCLASS|MEMBER|PRED)\b([^>]*?)(\/?)>/g
  const root = { kids: [] }
  const stack = [root]
  let m
  while ((m = tagRe.exec(xml))) {
    const [, closing, tag, rest] = m
    const top = stack[stack.length - 1]
    if (tag === 'VNCLASS' || tag === 'VNSUBCLASS') {
      if (closing) {
        stack.pop()
      } else {
        const id = /\bID="([^"]*)"/.exec(rest)?.[1] ?? ''
        const node = { id, members: [], preds: [], kids: [] }
        top.kids.push(node)
        stack.push(node)
      }
    } else if (!closing && tag === 'MEMBER') {
      top.members.push(/\bwn="([^"]*)"/.exec(rest)?.[1] ?? '')
    } else if (!closing && tag === 'PRED') {
      const value = /\bvalue="([^"]*)"/.exec(rest)?.[1]
      if (value) top.preds.push(value)
    }
  }
  return root.kids[0]
}

/**
 * offset -> refinement. Every VerbNet class and subclass is classified on its own; a
 * subclass inherits its ancestors' predicates (VerbNet subclasses inherit the parent's frames)
 * but contributes only its own members. When several classes claim one WordNet sense, the
 * class whose id sorts last by UTF-16 code unit wins -- an arbitrary but fixed rule, chosen
 * because it reproduces the sibling library's data for 1494 of its 1502 refined senses (see
 * lexicon-parity.mjs); filesystem order is never consulted.
 */
export function loadVerbNetRefinements(verbnetDir, senseKeyIndex) {
  const claims = [] // { id, refinement, offsets }
  const visit = (node, inheritedPreds) => {
    const preds = new Set([...inheritedPreds, ...node.preds])
    const refinement = refinementForId(node.id) ?? refinementForPreds(preds)
    if (refinement) {
      const offsets = []
      for (const wnField of node.members) {
        for (const senseKey of wnField.split(/\s+/)) {
          if (!senseKey) continue
          const offset = senseKeyIndex.get(senseKey.includes('::') ? senseKey : `${senseKey}::`)
          if (offset) offsets.push(offset)
        }
      }
      claims.push({ id: node.id, refinement, offsets })
    }
    for (const kid of node.kids) visit(kid, preds)
  }
  for (const file of readdirSync(verbnetDir).filter((f) => f.endsWith('.xml'))) {
    visit(parseVerbNetClass(readFileSync(join(verbnetDir, file), 'utf8')), new Set())
  }
  claims.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const refinementByOffset = new Map()
  for (const { refinement, offsets } of claims) {
    for (const offset of offsets) refinementByOffset.set(offset, refinement)
  }
  return refinementByOffset
}

// ── Verb data ────────────────────────────────────────────────────────────────────────────
export function generateVerbData(wordnetDir, verbnetDir) {
  const synsets = new Map()
  for (const line of readRecords(join(wordnetDir, 'data.verb'))) {
    const { offset, lexFilenum, gloss } = parseDataLine(line)
    const domainIndex = lexFilenum - VERB_LEXFILE_BASE
    if (domainIndex < 0 || domainIndex >= VERB_DOMAINS.length) continue
    synsets.set(offset, { domainIndex, gloss: gloss.replace(/"/g, "'") })
  }

  const lemmas = new Map()
  for (const line of readRecords(join(wordnetDir, 'index.verb'))) {
    const { lemma, offsets } = parseIndexLine(line)
    lemmas.set(lemma, offsets)
  }

  const exceptions = parseExcFile(join(wordnetDir, 'verb.exc'))
  const refinementByOffset = loadVerbNetRefinements(verbnetDir, buildSenseKeyIndex(wordnetDir))

  const lines = ['##SYN']
  for (const [offset, { domainIndex, gloss }] of synsets) lines.push(`${offset}\t${domainIndex}\t${gloss}`)
  lines.push('##LEM')
  for (const [lemma, offsets] of lemmas) lines.push(`${lemma}\t${offsets.join(',')}`)
  lines.push('##EXC')
  for (const [inflected, base] of exceptions) lines.push(`${inflected}\t${base}`)
  lines.push('##REF')
  for (const offset of [...refinementByOffset.keys()].sort()) {
    const code = REFINEMENTS.indexOf(refinementByOffset.get(offset))
    if (code >= 0) lines.push(`${offset}\t${code}`)
  }
  return { blob: lines.join('\n'), synsetCount: synsets.size, lemmaCount: lemmas.size, refCount: refinementByOffset.size }
}

// ── Noun data ────────────────────────────────────────────────────────────────────────────
export function generateNounData(wordnetDir) {
  const raw = new Map()
  for (const line of readRecords(join(wordnetDir, 'data.noun'))) {
    const { offset, lexFilenum, hypernyms, gloss } = parseDataLine(line)
    raw.set(offset, { lexFilenum, hypernyms, gloss: gloss.replace(/"/g, "'") })
  }

  // Animacy: a memoised hypernym-chain walk to person.n.01 / animal.n.01.
  const animacyCache = new Map()
  function isAnimate(offset, seen = new Set()) {
    if (animacyCache.has(offset)) return animacyCache.get(offset)
    if (offset === PERSON_OFFSET || offset === ANIMAL_OFFSET) {
      animacyCache.set(offset, true)
      return true
    }
    if (seen.has(offset)) return false
    seen.add(offset)
    const entry = raw.get(offset)
    if (!entry) return false
    for (const parent of entry.hypernyms) {
      if (isAnimate(parent, seen)) {
        animacyCache.set(offset, true)
        return true
      }
    }
    animacyCache.set(offset, false)
    return false
  }

  const synsets = new Map()
  for (const [offset, entry] of raw) {
    synsets.set(offset, {
      domainIndex: entry.lexFilenum,
      animate: isAnimate(offset),
      mass: entry.lexFilenum === NOUN_SUBSTANCE_LEXFILE,
      gloss: entry.gloss,
    })
  }

  const lemmas = new Map()
  for (const line of readRecords(join(wordnetDir, 'index.noun'))) {
    const { lemma, offsets } = parseIndexLine(line)
    lemmas.set(lemma, offsets)
  }
  const exceptions = parseExcFile(join(wordnetDir, 'noun.exc'))

  const lines = ['##SYN']
  for (const [offset, { domainIndex, animate, mass, gloss }] of synsets) {
    lines.push(`${offset}\t${domainIndex}\t${animate ? 1 : 0}\t${mass ? 1 : 0}\t${gloss}`)
  }
  lines.push('##LEM')
  for (const [lemma, offsets] of lemmas) lines.push(`${lemma}\t${offsets.join(',')}`)
  lines.push('##EXC')
  for (const [inflected, base] of exceptions) lines.push(`${inflected}\t${base}`)
  return { blob: lines.join('\n'), synsetCount: synsets.size, lemmaCount: lemmas.size }
}
