/**
 * Visual weight in the Conveyance hierarchy — the web port of convey's `ConveyWeight`.
 *
 * The Manifesto says: "Dynamic color implicitly prioritizes." That's incomplete. Color
 * alone can't enforce hierarchy — a developer can paint everything Primary. Weight makes
 * the hierarchy structural.
 *
 * This is the canonical framework's five-level Act-emphasis outline (see
 * `CONVEYANCE-FRAMEWORK.md` §11, "Act emphasis and engineering the hero moment", and
 * Appendix B; the clauses `emphasis.ladder` and `emphasis.hero-of-the-hill` in
 * `docs/SPEC-CLAUSES.md`), *not* the older four-level `Hero/Primary/Secondary/Ghost` model with a
 * numeric Primary quota. The HTML analogy the framework itself uses is the clearest one:
 * `heroic` is the page title, then `primary`, `secondary`, `tertiary` and `supporting`
 * descend like headings.
 *
 *   - `heroic`:     title-level. At most one per registry scope — a *structural
 *                   singularity*, not a scarcity budget: a title is only a title when it
 *                   is singular.
 *   - `primary`:    the leading Act.
 *   - `secondary`:  the next level down.
 *   - `tertiary`:   the next level down again.
 *   - `supporting`: the lowest level, and the demotion floor.
 *
 * **There is no quota on any level except `heroic`.** The old model threw a
 * `ConveyViolationError` once more than `maxPrimary` (default 3) elements registered as
 * Primary; the framework has since removed that rule outright as an invented scarcity
 * budget it never actually justified. Fifty Primaries is a design smell, not a violation
 * the library is entitled to crash on.
 *
 * ### Hero of the hill
 *
 * With zero or one `heroic` declaration, every registration keeps its declared level.
 * When two or more claim `heroic`, there is no unique title, so the *whole visible
 * outline* resolves one rung lower:
 *
 * ```text
 * heroic     → primary
 * primary    → secondary
 * secondary  → tertiary
 * tertiary   → supporting
 * supporting → supporting
 * ```
 *
 * The declarations themselves are never rewritten — `declaredWeight(id)` still reports
 * exactly what the developer said, and `resolvedWeight(id)` derives the level the current
 * outline can actually present. This mirrors the framework's own `act.emphasis` /
 * `resolvedEmphasis()` split.
 *
 * Only *placed* registrations count — elements on screen with a non-empty area, convey's own
 * rule — so a hidden or zero-size element neither occupies the heroic slot nor is demoted
 * (`setPlaced`). `subscribe` reports every change of a resolved weight, and every element that
 * registers a weight reflects the level it presents as its `resolved-weight` attribute
 * (`ConveyWeightBinding`), so presentation follows the outline rather than the declaration.
 *
 * The framework reports the conflict through Conscience as `HeroOfTheHill`. This library
 * has no Conscience layer, so — when `enforce` is true — the report is a thrown
 * `ConveyViolationError`, the same channel every other enforcement primitive here uses.
 * The demotion ladder still runs either way, so `resolvedWeight()` stays meaningful for a
 * caller that caught the error or turned enforcement off.
 *
 * ### No "Ghost" tier
 *
 * The four-level model's `ghost` tier is gone, and with it a real terminology collision:
 * the Conveyance Manifesto's own "Ghost" is the destruction-residue/undo concept (a
 * destroyed item collapsing to a reversible trace in place rather than raising a confirm
 * dialog), implemented in this library as `reversal.ts`. That word now means exactly one
 * thing across the codebase. An explicitly inert, decorative element is `supporting`.
 *
 * Compose enforces this through a `CompositionLocal` a `DisposableEffect` registers into
 * on composition and unregisters from on disposal. The web has no composition lifecycle,
 * so the equivalent here is explicit: a `ConveyWeightRegistry` instance any framework
 * adapter (React `useEffect`, Vue `onMounted`/`onUnmounted`, or a plain DOM lifecycle)
 * registers into directly, plus a ready-made `<convey-weight>` custom element for
 * framework-free HTML that does this via `connectedCallback`/`disconnectedCallback` — the
 * direct DOM analog of `DisposableEffect`.
 */

