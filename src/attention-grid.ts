import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveySize } from './tokens/size.js'
import { followShape } from './tokens/shape.js'
import { ConveyMotionPolicy, safeAnimate, toCss } from './tokens/motion.js'
import { conveyScaleOnPress, type ConveyTransformHandle } from './transform.js'
import { grammarOf } from './system.js'
import { Emitter } from './invention-support.js'

/**
 * ConveyAttentionGrid: a grid where attention IS Primary status, temporarily, structurally and
 * honestly. The web port of convey's `ConveyAttentionGrid`.
 *
 * `ConveyWeight` allows at most one visible Heroic element and puts no quota on Primary
 * (`emphasis.no-quota`), but a staggered grid of many equally important-looking tiles still says
 * nothing about which one matters, until you notice that on a real surface the user's pointer or
 * focus already tells you which tile is "primary" right now. The tile under the pointer (or the
 * focus) promotes itself, everything else demotes, and the promotion is undone the instant
 * attention moves on. No tile owns Primary permanently. The grid registers no weight itself: the
 * tile's own content declares it (style the `data-attended` attribute, or listen to
 * `convey-attention-grid-attend`).
 *
 * Selecting a tile escalates it past Primary to the expanded surface: not by opening a dialog over
 * the grid, but by growing the tile itself, from exactly where it sat, until it fills the surface
 * (inset by `expanded-padding`), on the grammar's `morph`, and shrinking back to where it sat on
 * collapse. Nothing is spawned; the eye never has to find a new thing.
 *
 * ```ts
 * const grid = document.querySelector('convey-attention-grid') as ConveyAttentionGridElement<Tile>
 * grid.items = tiles
 * grid.renderTile = (tile, expand) => {
 *   const b = document.createElement('button')
 *   b.textContent = tile.title
 *   b.onclick = expand
 *   return b
 * }
 * grid.renderExpanded = (tile, collapse) => { ...a Node with its own close button calling collapse... }
 * ```
 *
 * Properties: `items`, `spanFor(item)` (row span, default 1), `renderTile(item, expand)` and
 * `renderExpanded(item, collapse)` (each returns a Node). Attributes: `columns` (default 4),
 * `expanded-padding` (a CSS length, default 2rem, convey's `ConveySize.XLarge`) and `label` (the
 * expanded surface's accessible name, default "Expanded"). Events: `convey-attention-grid-attend`
 * (`detail.item`, `null` once attention leaves), `convey-attention-grid-expand` and
 * `convey-attention-grid-collapse` (`detail.item`).
 *
 * Differences from convey, all documented in `docs/INVENTIONS-C5.md`: tiles are rendered once
 * (the attended state is an attribute, not a re-render, so a press is never lost to one); the
 * escalation is a true grow from the tile's own box where convey's currently cuts in full-bleed
 * and only animates on the way out; `spanFor` is applied (convey declares it and does not use it);
 * the focused tile counts as attended; Escape collapses and the grid behind is `inert`.
 * The host is `position: relative`; give it the height of the surface you want the tile to fill.
 */

/** Pure attention state: which tile holds attention and which is expanded (`ConveyAttentionGrid`'s two `remember`s). */
export class ConveyAttentionGridState<T = unknown> extends Emitter {
  #attended: T | null = null
  #expanded: T | null = null

  get attended(): T | null {
    return this.#attended
  }
  get expanded(): T | null {
    return this.#expanded
  }

  /** A tile holds attention only while nothing is expanded (convey's `isAttended`). */
  isAttended(item: T): boolean {
    return this.#attended === item && this.#expanded === null
  }

