import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { roundToInt } from './invention-support.js'

/**
 * ConveyTopographicalLayout: a sentence laid out by a procedural path instead of ordinary text
 * flow. The web port of convey's `ConveyTopographicalLayout`.
 *
 * Static, non-animated positioning where the sentence's own physical arrangement on the page IS the
 * meaning, as concrete poetry uses layout instead of motion (the report's "Static Topographical
 * Alignment and Concrete Poetry", generalised from its one worked example, a downward staircase,
 * into a pluggable shape). `ConveyTopographicalPaths` supplies the built-in shapes; write your own,
 * it is one function.
 *
 * ```html
 * <convey-topographical-layout path="descent">The leaves fell to the ground</convey-topographical-layout>
 * <convey-topographical-layout>The crowd scattered in panic</convey-topographical-layout>
 * ```
 *
 * The sentence is the `text` attribute or, without one, the element's own text. `path` is one of
 * `descent`, `ascent`, `scatter`, `encircle` (the shapes of `ConveyTopographicalCategory`), or
 * `auto` (the default): the sentence's own verb is looked up in the verb lexicon
 * (`topographicalCategory`, with the sentence as context) to pick the shape, and a sentence whose
 * verb suggests none ("She walked to the store") renders as ordinary flowing text. `auto` needs the
 * kinetic entry point imported and its verb data loaded (`loadConveyVerbData()`); until then, and
 * without it, the sentence flows as plain text, and it takes its shape the moment the data lands.
 * The `path` property also takes a `ConveyTopographicalPath` function. `extra-line-gap` (px, default
 * 0) widens the staircase's steps.
 *
 * Each word is its own absolutely positioned span, in reading order, so the sentence is still read
 * and copied in order; the element is exactly as large as the placed words' bounding box (never
 * wider than its container). Event: `convey-topographical-layout-change` (`detail.category`, the
 * shape in use or `null` for flowing text).
 */

export interface ConveyIntOffset {
  readonly x: number
  readonly y: number
}
export interface ConveyIntSize {
  readonly width: number
  readonly height: number
}

/** One word's resolved static placement. */
export interface PlacedWord {
  readonly position: ConveyIntOffset
  readonly size: ConveyIntSize
}

/**
 * A procedural rule for placing successive words of a sentence in static 2D space (px, y-down).
 * `index` is the word's 0-based position, `total` the word count, `previous` the previous word's
 * own resolved placement (null for the first); returns this word's top-left placement.
 */
export type ConveyTopographicalPath = (
  index: number,
  total: number,
  previous: PlacedWord | null,
  size: ConveyIntSize,
) => ConveyIntOffset

export type ConveyTopographicalCategoryName = 'Descent' | 'Ascent' | 'Scatter' | 'Encircle'

const ORIGIN: ConveyIntOffset = { x: 0, y: 0 }

function descent(extraLineGapPx = 0): ConveyTopographicalPath {
  return (_index, _total, previous) =>
    previous
      ? { x: previous.position.x + previous.size.width, y: previous.position.y + previous.size.height + roundToInt(extraLineGapPx) }
      : ORIGIN
}

function ascent(extraLineGapPx = 0): ConveyTopographicalPath {
  return (_index, _total, previous, size) =>
    previous
      ? { x: previous.position.x + previous.size.width, y: previous.position.y - size.height - roundToInt(extraLineGapPx) }
      : ORIGIN
}

const scatter: ConveyTopographicalPath = (index, _total, _previous, size) => {
  const angle = index * 2.4 // golden-angle-adjacent spread: successive words don't stack radially
  const radius = index * ((size.width + size.height) / 2.0)
  return { x: roundToInt(radius * Math.cos(angle)), y: roundToInt(radius * Math.sin(angle)) }
}

const encircle: ConveyTopographicalPath = (index, total, _previous, size) => {
  const n = Math.max(total, 1)
  const angle = (2.0 * Math.PI * index) / n
  const radius = (n * (size.width + size.height)) / 2.0 / (2.0 * Math.PI) + size.width
  return { x: roundToInt(radius * Math.cos(angle)), y: roundToInt(radius * Math.sin(angle)) }
}

/**
 * The built-in procedural shapes, each grounded in a topographical category (convey's
 * `ConveyTopographicalPaths`).
 *
 * - `descent(gap)`: the report's own worked example, verbatim: each word starts exactly where the
 *   previous word's own measured bounds ended, "incrementally shifting the horizontal offset...
 *   rightward just beyond the end of the preceding word", and one line lower.
 * - `ascent(gap)`: `descent`'s mirror: the same rightward continuation, but each line climbs.
 * - `Scatter`: words spiral outward from a shared origin, growing farther apart as the sentence
 *   proceeds: the visual reading of "scatter", where nothing stays where it started.
 * - `Encircle`: words distributed evenly around a shared center, the radius sized so the ring
 *   roughly fits the sentence's own total length: every word equidistant from one shared point.
 */