import { ConveyElementBase } from './base.js'
import { lookupProvided, whenContextReady } from './context.js'

export type ConveyWeight = 'heroic' | 'primary' | 'secondary' | 'tertiary' | 'supporting'

/** The five levels in descending order — the outline `demoteConveyWeight` walks down. */
export const ConveyWeightLadder: readonly ConveyWeight[] = [
  'heroic',
  'primary',
  'secondary',
  'tertiary',
  'supporting',
] as const

/** True when `value` is one of the five weights. */
export function isConveyWeight(value: unknown): value is ConveyWeight {
  return typeof value === 'string' && (ConveyWeightLadder as readonly string[]).includes(value)
}

/**
 * One rung down the emphasis ladder. `supporting` is the floor and demotes to itself —
 * the ladder never runs out from under an Act.
 */
export function demoteConveyWeight(weight: ConveyWeight): ConveyWeight {
  const i = ConveyWeightLadder.indexOf(weight)
  if (i < 0) return weight
  return ConveyWeightLadder[Math.min(i + 1, ConveyWeightLadder.length - 1)]!
}

/** Thrown by `ConveyWeightRegistry` when `enforce` is true and a hierarchy rule is broken. */
export class ConveyViolationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConveyViolationError'
  }
}

/**
 * Tracks all `ConveyWeight` registrations within a scope (typically one `<convey-system>`
 * root, or one logical "surface" your app defines). Resolves the presented outline via the
 * hero-of-the-hill demotion ladder, and — when `enforce` is true — reports a second
 * `heroic` claim as a `ConveyViolationError`. Leave enforcement on in development, and
 * consider turning it off in production the same way Compose's port only enforces in debug
 * builds.
 */
export class ConveyWeightRegistry {
  private readonly registry = new Map<unknown, { declared: ConveyWeight; placed: boolean }>()
  private readonly listeners = new Set<ConveyWeightListener>()
  /** The resolved level each id was last reported at, so a notification carries only changes. */
  private readonly presented = new Map<unknown, ConveyWeight>()

  /** Whether a second `heroic` claim throws. Settable, so a host can flip it at runtime. */
  enforce: boolean

  constructor(options: { enforce?: boolean } = {}) {
    this.enforce = options.enforce ?? true
  }

  /**
   * Registers `id` at `weight`, then validates. The registration is recorded *before*
   * validation runs — a thrown `ConveyViolationError` reports the violation, it does not
   * roll the registration back; `heroicCount` reflects the offending state too, and
   * `resolvedWeight()` already reports the demoted outline (subscribers have already been
   * told).
   *
   * `placed` says whether `id` is on screen with a non-empty area (see `setPlaced`). Left
   * out, a new registration counts as placed and a re-registration keeps its current value,
   * so an adapter with no layout information behaves as before.
   *
   * When called from inside a custom element's `connectedCallback` (as `<convey-weight>`,
   * `<convey-list-item>`, and `<convey-card>` all do), a thrown error here does not
   * propagate to whatever DOM call triggered the connection (`appendChild`, `innerHTML`,
   * etc.) — the WHATWG custom elements spec requires exceptions from a reaction callback to
   * be *reported* (the DOM's own "uncaught error," visible in the console/devtools and to a
   * `window.addEventListener('error', ...)` listener) rather than thrown back at the
   * caller. This is real, standard browser behavior (verified against jsdom's own spec
   * implementation, not assumed), not a limitation specific to this registry — it's simply
   * a different delivery mechanism than Compose's crash-on-compose, not a weaker one: it
   * still fails loud, just asynchronously rather than by unwinding the call stack.
   */
  register(id: unknown, weight: ConveyWeight, placed?: boolean): void {
    if (!isConveyWeight(weight)) throw invalidWeightError(weight)
    this.registry.set(id, { declared: weight, placed: placed ?? this.registry.get(id)?.placed ?? true })
    this.notify()
    if (this.enforce) this.validate()
  }

