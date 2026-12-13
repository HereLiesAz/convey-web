import { setTopographicalResolver } from '../topographical-layout.js'
import { topographicalCategory } from './verb.js'
import { subscribeLexicons } from './lexicon-state.js'

/*
 * Wires `<convey-topographical-layout>`'s `auto` mode to the verb lexicon. The main entry point
 * carries no lexicon, so the element asks a resolver; importing the kinetic entry point installs
 * this one (it throws until `loadConveyVerbData()` has loaded, which the element reads as "no
 * category yet" and retries when `subscribeLexicons` reports a load).
 */
setTopographicalResolver(topographicalCategory, subscribeLexicons)

/** True once the resolver is installed; exported so the kinetic entry point keeps this module. */
export const topographicalLayoutWired = true
