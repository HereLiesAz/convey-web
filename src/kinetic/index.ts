/**
 * The kinetic-typography subsystem -- a WordNet+VerbNet-backed natural-language layer that
 * drives verb/noun-aware kinetic typography and physics. Separate entry point
 * (`@hereliesaz/convey-web/kinetic`) from the rest of the package: its data assets
 * (~1.5MB verb, ~10MB noun, both WordNet-derived) are opt-in, not part of the main bundle.
 *
 * See `data/README.md` for what the data is and how it was generated, and
 * `THIRD_PARTY_NOTICES.md` for its licence (Princeton WordNet 3.0 -- redistribution requires
 * carrying that notice, which the package and the demo site both do; VerbNet 3.3 is a
 * build-time-only input, never redistributed as raw data).
 *
 * The components load the data themselves: `<convey-body>` on connect (or `load="visible"` /
 * `load="manual"`), and the others re-render when it arrives from anywhere. To load it
 * yourself, call `loadConveyLexicons()` (both lexicons; a failure rejects and is not
 * remembered, so calling again retries) or `loadConveyVerbData()`/`loadConveyNounData()`.
 * `classify`/`lemmatize` throw until their data has loaded. `lexiconsLoaded()` and
 * `subscribeLexicons()` report progress.
 *
 * Every element here honours `ConveyMotionPolicy` (so `prefers-reduced-motion`) and a
 * per-element `motion="off"`.
 */

export { loadConveyLexicons, lexiconsLoaded, subscribeLexicons } from './lexicons.js'

// The same instance the main entry point's components read (the build shares one chunk), so a
// page that only imports this entry can still pause or economise every animated element.
export { ConveyMotionPolicy } from '../tokens/motion.js'

export {
  ConveyVerbLexicon,
  loadConveyVerbData,
  classify as classifyVerb,
  lemmatize as lemmatizeVerb,
  topographicalCategory,
  isDescent,
  toEventTimeline,
  toConveyLife,
} from './verb.js'
export { verbSenses } from './verb.js'
export type { ConveyVerbClass, ConveyTopographicalCategory, ConveyVerbEventTimeline, ConveyVerbSense } from './verb.js'

export { conveyVerbResolver, nearestKnownVerb } from './summons-resolver.js'

export {
  ConveyNounLexicon,
  loadConveyNounData,
  classify as classifyNoun,
  lemmatize as lemmatizeNoun,
} from './noun.js'
export type { ConveyNounAnimacy, ConveyNounCountability, ConveyNounProperties } from './noun.js'

export {
  Vec2,
  attraction,
  repulsion,
  hasCollided,
  ConveyRigidBody,
  ConveySpringMassBody,
  ConveyGaitOscillator,
} from './force-dynamics.js'

export { ConveyKineticTextElement, ConveyKineticSentenceElement } from './kinetic-text.js'
export { ConveySvoSceneElement, parseSvoHeuristic } from './svo-scene.js'
export type { ConveySvoParts } from './svo-scene.js'

export { ConveyBodyElement, ConveyBodyClassifier } from './body.js'
export type { ConveyBodyRole, ConveyBodyLine, ConveyBodyWordClassification } from './body.js'

// Parity group C5: importing this entry wires <convey-topographical-layout>'s `auto` mode to the
// verb lexicon. A named export, not a bare import: the package's `sideEffects` list would let the
// library build drop a module that nothing uses.
export { topographicalLayoutWired } from './topographical.js'
