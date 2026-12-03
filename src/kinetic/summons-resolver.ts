import type { ConveySummonsResolver } from '../summons.js'
import { lemmatize, loadConveyVerbData, verbSenses } from './verb.js'
import { wordsOf } from './text.js'

/**
 * WordNet resolution for `<convey-summons>`: a word the page does not know, resolved to the
 * nearest verb it does. Lives in the kinetic entry point because it needs the verb lexicon, which
 * the main bundle never loads (`<convey-summons>` only takes a resolver it is given).
 *
 * Nearness, strongest first, ties to the earlier sense and then to the earlier `known` term:
 *
 * 1. **Synonym**: `word` and a known verb share a WordNet synset ("erase" and "delete", "mail" and
 *    "send", "modify" and "change").
 * 2. **Gloss**: one names the other in a gloss ("trash" is glossed "dispose of"; a known "dispose"
 *    would be found).
 *
 * Nothing else: two verbs in the same lexicographer domain are not near enough to be the same
 * act, and a resolver that guesses is worse than one that finds nothing (the summons then says
 * no act matches).
 */

/**
 * The `known` term nearest to `word` by the rules above, or `null`. Requires the verb data to be
 * loaded (`loadConveyVerbData()`); throws otherwise, like the lexicon itself.
 */
export function nearestKnownVerb(word: string, known: readonly string[]): string | null {
  const senses = verbSenses(word)
  if (senses.length === 0) return null
  const lemma = lemmatize(word)!
  const offsets = senses.map((s) => s.offset)
  let best: string | null = null
  let bestScore = 0
  for (const term of known) {
    if (term.length < 2) continue
    const termLemma = lemmatize(term)
    if (termLemma === null) continue
    if (termLemma === lemma) return term
    const termSenses = verbSenses(term)
    let score = 0
    termSenses.forEach((t, j) => {
      const i = offsets.indexOf(t.offset)
      if (i >= 0) score = Math.max(score, 3000 - i * 10 - j)
      if (wordsOf(t.gloss).includes(lemma)) score = Math.max(score, 1000 - j)
    })
    senses.forEach((s, i) => {
      if (wordsOf(s.gloss).includes(termLemma)) score = Math.max(score, 2000 - i * 10)
    })
    if (score > bestScore) {
      bestScore = score
      best = term
    }
  }
  return best
}

/**
 * A `ConveySummonsResolver` over WordNet: loads the verb data on first use, then answers with
 * `nearestKnownVerb`. A failed load resolves to `null` (and is retried on the next word).
 *
 * ```ts
 * import { conveyVerbResolver } from '@hereliesaz/convey-web/kinetic'
 * summons.resolver = conveyVerbResolver
 * ```
 */
export const conveyVerbResolver: ConveySummonsResolver = async (word, known) => {
  try {
    await loadConveyVerbData()
  } catch {
    return null
  }
  return nearestKnownVerb(word, known)
}