  /**
   * Records whether `id` is placed on screen with a non-empty area. Only placed registrations
   * count toward the outline (convey's rule): a hidden, `display: none` or zero-size element
   * does not occupy the heroic slot and is not demoted by a contest. Becoming placed is
   * validated like a registration. Does nothing for an unregistered `id`.
   */
  setPlaced(id: unknown, placed: boolean): void {
    const entry = this.registry.get(id)
    if (entry === undefined || entry.placed === placed) return
    this.registry.set(id, { declared: entry.declared, placed })
    this.notify()
    if (placed && this.enforce) this.validate()
  }

  unregister(id: unknown): void {
    if (!this.registry.delete(id)) return
    this.notify()
  }

  /**
   * Calls `listener` whenever one or more registrations' resolved weight changes (including
   * appearing or, as `undefined`, leaving), with only the ids that changed. Returns the
   * function that unsubscribes. This is what presentation follows: a component reflects its
   * own entry and ignores the rest.
   */
  subscribe(listener: ConveyWeightListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** What the developer declared for `id`, unchanged by any conflict resolution. */
  declaredWeight(id: unknown): ConveyWeight | undefined {
    return this.registry.get(id)?.declared
  }

  /**
   * The level the current outline can actually present for `id` — the declaration itself
   * with zero or one placed `heroic` claim, one rung lower for every placed registration while
   * the heroic slot is contested. An unplaced registration keeps its declaration.
   */
  resolvedWeight(id: unknown): ConveyWeight | undefined {
    const entry = this.registry.get(id)
    if (entry === undefined) return undefined
    return this.heroConflict && entry.placed ? demoteConveyWeight(entry.declared) : entry.declared
  }

  /** Whether `id` currently counts as placed on screen; `undefined` when unregistered. */
  isPlaced(id: unknown): boolean | undefined {
    return this.registry.get(id)?.placed
  }

  /** True while two or more placed registrations claim `heroic` — the `HeroOfTheHill` condition. */
  get heroConflict(): boolean {
    return this.heroicCount > 1
  }

  get heroicCount(): number {
    return this.countOf('heroic')
  }

  get primaryCount(): number {
    return this.countOf('primary')
  }

  get secondaryCount(): number {
    return this.countOf('secondary')
  }

  get tertiaryCount(): number {
    return this.countOf('tertiary')
  }

  get supportingCount(): number {
    return this.countOf('supporting')
  }

  /** How many *placed* registrations declared `weight` (before any hero-of-the-hill demotion). */
  countOf(weight: ConveyWeight): number {
    let n = 0
    for (const entry of this.registry.values()) if (entry.placed && entry.declared === weight) n++
    return n
  }

  private notify(): void {
    const changed = new Map<unknown, ConveyWeight | undefined>()
    for (const id of this.registry.keys()) {
      const now = this.resolvedWeight(id)!
      if (this.presented.get(id) !== now) {
        this.presented.set(id, now)
        changed.set(id, now)
      }
    }
    for (const id of [...this.presented.keys()]) {
      if (!this.registry.has(id)) {
        this.presented.delete(id)
        changed.set(id, undefined)
      }
    }
    if (changed.size === 0) return
    for (const listener of [...this.listeners]) {
      try {
        listener(changed)
      } catch (e) {
        // One broken listener must not stop the others from presenting the outline.
        reportListenerError(e)
      }
    }
  }

  private validate(): void {
    if (this.heroicCount > 1) {
      throw new ConveyViolationError(
        `CONVEY HIERARCHY VIOLATION (HeroOfTheHill): ${this.heroicCount} Heroic Acts on one surface.\n` +
          'A surface with two titles has no title. The visible outline has resolved one rung\n' +
          'lower (Heroic -> Primary -> Secondary -> Tertiary -> Supporting) until you decide\n' +
          'which Act actually owns the Heroic slot.\n' +
          "Heroic is the answer to: 'What is the single most important thing here?'",
      )
    }
  }

  snapshot(): string {
    return (
      `ConveyWeight Snapshot:\n` +
      `  Heroic:     ${this.heroicCount}  (at most 1)\n` +
      `  Primary:    ${this.primaryCount}\n` +
      `  Secondary:  ${this.secondaryCount}\n` +
      `  Tertiary:   ${this.tertiaryCount}\n` +
      `  Supporting: ${this.supportingCount}` +
      (this.heroConflict ? `\n  HeroOfTheHill: outline resolved one rung lower.` : '')
    )
  }
}

/**
 * A `ConveyWeightRegistry.subscribe` listener: receives each id whose resolved weight changed,
 * mapped to its new level (`undefined` once it has unregistered).
 */
export type ConveyWeightListener = (changed: ReadonlyMap<unknown, ConveyWeight | undefined>) => void

function reportListenerError(e: unknown): void {
  if (typeof reportError === 'function') reportError(e)
  else
    setTimeout(() => {
      throw e
    })
}

const registryOfElement = new WeakMap<Element, ConveyWeightRegistry>()

/** Associates `registry` with `root` so descendant `<convey-weight>` elements can find it. */
export function provideWeightRegistry(root: Element, registry: ConveyWeightRegistry): void {
  registryOfElement.set(root, registry)
}

/**
 * The nearest ancestor `ConveyWeightRegistry` for `el`, walking up through shadow-DOM
 * boundaries (a shadow root's `host` counts as the next ancestor). Any component that
 * needs to register *itself* — not a wrapped child — into the ambient registry (see
 * `ConveyListItem` for an example) uses this directly, the same lookup `<convey-weight>`
 * itself performs.
 *
 * Call it from inside `whenContextReady`: during an upgrade of HTML that was parsed before
 * the module loaded, `<convey-system>` may not have provided its registry yet.
 */
export function nearestWeightRegistry(el: Element): ConveyWeightRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}

