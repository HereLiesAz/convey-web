import { lookupProvided } from './context.js'
import type { ConveyAct } from './act.js'

/**
 * The Acts a surface offers, and where each one lives: every connected `<convey-offer>` with an
 * `act` registers itself here (the element and its act), into the registry its nearest
 * `<convey-system>` provides. `<convey-summons>` reads it, so the list of things a person can do
 * on a page is derived from the page itself, never typed out a second time as a command list
 * (`foundation.derive`).
 *
 * In-memory and per surface, like the other registries. Entries come back in document order.
 */
export interface ConveyActEntry {
  /** The element that offers the act (a `<convey-offer>`). */
  readonly element: HTMLElement
  readonly act: ConveyAct
}

export class ConveyActRegistry {
  readonly #entries = new Map<HTMLElement, ConveyAct>()
  readonly #listeners = new Set<() => void>()

  /** Records that `element` offers `act`, replacing what it offered before. */
  register(element: HTMLElement, act: ConveyAct): void {
    if (this.#entries.get(element) === act) return
    this.#entries.set(element, act)
    this.#notify()
  }

  /** Forgets `element`. Unknown elements are ignored. */
  unregister(element: HTMLElement): void {
    if (this.#entries.delete(element)) this.#notify()
  }

  /** Every registered act with its element, in document order. */
  entries(): ConveyActEntry[] {
    const list = [...this.#entries].map(([element, act]) => ({ element, act }))
    return list.sort((a, b) => {
      if (a.element === b.element) return 0
      const position = a.element.compareDocumentPosition(b.element)
      return position & 4 /* FOLLOWING */ ? -1 : position & 2 /* PRECEDING */ ? 1 : 0
    })
  }

  get size(): number {
    return this.#entries.size
  }

  /** Calls `listener` after each change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #notify(): void {
    for (const listener of [...this.#listeners]) listener()
  }
}

const registryOfElement = new WeakMap<Element, ConveyActRegistry>()

/** Associates `registry` with `root` so descendant offers register into it. */
export function provideActRegistry(root: Element, registry: ConveyActRegistry): void {
  registryOfElement.set(root, registry)
}

/** The nearest ancestor `ConveyActRegistry` for `el`, walking up through shadow-DOM boundaries. */
export function nearestActRegistry(el: Element): ConveyActRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}
