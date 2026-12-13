import { lookupProvided } from './context.js'

/**
 * The wiggle registry of a surface: one idle wiggle at a time, and a quiet gap after each, so no
 * two idle motions ever coincide or follow on each other's heels. The web port of convey's
 * `ConveyWiggleRegistry` (`ConveyWiggle.kt`).
 *
 * An element that wants to wiggle asks `tryBegin()`; it gets a turn only when nothing else is
 * wiggling and the last wiggle ended at least `quiet` ms ago. A refused element simply tries again
 * later. Whoever begins must call `end()`.
 *
 * Elements with no provider share one registry for the whole page (`sharedWiggleRegistry`), the
 * right scope for "on the screen" when there is one screen; `<convey-system>` provides its own so a
 * surface takes its own turns.
 */
export class ConveyWiggleRegistry {
  /** The quiet gap after each wiggle, in milliseconds. */
  readonly quiet: number
  #clock: () => number
  #active = false
  #lastEnd: number | undefined

  /** `quiet` is in milliseconds (default 2000); `clock` returns milliseconds (default `performance.now`). */
  constructor(quiet = 2000, clock: () => number = () => performance.now()) {
    if (!(quiet >= 0)) throw new RangeError(`ConveyWiggleRegistry: quiet must not be negative, was ${quiet}.`)
    this.quiet = quiet
    this.#clock = clock
  }

  /** Whether a wiggle is in progress right now. */
  get isWiggling(): boolean {
    return this.#active
  }

  /** Takes the turn if nothing is wiggling and the quiet gap has passed; false means not now. */
  tryBegin(): boolean {
    if (this.#active) return false
    if (this.#lastEnd !== undefined && this.#clock() - this.#lastEnd < this.quiet) return false
    this.#active = true
    return true
  }

  /** Gives the turn back and starts the quiet gap. Harmless if no turn was taken. */
  end(): void {
    if (!this.#active) return
    this.#active = false
    this.#lastEnd = this.#clock()
  }
}

/** Shortest wait between one element's wiggles, in milliseconds. */
export const CONVEY_WIGGLE_MIN_WAIT_MS = 7_000

/** Longest wait between one element's wiggles, in milliseconds. */
export const CONVEY_WIGGLE_MAX_WAIT_MS = 15_000

/** How long an element waits before its next wiggle attempt: `unit` (0..1) across the min..max span, truncated to whole ms. */
export function conveyWiggleWaitMillis(unit: number): number {
  const u = Number.isNaN(unit) ? 0 : Math.min(1, Math.max(0, unit))
  return CONVEY_WIGGLE_MIN_WAIT_MS + Math.trunc((CONVEY_WIGGLE_MAX_WAIT_MS - CONVEY_WIGGLE_MIN_WAIT_MS) * u)
}

let shared: ConveyWiggleRegistry | undefined

/** The registry every element outside a provider shares (convey's default `LocalConveyWiggleRegistry`): one per page. */
export function sharedWiggleRegistry(): ConveyWiggleRegistry {
  return (shared ??= new ConveyWiggleRegistry())
}

const registryOfElement = new WeakMap<Element, ConveyWiggleRegistry>()

/** Associates `registry` with `root` so descendant sliders take their wiggle turns in it. */
export function provideWiggleRegistry(root: Element, registry: ConveyWiggleRegistry): void {
  registryOfElement.set(root, registry)
}

/** The nearest ancestor `ConveyWiggleRegistry` for `el`, walking up through shadow-DOM boundaries. */
export function nearestWiggleRegistry(el: Element): ConveyWiggleRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}