function invalidWeightError(value: unknown): ConveyViolationError {
  return new ConveyViolationError(
    `CONVEY WEIGHT: ${JSON.stringify(value)} is not a weight. Use one of ${ConveyWeightLadder.join(', ')}.`,
  )
}

/**
 * Reads a `weight`-style attribute value: `fallback` when absent, the level when valid, a
 * `ConveyViolationError` when it is not a level. For components that use the weight to pick
 * colours rather than to register into a registry.
 */
export function parseConveyWeight(raw: string | null, fallback: ConveyWeight): ConveyWeight {
  if (raw === null) return fallback
  if (!isConveyWeight(raw)) throw invalidWeightError(raw)
  return raw
}

/**
 * Brings `id`'s registration in line with a `weight` attribute value.
 *
 * Absent attribute: `fallback` if there is one, otherwise the element unregisters. Unknown
 * value: the registration falls back the same way and a `ConveyViolationError` is thrown, so
 * a typo like `weight="hero"` is loud instead of becoming a made-up level that no rule
 * recognises. State is updated before the throw, so the registry stays consistent for a caller
 * that catches it (or, inside a custom-element callback, for the reported error). `placed` is
 * passed through to `ConveyWeightRegistry.register`.
 */
export function syncWeightRegistration(
  registry: ConveyWeightRegistry | undefined,
  id: unknown,
  raw: string | null,
  fallback?: ConveyWeight,
  placed?: boolean,
): void {
  if (raw !== null && !isConveyWeight(raw)) {
    if (fallback !== undefined) registry?.register(id, fallback, placed)
    else registry?.unregister(id)
    throw invalidWeightError(raw)
  }
  const weight = raw ?? fallback
  if (weight === undefined) registry?.unregister(id)
  else registry?.register(id, weight, placed)
}