  enter(item: T): void {
    if (this.#attended === item) return
    this.#attended = item
    this.notify()
  }

  /** Attention leaves `item`; another tile's attention is left alone. */
  exit(item: T): void {
    if (this.#attended !== item) return
    this.#attended = null
    this.notify()
  }

  /** Escalates `item` past Primary: attention clears and the tile expands. */
  expand(item: T): void {
    this.#attended = null
    this.#expanded = item
    this.notify()
  }

  collapse(): void {
    if (this.#expanded === null) return
    this.#expanded = null
    this.notify()
  }
}

export interface ConveyInsets {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export interface ConveyBox {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/**
 * The expanded surface's insets from its host at the moment it starts to grow: where the tile's
 * own box sat inside the host. Animating these to `padding` on every side is the continuous grow.
 */
export function attentionOriginInsets(origin: ConveyBox, host: ConveyBox): ConveyInsets {
  return {
    top: origin.top - host.top,
    right: host.right - origin.right,
    bottom: host.bottom - origin.bottom,
    left: origin.left - host.left,
  }
}

/** The column count an attribute value gives: a whole number of at least one, else convey's default 4. */
export function attentionColumns(value: string | null): number {
  const n = value === null ? NaN : Number.parseInt(value, 10)
  return Number.isFinite(n) && n >= 1 ? n : 4
}

/** A row span: a whole number of at least one (convey's `spanFor` default is 1). */
export function attentionSpan(value: number): number {
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1
}

export interface ConveyAttentionEventDetail<T = unknown> {
  item: T | null
}

export class ConveyAttentionGridElement<T = unknown> extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['columns', 'expanded-padding', 'label']
  }

  /** Row span per item (default 1). */
  spanFor: (item: T) => number = () => 1
  /** Builds a tile's content; call `expand` to escalate it. */
  renderTile: ((item: T, expand: () => void) => Node) | null = null
  /** Builds the expanded content; call `collapse` to return to the grid. */
  renderExpanded: ((item: T, collapse: () => void) => Node) | null = null

  #items: readonly T[] = []
  #state = new ConveyAttentionGridState<T>()
  #unsubscribe: (() => void) | undefined
  #tiles = new Map<T, HTMLElement>()
  #handles = new Map<HTMLElement, ConveyTransformHandle>()
  #surface!: HTMLElement
  #grid!: HTMLElement
  #expandedWrapper: HTMLElement | null = null
  #animation: Animation | undefined
  #collapsing = false
  #returnFocus: HTMLElement | null = null

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .grid { display: grid; gap: ${ConveySize.Small}; grid-template-columns: repeat(var(--_columns, 4), minmax(0, 1fr)); grid-auto-flow: dense; }
        ::slotted([data-attention-tile]) { min-width: 0; }
        ::slotted([data-attention-tile][data-expanded]) { opacity: 0; }
        .surface { position: absolute; overflow: auto; box-sizing: border-box;
          background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
          ${followShape('surface', '28px')} }
        .surface[hidden] { display: none; }
        .surface:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: -2px; }
      </style>
      <div class="grid" part="grid"><slot></slot></div>
      <div class="surface" part="surface" role="region" tabindex="-1" hidden><slot name="expanded"></slot></div>
    `
    this.#grid = shadow.querySelector('.grid')!
    this.#surface = shadow.querySelector('.surface')!
    this.#surface.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape') {
        e.stopPropagation()
        this.collapse()
      }
    })
    this.#subscribe()
  }

  get state(): ConveyAttentionGridState<T> {
    return this.#state
  }
  set state(value: ConveyAttentionGridState<T>) {
    this.#unsubscribe?.()
    this.#state = value
    this.#subscribe()
    this.#syncAttention()
  }

  get items(): readonly T[] {
    return this.#items
  }
  set items(value: readonly T[]) {
    this.#items = value
    this.#renderTiles()
  }

  /** The item holding attention, or null. */
  get attended(): T | null {
    return this.#state.attended
  }
  /** The expanded item, or null. */
  get expanded(): T | null {
    return this.#state.expanded
  }

  /** Escalates `item` to the expanded surface, growing from its tile. */
  expand(item: T): void {
    if (!this.#tiles.has(item) || this.#state.expanded !== null) return
    this.#returnFocus = (this.shadowRoot?.activeElement ?? document.activeElement) as HTMLElement | null
    this.#state.expand(item)
  }

  /** Collapses the expanded surface back into its tile. */
  collapse(): void {
    if (this.#state.expanded === null || this.#collapsing) return
    void this.#collapse()
  }

  connectedCallback(): void {
    upgradeProperties(this, ['items', 'spanFor', 'renderTile', 'renderExpanded', 'state'])
    this.#applyColumns()
    this.#renderTiles()
  }

  disconnectedCallback(): void {
    this.#animation?.cancel()
    for (const h of this.#handles.values()) h.stop()
    this.#handles.clear()
  }

  attributeChangedCallback(name: string): void {
    if (name === 'columns') this.#applyColumns()
    else if (name === 'label') this.#surface.setAttribute('aria-label', this.getAttribute('label') ?? 'Expanded')
    else if (this.#state.expanded !== null) this.#setInsets(this.#paddingPx())
  }

  #subscribe(): void {
    let lastAttended = this.#state.attended
    let lastExpanded = this.#state.expanded
    this.#unsubscribe = this.#state.onChange(() => {
      this.#syncAttention()
      if (this.#state.attended !== lastAttended) {
        lastAttended = this.#state.attended
        this.dispatchEvent(
          new CustomEvent<ConveyAttentionEventDetail<T>>('convey-attention-grid-attend', {
            detail: { item: lastAttended },
            bubbles: true,
          }),
        )
      }
      if (this.#state.expanded !== lastExpanded) {
        const was = lastExpanded
        lastExpanded = this.#state.expanded
        if (lastExpanded !== null) {
          this.dispatchEvent(
            new CustomEvent<ConveyAttentionEventDetail<T>>('convey-attention-grid-expand', { detail: { item: lastExpanded }, bubbles: true }),
          )
          void this.#openSurface(lastExpanded)
        } else {
          this.dispatchEvent(
            new CustomEvent<ConveyAttentionEventDetail<T>>('convey-attention-grid-collapse', { detail: { item: was }, bubbles: true }),
          )
        }
      }
    })
  }

  #applyColumns(): void {
    this.style.setProperty('--_columns', String(attentionColumns(this.getAttribute('columns'))))
    this.#surface.setAttribute('aria-label', this.getAttribute('label') ?? 'Expanded')
  }

  // ── Tiles ──────────────────────────────────────────────────────────────────────────────────

  #renderTiles(): void {
    if (!this.isConnected && this.#items.length === 0) return
    const keep = new Set(this.#items)
    for (const [item, el] of this.#tiles) {
      if (!keep.has(item)) {
        this.#handles.get(el)?.stop()
        this.#handles.delete(el)
        el.remove()
        this.#tiles.delete(item)
        this.#state.exit(item)
      }
    }
    if (this.#state.expanded !== null && !keep.has(this.#state.expanded)) this.#closeSurfaceNow()
    let previous: Element | null = null
    for (const item of this.#items) {
      let tile = this.#tiles.get(item)
      if (tile === undefined) {
        tile = document.createElement('div')
        tile.setAttribute('data-attention-tile', '')
        this.#tiles.set(item, tile)
        this.#wire(tile, item)
        const content = this.renderTile?.(item, () => this.expand(item))
        if (content) tile.append(content)
      }
      tile.style.gridRow = `span ${attentionSpan(this.spanFor(item))}`
      const wanted: Element | null = previous === null ? this.firstElementChild : previous.nextElementSibling
      if (tile !== wanted) this.insertBefore(tile, wanted)
      previous = tile
    }
    this.#syncAttention()
  }

  #wire(tile: HTMLElement, item: T): void {
    this.#handles.set(tile, conveyScaleOnPress(tile, { pressedScale: 0.97, grammar: grammarOf(this) }))
    // Attention is the pointer's presence without a press (convey's `hoverAttention`): a press demotes, a release promotes again.
    tile.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch' && e.buttons === 0) this.#state.enter(item)
    })
    tile.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return
      if (e.buttons === 0) this.#state.enter(item)
      else this.#state.exit(item)
    })
    tile.addEventListener('pointerdown', () => this.#state.exit(item))
    tile.addEventListener('pointerleave', () => this.#state.exit(item))
    tile.addEventListener('focusin', () => this.#state.enter(item))
    tile.addEventListener('focusout', () => this.#state.exit(item))
  }

  #syncAttention(): void {
    const expanded = this.#state.expanded
    for (const [item, tile] of this.#tiles) {
      tile.toggleAttribute('data-attended', this.#state.isAttended(item))
      tile.toggleAttribute('data-expanded', expanded === item)
    }
    this.#grid.toggleAttribute('inert', expanded !== null)
  }

  // ── The expanded surface ───────────────────────────────────────────────────────────────────

  #paddingPx(): number {
    const probe = document.createElement('div')
    probe.style.cssText = `position:absolute;visibility:hidden;width:${this.getAttribute('expanded-padding') ?? ConveySize.XLarge}`
    this.shadowRoot!.append(probe)
    const px = probe.getBoundingClientRect().width || 32
    probe.remove()
    return px
  }

  #setInsets(px: number): void {
    const s = this.#surface.style
    s.top = s.right = s.bottom = s.left = `${px}px`
  }

  #measureOrigin(item: T, padding: number): ConveyInsets {
    const tile = this.#tiles.get(item)
    const host = this.getBoundingClientRect()
    if (!tile || (host.width === 0 && host.height === 0)) {
      return { top: padding, right: padding, bottom: padding, left: padding }
    }
    return attentionOriginInsets(tile.getBoundingClientRect(), host)
  }

  async #openSurface(item: T): Promise<void> {
    const padding = this.#paddingPx()
    const from = this.#measureOrigin(item, padding)
    this.#expandedWrapper?.remove()
    const wrapper = document.createElement('div')
    wrapper.slot = 'expanded'
    wrapper.style.display = 'contents'
    const content = this.renderExpanded?.(item, () => this.collapse())
    if (content) wrapper.append(content)
    this.append(wrapper)
    this.#expandedWrapper = wrapper
    this.#setInsets(padding)
    this.#surface.hidden = false
    this.#animateInsets(from, { top: padding, right: padding, bottom: padding, left: padding })
    await this.#animation?.finished.catch(() => undefined)
    if (this.#state.expanded === item) {
      const focusable = wrapper.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ;(focusable ?? this.#surface).focus({ preventScroll: true })
    }
  }

  #animateInsets(from: ConveyInsets, to: ConveyInsets): void {
    this.#animation?.cancel()
    this.#animation = undefined
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    const frame = (i: ConveyInsets): Keyframe => ({ top: `${i.top}px`, right: `${i.right}px`, bottom: `${i.bottom}px`, left: `${i.left}px` })
    this.#animation = safeAnimate(this.#surface, [frame(from), frame(to)], { duration: durationMs, easing })
  }

  async #collapse(): Promise<void> {
    const item = this.#state.expanded
    if (item === null) return
    this.#collapsing = true
    const padding = this.#paddingPx()
    const to = this.#measureOrigin(item, padding)
    if (ConveyMotionPolicy.current !== 'rest') {
      this.#animateInsets({ top: padding, right: padding, bottom: padding, left: padding }, to)
      const s = this.#surface.style
      s.top = `${to.top}px`
      s.right = `${to.right}px`
      s.bottom = `${to.bottom}px`
      s.left = `${to.left}px`
      await this.#animation?.finished.catch(() => undefined)
    }
    this.#collapsing = false
    this.#closeSurfaceNow()
    const focus = this.#returnFocus ?? this.#tiles.get(item)?.querySelector<HTMLElement>('button, [href], [tabindex]') ?? null
    focus?.focus({ preventScroll: true })
    this.#returnFocus = null
  }

  #closeSurfaceNow(): void {
    this.#animation?.cancel()
    this.#animation = undefined
    this.#surface.hidden = true
    this.#expandedWrapper?.remove()
    this.#expandedWrapper = null
    this.#state.collapse()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-attention-grid')) {
  customElements.define('convey-attention-grid', ConveyAttentionGridElement)
}