export const ConveyTopographicalPaths = {
  descent,
  ascent,
  Descent: descent(),
  Ascent: ascent(),
  Scatter: scatter,
  Encircle: encircle,
  forCategory(category: ConveyTopographicalCategoryName): ConveyTopographicalPath {
    switch (category) {
      case 'Descent':
        return ConveyTopographicalPaths.Descent
      case 'Ascent':
        return ConveyTopographicalPaths.Ascent
      case 'Scatter':
        return scatter
      case 'Encircle':
        return encircle
    }
  },
}

/** Splits a sentence on whitespace into its words, dropping empties (convey: `split(Regex("\\s+")).filter { it.isNotEmpty() }`). */
export function topographicalWords(text: string): string[] {
  return text.split(/\s+/).filter((w) => w !== '')
}

export interface ConveyTopographicalPlacement {
  /** Each word's top-left, relative to the bounding box's top-left. */
  readonly positions: readonly ConveyIntOffset[]
  /** The bounding box of the placed words, clamped to `maxWidth` / `maxHeight` as the layout is. */
  readonly width: number
  readonly height: number
}

/**
 * Places measured words with `path` and normalises them so the bounding box's top-left is the
 * origin: convey's `Layout` measure block, exactly. No words give an empty 0 by 0 layout.
 */
export function placeTopographicalWords(
  sizes: readonly ConveyIntSize[],
  path: ConveyTopographicalPath,
  maxWidth = Number.POSITIVE_INFINITY,
  maxHeight = Number.POSITIVE_INFINITY,
): ConveyTopographicalPlacement {
  if (sizes.length === 0) return { positions: [], width: 0, height: 0 }
  let previous: PlacedWord | null = null
  const placed: PlacedWord[] = sizes.map((size, index) => {
    const position = path(index, sizes.length, previous, size)
    const word: PlacedWord = { position, size }
    previous = word
    return word
  })
  const minX = Math.min(...placed.map((p) => p.position.x))
  const minY = Math.min(...placed.map((p) => p.position.y))
  const maxX = Math.max(...placed.map((p) => p.position.x + p.size.width))
  const maxY = Math.max(...placed.map((p) => p.position.y + p.size.height))
  return {
    positions: placed.map((p) => ({ x: p.position.x - minX, y: p.position.y - minY })),
    width: Math.min(maxX - minX, maxWidth),
    height: Math.min(maxY - minY, maxHeight),
  }
}

type VerbResolver = (word: string, context: string) => ConveyTopographicalCategoryName | null
type Subscribe = (listener: () => void) => () => void

let resolver: VerbResolver | undefined
let subscribeResolver: Subscribe | undefined
const resolverListeners = new Set<() => void>()

/**
 * Installs the verb lookup `auto` mode uses. The kinetic entry point does this on import (with its
 * `topographicalCategory` and `subscribeLexicons`); the main entry point carries no lexicon.
 * `resolve` may throw while its data is not loaded, which reads as no category.
 */
export function setTopographicalResolver(resolve: VerbResolver | undefined, subscribe?: Subscribe): void {
  resolver = resolve
  subscribeResolver = subscribe
  for (const l of [...resolverListeners]) l()
}

/** The first word's category, or null: convey's `words.firstNotNullOfOrNull { topographicalCategory(it, text) }`. */
export function topographicalCategoryOf(text: string): ConveyTopographicalCategoryName | null {
  if (!resolver) return null
  for (const word of topographicalWords(text)) {
    try {
      const category = resolver(word, text)
      if (category !== null) return category
    } catch {
      // The lexicon is not loaded yet: no category until it is.
      return null
    }
  }
  return null
}

export interface ConveyTopographicalChangeDetail {
  category: ConveyTopographicalCategoryName | null
}

const CATEGORY_BY_ATTRIBUTE: Readonly<Record<string, ConveyTopographicalCategoryName>> = {
  descent: 'Descent',
  ascent: 'Ascent',
  scatter: 'Scatter',
  encircle: 'Encircle',
}

export class ConveyTopographicalLayoutElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['text', 'path', 'extra-line-gap']
  }

  #root!: HTMLElement
  #path: ConveyTopographicalPath | 'auto' | null = null
  #mutations: MutationObserver | undefined
  #unsubscribe: (() => void) | undefined
  #lastCategory: ConveyTopographicalCategoryName | null | undefined
  #fonts: (() => void) | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; max-width: 100%; }
        :host([hidden]) { display: none; }
        .layout { position: relative; }
        .layout span { position: absolute; white-space: nowrap; }
        .layout span.flow { position: static; white-space: normal; display: block; }
      </style>
      <div class="layout" part="layout"></div>
    `
    this.#root = shadow.querySelector('.layout')!
  }

  /** The sentence: the `text` attribute, else the element's own text. */
  get text(): string {
    return this.getAttribute('text') ?? (this.textContent ?? '')
  }
  set text(value: string) {
    this.setAttribute('text', value)
  }

  /** `'auto'`, a `ConveyTopographicalPath`, or null to follow the `path` attribute. */
  get path(): ConveyTopographicalPath | 'auto' | null {
    return this.#path
  }
  set path(value: ConveyTopographicalPath | 'auto' | null) {
    this.#path = value
    this.#render()
  }

  /** The shape in use: the explicit path's category, or what the verb resolved to; null for flowing text or a custom path. */
  get category(): ConveyTopographicalCategoryName | null {
    return this.#resolve().category
  }

  /** Looks the sentence's verb up again (after the lexicon loaded elsewhere). */
  refresh(): void {
    this.#render()
  }

  connectedCallback(): void {
    upgradeProperties(this, ['path', 'text'])
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#render())
      this.#mutations.observe(this, { childList: true, characterData: true, subtree: true })
    }
    const wake = () => this.#render()
    resolverListeners.add(wake)
    const unsubscribe = subscribeResolver?.(wake)
    this.#unsubscribe = () => {
      resolverListeners.delete(wake)
      unsubscribe?.()
    }
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.addEventListener('loadingdone', wake)
      void document.fonts.ready.then(wake)
      this.#fonts = () => document.fonts.removeEventListener('loadingdone', wake)
    }
    this.#render()
  }

  disconnectedCallback(): void {
    this.#mutations?.disconnect()
    this.#unsubscribe?.()
    this.#fonts?.()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render()
  }

  #gap(): number {
    const raw = this.getAttribute('extra-line-gap')
    const n = raw === null ? NaN : Number.parseFloat(raw)
    return Number.isFinite(n) ? n : 0
  }

  /** The path to place with and the category it stands for, or none to flow. */
  #resolve(): { path: ConveyTopographicalPath | null; category: ConveyTopographicalCategoryName | null } {
    const choice = this.#path ?? this.getAttribute('path') ?? 'auto'
    if (typeof choice === 'function') return { path: choice, category: null }
    const named = CATEGORY_BY_ATTRIBUTE[choice.trim().toLowerCase()]
    const category = named ?? topographicalCategoryOf(this.text)
    if (category === null) return { path: null, category: null }
    const gap = this.#gap()
    if (gap !== 0 && category === 'Descent') return { path: ConveyTopographicalPaths.descent(gap), category }
    if (gap !== 0 && category === 'Ascent') return { path: ConveyTopographicalPaths.ascent(gap), category }
    return { path: ConveyTopographicalPaths.forCategory(category), category }
  }

  #render(): void {
    const text = this.text
    const { path, category } = this.#resolve()
    if (path === null) {
      const flow = document.createElement('span')
      flow.className = 'flow'
      flow.textContent = text
      this.#root.replaceChildren(flow)
      this.#root.style.width = ''
      this.#root.style.height = ''
    } else {
      const spans = topographicalWords(text).map((word) => {
        const span = document.createElement('span')
        span.textContent = word
        span.style.left = '0'
        span.style.top = '0'
        return span
      })
      this.#root.replaceChildren(...spans.flatMap((s, i) => (i === 0 ? [s] : [document.createTextNode(' '), s])))
      const sizes = spans.map((s) => {
        const r = s.getBoundingClientRect()
        return { width: Math.ceil(r.width), height: Math.ceil(r.height) }
      })
      const maxWidth = this.parentElement?.clientWidth || Number.POSITIVE_INFINITY
      const placement = placeTopographicalWords(sizes, path, maxWidth)
      spans.forEach((s, i) => {
        s.style.left = `${placement.positions[i]!.x}px`
        s.style.top = `${placement.positions[i]!.y}px`
      })
      this.#root.style.width = `${placement.width}px`
      this.#root.style.height = `${placement.height}px`
    }
    if (category !== this.#lastCategory) {
      const first = this.#lastCategory === undefined
      this.#lastCategory = category
      if (!first) {
        this.dispatchEvent(
          new CustomEvent<ConveyTopographicalChangeDetail>('convey-topographical-layout-change', { detail: { category }, bubbles: true }),
        )
      }
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-topographical-layout')) {
  customElements.define('convey-topographical-layout', ConveyTopographicalLayoutElement)
}
