/**
 * Text handling shared by the kinetic components and the lexicons: Unicode-aware word
 * tokenizing, the punctuation-stripped form a lexicon looks up, and glyph segmentation that
 * never cuts through an emoji, a combining sequence or a cursive word.
 */

/** Letters, combining marks and numbers, with inner apostrophes ("don't", "naïve"). */
const WORD_RE = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu
const EDGE_RE = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu

/**
 * The form a lexicon is asked about: the token without surrounding punctuation or quotes
 * ("ran." -> "ran", "\"said,\"" -> "said"), curly apostrophes folded to ASCII, NFC-normalised.
 * Case is left alone; the lexicons lower-case themselves.
 */
export function lookupForm(token: string): string {
  return token.replace(EDGE_RE, '').replace(/’/g, "'").normalize('NFC')
}

/** Lower-cased words of `text` for gloss/context overlap. Unicode-aware, so "naïve" stays one word. */
export function wordsOf(text: string): string[] {
  return (text.normalize('NFC').toLowerCase().match(WORD_RE) ?? []).map((w) => w.replace(/’/g, "'"))
}

export interface Token {
  /** The token as written, punctuation included. This is what gets rendered. */
  readonly text: string
  /** The punctuation-stripped form to classify. Empty for a token with no letters. */
  readonly lookup: string
}

/** Whitespace-delimited tokens with their lexicon lookup form. */
export function tokenize(text: string): Token[] {
  return text
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map((t) => ({ text: t, lookup: lookupForm(t) }))
}

// Scripts whose letters change shape with their neighbours. A separate element per letter
// breaks the joining (and vowel-sign placement), so these animate as whole words.
const JOINING_SCRIPT_RE = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Nko}\p{Script=Phags_Pa}]/u

let segmenter: Intl.Segmenter | undefined
function graphemes(text: string): string[] {
  if (segmenter === undefined && typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  }
  if (segmenter !== undefined) return Array.from(segmenter.segment(text), (s) => s.segment)
  return Array.from(text) // code points: still never splits a surrogate pair
}

/**
 * The units a per-glyph animation moves: grapheme clusters (so "🐕", "é" and Indic
 * conjuncts stay whole), except that a word in a joining script is one unit. Whitespace is
 * kept as its own units so spacing survives.
 */
export function glyphUnits(text: string): string[] {
  const units: string[] = []
  for (const part of text.split(/(\s+)/)) {
    if (part.length === 0) continue
    if (/^\s+$/.test(part) || !JOINING_SCRIPT_RE.test(part)) units.push(...graphemes(part))
    else units.push(part)
  }
  return units
}