/**
 * Reports whether `target` is placed on screen with a non-empty area, now and on every change,
 * through `onChange`. A `display: contents` element (such as `<convey-weight>`) has no box of
 * its own, so its contents' bounding box is measured instead, and its element children are
 * watched for size changes as well.
 *
 * Feature-detected like the other browser APIs here: without `ResizeObserver` (jsdom, a
 * server) the element counts as placed and nothing is observed, which is the registry's
 * behaviour before placement existed.
 *
 * Returns the function that stops observing.
 */
export function observePlacement(target: Element, onChange: (placed: boolean) => void): () => void {
  if (typeof ResizeObserver === 'undefined') {
    onChange(true)
    return () => {}
  }
  let last = isPlacedNow(target)
  onChange(last)
  const recheck = (): void => {
    const now = isPlacedNow(target)
    if (now === last) return
    last = now
    onChange(now)
  }
  const resize = new ResizeObserver(recheck)
  resize.observe(target)
  let children: MutationObserver | undefined
  if (getComputedStyle(target).display === 'contents') {
    const observeChildren = (): void => {
      for (const child of Array.from(target.children)) resize.observe(child)
    }
    observeChildren()
    children = new MutationObserver(() => {
      observeChildren()
      recheck()
    })
    children.observe(target, { childList: true })
  }
  return () => {
    resize.disconnect()
    children?.disconnect()
  }
}

function isPlacedNow(el: Element): boolean {
  if (!el.isConnected) return false
  let rect: DOMRect
  if (getComputedStyle(el).display === 'contents') {
    const range = document.createRange()
    range.selectNodeContents(el)
    rect = range.getBoundingClientRect()
  } else {
    rect = el.getBoundingClientRect()
  }
  return rect.width > 0 && rect.height > 0
}

/**
 * The shared wiring behind every element that registers a weight (`<convey-weight>`,
 * `<convey-card>`, `<convey-list-item>`, `<convey-top-bar>`, `<convey-offer>`, the expressive
 * badges): finds the nearest registry once the context is ready, registers `id` from the
 * `attribute` (with `fallback`), keeps its placement current (`observePlacement`), follows the
 * registry's notifications, and reflects the level the element presents onto the host as the
 * `reflect` attribute (`resolved-weight` by default). The declared attribute is never written.
 *
 * Outside any registry the presented level is the declaration itself (or `fallback`), so the
 * reflected attribute is always the one to style from. Not part of the package's public API.
 */
export class ConveyWeightBinding {
  readonly #host: HTMLElement
  readonly #id: unknown
  readonly #attribute: string
  readonly #reflect: string
  readonly #fallback: ConveyWeight | undefined
  readonly #onPresent: ((weight: ConveyWeight | undefined) => void) | undefined
  readonly #throwInvalid: boolean
  #registry: ConveyWeightRegistry | undefined
  #ready = false
  #placed = true
  #presented: ConveyWeight | undefined
  #cancelPending: (() => void) | undefined
  #unsubscribe: (() => void) | undefined
  #stopPlacement: (() => void) | undefined

  constructor(
    host: HTMLElement,
    options: {
      id?: unknown
      attribute?: string
      reflect?: string
      fallback?: ConveyWeight
      /** Called after the presented level changes, once the binding is connected. */
      onPresent?: (weight: ConveyWeight | undefined) => void
      /**
       * Whether `sync` throws for an attribute value that is not a level (default true). An
       * element that reports that some other way passes false; it still registers `fallback`.
       */
      throwInvalid?: boolean
    } = {},
  ) {
    this.#host = host
    this.#id = options.id ?? host
    this.#attribute = options.attribute ?? 'weight'
    this.#reflect = options.reflect ?? 'resolved-weight'
    this.#fallback = options.fallback
    this.#onPresent = options.onPresent
    this.#throwInvalid = options.throwInvalid ?? true
  }

