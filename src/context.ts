/**
 * Ambient-context lookup for custom elements: the DOM's answer to Compose's
 * `CompositionLocal`. A descendant finds the registry its nearest ancestor provided, walking up
 * through shadow roots.
 */

import { ConveyGrammar } from './grammar.js'

const SYSTEM_TAG = 'convey-system'

/** The next ancestor of `node`, crossing a shadow root to its host. */
export function composedParent(node: Element): Element | null {
  return node.parentElement ?? (node.getRootNode() as ShadowRoot | null)?.host ?? null
}

/** The nearest value `provided` holds for `el` or one of its composed ancestors. */
export function lookupProvided<T>(provided: WeakMap<Element, T>, el: Element): T | undefined {
  let node: Element | null = el
  while (node) {
    const found = provided.get(node)
    if (found !== undefined) return found
    node = composedParent(node)
  }
  return undefined
}

/** `Element.closest` that keeps climbing out of shadow roots. */
export function composedClosest(el: Element, selector: string): Element | null {
  let node: Element | null = el
  while (node) {
    if (node.matches(selector)) return node
    node = composedParent(node)
  }
  return null
}

/**
 * Runs `run` once the registries `<convey-system>` provides are available to `el`.
 *
 * When the page's HTML is parsed before the module loads, elements upgrade in definition
 * order, and a descendant such as `<convey-weight>` is defined (and connected) before
 * `<convey-system>` is: its first lookup finds nothing. In that state this waits for
 * `customElements.whenDefined('convey-system')`, which resolves after the system elements have
 * upgraded and provided their registries. In every other state it runs immediately.
 *
 * An exception from `run` after waiting is reported (`reportError`) rather than left as an unhandled
 * rejection, matching how a `connectedCallback` exception is reported.
 *
 * Returns a function that cancels the pending run; call it from `disconnectedCallback` so a
 * disconnected element does not register late.
 */
export function whenContextReady(el: Element, run: () => void): () => void {
  const pending =
    typeof customElements !== 'undefined' &&
    customElements.get(SYSTEM_TAG) === undefined &&
    composedClosest(el, SYSTEM_TAG) !== null
  if (!pending) {
    run()
    return () => {}
  }
  let cancelled = false
  void customElements.whenDefined(SYSTEM_TAG).then(() => {
    if (cancelled || !el.isConnected) return
    // A throw here would be an unhandled rejection. Report it the way the same throw is reported
    // from a connectedCallback (an `error` event on window), so a weight violation surfaces
    // through one channel whichever way the page was loaded.
    try {
      run()
    } catch (e) {
      if (typeof reportError === 'function') reportError(e)
      else setTimeout(() => {
        throw e
      })
    }
  })
  return () => {
    cancelled = true
  }
}

/**
 * The nearest ancestor `<convey-system>`'s grammar, or `ConveyGrammar.Default` if none. Lives
 * here rather than in `system.ts` so a module `system.ts` itself imports (`enter.ts`) can use
 * it without an import cycle: with the cycle, importing `enter.js` first defined
 * `<convey-system>` before `enter.ts` had evaluated, and upgrading an existing `<convey-system>`
 * then touched an uninitialised binding.
 */
export function grammarOf(el: Element): ConveyGrammar {
  const system = composedClosest(el, SYSTEM_TAG) as (Element & { grammar?: ConveyGrammar }) | null
  return system?.grammar ?? ConveyGrammar.Default
}
