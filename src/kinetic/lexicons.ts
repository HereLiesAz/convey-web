import { loadConveyVerbData } from './verb.js'
import { loadConveyNounData } from './noun.js'

/**
 * Loads both lexicons. A failure rejects this call and is not remembered: calling again
 * fetches again, so a flaky connection is a retry away rather than a dead page.
 */
export function loadConveyLexicons(): Promise<void> {
  return Promise.all([loadConveyVerbData(), loadConveyNounData()]).then(() => undefined)
}

export { lexiconsLoaded, subscribeLexicons } from './lexicon-state.js'