  /** The registry this binding registered into, once connected. */
  get registry(): ConveyWeightRegistry | undefined {
    return this.#registry
  }

  /**
   * The level the element presents: the registry's resolved weight while registered, otherwise
   * the declaration (or the fallback; an invalid declaration presents the fallback).
   */
  get presented(): ConveyWeight | undefined {
    if (this.#registry !== undefined) return this.#registry.resolvedWeight(this.#id)
    const raw = this.#host.getAttribute(this.#attribute)
    return isConveyWeight(raw) ? raw : this.#fallback
  }

  /** Call from `connectedCallback`. A registration violation is thrown (so, reported) from here. */
  connect(): void {
    this.#cancelPending = whenContextReady(this.#host, () => {
      this.#registry = nearestWeightRegistry(this.#host)
      this.#ready = true
      this.#unsubscribe = this.#registry?.subscribe((changed) => {
        if (changed.has(this.#id)) this.#present()
      })
      if (this.#registry !== undefined) {
        this.#stopPlacement = observePlacement(this.#host, (placed) => {
          this.#placed = placed
          this.#registry?.setPlaced(this.#id, placed)
        })
      }
      this.sync()
    })
  }

  /** Call from `disconnectedCallback`. */
  disconnect(): void {
    this.#cancelPending?.()
    this.#cancelPending = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#stopPlacement?.()
    this.#stopPlacement = undefined
    this.#registry?.unregister(this.#id)
    this.#registry = undefined
    this.#ready = false
    this.#placed = true
  }

  /** Call when the declared attribute changes. Throws `ConveyViolationError` for an unknown level. */
  sync(): void {
    if (!this.#ready) return
    let raw = this.#host.getAttribute(this.#attribute)
    if (!this.#throwInvalid && raw !== null && !isConveyWeight(raw)) raw = null
    try {
      syncWeightRegistration(this.#registry, this.#id, raw, this.#fallback, this.#placed)
    } finally {
      this.#present()
    }
  }

  #present(): void {
    const weight = this.presented
    if (weight === undefined) this.#host.removeAttribute(this.#reflect)
    else this.#host.setAttribute(this.#reflect, weight)
    if (weight === this.#presented) return
    this.#presented = weight
    this.#onPresent?.(weight)
  }
}

/**
 * Framework-free HTML usage:
 * ```html
 * <convey-system>
 *   <convey-weight weight="heroic"><button>Complete Purchase</button></convey-weight>
 * </convey-system>
 * ```
 * An autonomous wrapper, not a customized built-in (`is="..."`) element — Safari never
 * implemented the latter, so this is the only form that works across engines. It renders
 * as an inline `display: contents` box (see `styles.css`) so it adds no layout of its own.
 *
 * Self-registers into the nearest ancestor registry (installed via `provideWeightRegistry`,
 * which `<convey-system>` does automatically) on `connectedCallback`, unregisters on
 * `disconnectedCallback` — the DOM-lifecycle analog of `Modifier.conveyWeight`'s
 * `DisposableEffect`. Reacts to a live `weight` attribute change via
 * `attributeChangedCallback`.
 */
export class ConveyWeightElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['weight']
  }

  readonly #binding = new ConveyWeightBinding(this)

  connectedCallback(): void {
    this.#binding.connect()
  }

  disconnectedCallback(): void {
    this.#binding.disconnect()
  }

  attributeChangedCallback(name: string): void {
    if (name === 'weight' && this.isConnected) this.#binding.sync()
  }

  /** The level this element's declaration currently resolves to, or `undefined` when
   *  unregistered — the DOM-side read of `ConveyWeightRegistry.resolvedWeight()`. The same
   *  level is reflected as the `resolved-weight` attribute. */
  get resolvedWeight(): ConveyWeight | undefined {
    return this.#binding.registry?.resolvedWeight(this)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-weight')) {
  customElements.define('convey-weight', ConveyWeightElement)
}
