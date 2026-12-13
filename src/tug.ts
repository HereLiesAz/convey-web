import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, SR_ONLY, alpha, employ, f32 } from './invention-support.js'

/**
 * ConveyTug: elastic blast-radius preview. The web port of convey's `ConveyTug`.
 *
 * It replaces cascade-warning modals ("Deleting this project will also remove 14 builds and 3
 * webhooks. Type the name to confirm"; `test.necessary-detail`, `reversibility.irreversible-opt-out`):
 * when you pull one thread in woven cloth, everything attached to it moves before anything tears.
 * Hovering, focusing or pressing a source pulls every visible dependent elastically toward it (the
 * grammar's `morph`, released with `dismiss`) and draws a tension filament (dashed when
 * reversible, solid when irreversible). Dependents that are off screen aggregate into a compact
 * `+N` pill at the host's bottom-end corner rather than being hidden or placed in a modal.
 *
 * ```html
 * <convey-tug>
 *   <button data-tug-source="project">Delete project</button>
 *   <p data-tug-dependent="build-1" data-tug-of="project" data-tug-label="Build 1">Build 1</p>
 *   <p data-tug-dependent="hook-1" data-tug-of="project" data-tug-label="Billing webhook">Billing webhook</p>
 * </convey-tug>
 * ```
 *
 * A descendant with `data-tug-source="id"` is a source (`data-tug-reversible="false"` makes its
 * filament solid); one with `data-tug-dependent="id"` and `data-tug-of="<source id>"` is dependent
 * on it, named by `data-tug-label` (default its text). Hover or focus applies light tension (0.35),
 * a pointer or Enter/Space press full tension (1). Under the `rest` motion policy
 * (`prefers-reduced-motion`) nothing leans: a pulled dependent takes a static error outline instead,
 * as in convey. The JS `state` (a `ConveyTugState`) is the single source of truth: `engage`,
 * `release`, `registerDependent` (for dependents with no element yet, which count as off screen) and
 * `importThreadLinks` work on it directly.
 *
 * The blast radius is announced politely ("Affects 3 items (1 off screen): ...") while a source is
 * engaged. The `+N` pill is a button ("N more affected off screen"); it dispatches
 * `convey-tug-jump` (`detail.link`, the first off-screen dependent) and calls `onJumpToOffscreen`.
 */

/** Everything a tug relationship does (`employment.jobs`). */
export const ConveyTugJobs: readonly ConveyJob[] = ['warn', 'report', 'group', 'locate', 'identify', 'receive']

/** One declared structural dependency between `dependentId` and `parentId`. */
export interface ConveyTugLink {
  readonly dependentId: string
  readonly parentId: string
  readonly label: string
}

export interface ConveyTugPoint {
  readonly x: number
  readonly y: number
}

/** Light tension (hover, focus) and full tension (press): convey's `0.35f` and `1f`. */
export const TUG_HOVER_TENSION = f32(0.35)
export const TUG_PRESS_TENSION = 1
/** How far a dependent leans at most, in px (convey's `8.dp`). */
export const TUG_MAX_DISPLACEMENT_PX = 8

/**
 * Pure elastic displacement vector for a dependent at `fromCenter` pulled toward a source at
 * `toCenter` under `tension` (0 to 1), capped at `maxDisplacementPx` and at a quarter of the
 * distance (convey's `conveyTugOffset`, in 32-bit float).
 */
export function conveyTugOffset(
  fromCenter: ConveyTugPoint,
  toCenter: ConveyTugPoint,
  tension: number,
  maxDisplacementPx: number,
): ConveyTugPoint {
  const t = Math.min(1, Math.max(0, f32(tension)))
  if (t <= 0 || maxDisplacementPx <= 0) return { x: 0, y: 0 }
  const dx = f32(f32(toCenter.x) - f32(fromCenter.x))
  const dy = f32(f32(toCenter.y) - f32(fromCenter.y))
  const dist = f32(Math.hypot(dx, dy))
  if (dist <= 0.001) return { x: 0, y: 0 }
  const mag = Math.min(f32(f32(maxDisplacementPx) * t), f32(dist * 0.25))
  return { x: f32(f32(dx / dist) * mag), y: f32(f32(dy / dist) * mag) }
}

/** Deterministic screen-reader announcement of the blast radius (`access.semantic-layer`). */
export function conveyTugAnnouncement(
  visibleDependents: readonly ConveyTugLink[],
  offscreenDependents: readonly ConveyTugLink[],
): string {
  const total = visibleDependents.length + offscreenDependents.length
  if (total === 0) return ''
  const preview = [...visibleDependents, ...offscreenDependents]
    .slice(0, 3)
    .map((l) => l.label)
    .join(', ')
  const extra = offscreenDependents.length > 0 ? ` (${offscreenDependents.length} off screen)` : ''
  const noun = total === 1 ? 'item' : 'items'
  return `Affects ${total} ${noun}${extra}: ${preview}`
}

/** A thread graph link as `ConveyThreadState` holds it: from a parent to a dependent. */
export interface ConveyTugThreadLink {
  readonly fromId: string
  readonly toId: string
}

/** State holder for `<convey-tug>`. */
export class ConveyTugState extends Emitter {
  #activeSourceId: string | null = null
  #tension = 0
  #activeReversible = true
  readonly #links = new Map<string, ConveyTugLink>()
  readonly #sourceCenters = new Map<string, ConveyTugPoint>()
  readonly #dependentCenters = new Map<string, ConveyTugPoint>()
  readonly #dependentOnScreen = new Map<string, boolean>()

  get activeSourceId(): string | null {
    return this.#activeSourceId
  }
  get tension(): number {
    return this.#tension
  }
  get activeReversible(): boolean {
    return this.#activeReversible
  }
  get links(): readonly ConveyTugLink[] {
    return [...this.#links.values()]
  }

  engage(sourceId: string, tension: number, reversible = true): void {
    if (sourceId.trim() === '') throw new Error('sourceId must not be blank')
    const next = Math.min(1, Math.max(0, f32(tension)))
    if (this.#activeSourceId === sourceId && this.#tension === next && this.#activeReversible === reversible) return
    this.#activeSourceId = sourceId
    this.#tension = next
    this.#activeReversible = reversible
    this.notify()
  }

  release(sourceId?: string): void {
    if (sourceId === undefined || this.#activeSourceId === sourceId) {
      if (this.#activeSourceId === null && this.#tension === 0) return
      this.#activeSourceId = null
      this.#tension = 0
      this.notify()
    }
  }

  registerDependent(link: ConveyTugLink): void {
    if (link.dependentId.trim() === '') throw new Error('dependentId must not be blank')
    if (link.parentId.trim() === '') throw new Error('parentId must not be blank')
    const old = this.#links.get(link.dependentId)
    this.#links.set(link.dependentId, link)
    if (old === undefined || old.parentId !== link.parentId || old.label !== link.label) this.notify()
  }

  unregisterDependent(dependentId: string): void {
    const had = this.#links.delete(dependentId)
    this.#dependentCenters.delete(dependentId)
    this.#dependentOnScreen.delete(dependentId)
    if (had) this.notify()
  }

  dependentsOf(parentId: string): ConveyTugLink[] {
    return [...this.#links.values()].filter((l) => l.parentId === parentId)
  }

  /** The layout center of a source (set by the element from its measured box). */
  setSourceCenter(id: string, center: ConveyTugPoint | null): void {
    if (center === null) this.#sourceCenters.delete(id)
    else this.#sourceCenters.set(id, center)
  }
  sourceCenter(id: string): ConveyTugPoint | undefined {
    return this.#sourceCenters.get(id)
  }

  /** The layout center of a dependent and whether its box overlaps the host; null when it has no element. */
  setDependentBounds(id: string, measured: { center: ConveyTugPoint; onScreen: boolean } | null): void {
    if (measured === null) {
      this.#dependentCenters.delete(id)
      this.#dependentOnScreen.delete(id)
    } else {
      this.#dependentCenters.set(id, measured.center)
      this.#dependentOnScreen.set(id, measured.onScreen)
    }
  }
  dependentCenter(id: string): ConveyTugPoint | undefined {
    return this.#dependentCenters.get(id)
  }
  /** True when the dependent has a measured box that overlaps the host. */
  isVisible(id: string): boolean {
    return this.#dependentOnScreen.get(id) === true
  }

  /** Imports relational links from a thread graph so gathering and cascade preview share one source of truth. */
  importThreadLinks(threadLinks: readonly ConveyTugThreadLink[], labelOf: (id: string) => string = (id) => id): void {
    for (const link of threadLinks) {
      this.registerDependent({ dependentId: link.toId, parentId: link.fromId, label: labelOf(link.toId) })
    }
  }
}

export interface ConveyTugJumpDetail {
  link: ConveyTugLink
}

export class ConveyTugElement extends ConveyElementBase {
  #state = new ConveyTugState()
  #unsubscribe: (() => void) | undefined
  #overlay!: SVGSVGElement
  #pill!: HTMLButtonElement
  #status!: HTMLElement
  #mutations: MutationObserver | undefined
  #resize: ResizeObserver | undefined
  #policy: (() => void) | undefined
  #sources = new Map<string, HTMLElement>()
  #dependents = new Map<string, HTMLElement>()
  #releases = new Map<HTMLElement, () => void>()
  #leaning = new Map<HTMLElement, number>()
  #pressed = false
  #hovered: string | null = null
  #focused: string | null = null
  #scheduled = false
  #offscreenFirst: ConveyTugLink | undefined
  /** Called with the first off-screen dependent when the `+N` pill is pressed. */
  onJumpToOffscreen: ((link: ConveyTugLink) => void) | null = null

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
        line { stroke: ${alpha(ConveyColorVar.Error, 55)}; stroke-width: 1; }
        line[data-reversible] { stroke-dasharray: 8 6; }
        button { position: absolute; inset-block-end: 0.75rem; inset-inline-end: 0.75rem; font: inherit; font-size: 0.75rem;
          padding: 0.25rem 0.625rem; border: 0; cursor: pointer; color: ${ConveyColorVar.OnErrorContainer};
          background: ${ConveyColorVar.ErrorContainer}; ${followShape('control', '0.75rem')} }
        button::after { content: ''; position: absolute; inset: -0.5rem; }
        button:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        button[hidden] { display: none; }
        .status { ${SR_ONLY} }
      </style>
      <slot></slot>
      <svg part="filaments" aria-hidden="true"></svg>
      <button type="button" part="pill" hidden></button>
      <div class="status" role="status" aria-live="polite" aria-atomic="true"></div>
    `
    this.#overlay = shadow.querySelector('svg')!
    this.#pill = shadow.querySelector('button')!
    this.#status = shadow.querySelector('.status')!
    this.#pill.addEventListener('click', () => {
      const link = this.#offscreenFirst
      if (link === undefined) return
      this.onJumpToOffscreen?.(link)
      this.dispatchEvent(new CustomEvent<ConveyTugJumpDetail>('convey-tug-jump', { detail: { link }, bubbles: true }))
    })
    this.#subscribe()
  }

  /** The state this host reads and writes. Assigning one lets code (or another host) share it. */
  get state(): ConveyTugState {
    return this.#state
  }
  set state(value: ConveyTugState) {
    this.#unsubscribe?.()
    this.#state = value
    this.#subscribe()
    this.#scan()
    this.#refresh(false)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'onJumpToOffscreen'])
    this.addEventListener('pointerover', this.#onOver)
    this.addEventListener('pointerout', this.#onOut)
    this.addEventListener('pointerdown', this.#onDown)
    this.addEventListener('focusin', this.#onFocusIn)
    this.addEventListener('focusout', this.#onFocusOut)
    this.addEventListener('keydown', this.#onKeyDown)
    this.addEventListener('keyup', this.#onKeyUp)
    window.addEventListener('pointerup', this.#onUp)
    window.addEventListener('pointercancel', this.#onUp)
    window.addEventListener('resize', this.#schedule)
    this.addEventListener('scroll', this.#schedule, true)
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#scan())
      this.#mutations.observe(this, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-tug-source', 'data-tug-dependent', 'data-tug-of', 'data-tug-label', 'data-tug-reversible'],
      })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(this.#schedule)
      this.#resize.observe(this)
    }
    this.#policy = ConveyMotionPolicy.subscribe(() => this.#refresh(false))
    this.#scan()
    this.#refresh(false)
  }

  disconnectedCallback(): void {
    this.removeEventListener('pointerover', this.#onOver)
    this.removeEventListener('pointerout', this.#onOut)
    this.removeEventListener('pointerdown', this.#onDown)
    this.removeEventListener('focusin', this.#onFocusIn)
    this.removeEventListener('focusout', this.#onFocusOut)
    this.removeEventListener('keydown', this.#onKeyDown)
    this.removeEventListener('keyup', this.#onKeyUp)
    window.removeEventListener('pointerup', this.#onUp)
    window.removeEventListener('pointercancel', this.#onUp)
    window.removeEventListener('resize', this.#schedule)
    this.removeEventListener('scroll', this.#schedule, true)
    this.#mutations?.disconnect()
    this.#resize?.disconnect()
    this.#policy?.()
    this.#policy = undefined
    for (const release of this.#releases.values()) release()
    this.#releases.clear()
    for (const id of this.#dependents.keys()) this.#state.unregisterDependent(id)
    this.#dependents.clear()
    this.#sources.clear()
    this.#state.release()
  }

  #subscribe(): void {
    this.#unsubscribe = this.#state.onChange(() => this.#refresh(true))
  }

  // ── Sources and dependents ─────────────────────────────────────────────────────────────────

  #scan(): void {
    const sources = new Map<string, HTMLElement>()
    for (const el of this.querySelectorAll<HTMLElement>('[data-tug-source]')) {
      const id = el.dataset.tugSource!
      if (id.trim() !== '' && !sources.has(id)) sources.set(id, el)
    }
    this.#sources = sources
    const found = new Map<string, HTMLElement>()
    for (const el of this.querySelectorAll<HTMLElement>('[data-tug-dependent]')) {
      const id = el.dataset.tugDependent!
      const of = el.dataset.tugOf ?? ''
      if (id.trim() === '' || of.trim() === '' || found.has(id)) continue
      found.set(id, el)
    }
    for (const [id, el] of this.#dependents) {
      if (found.get(id) !== el) {
        this.#releases.get(el)?.()
        this.#releases.delete(el)
        this.#state.unregisterDependent(id)
        el.style.transform = ''
        delete el.dataset.tug
      }
    }
    for (const [id, el] of found) {
      const label = (el.dataset.tugLabel ?? el.textContent ?? '').trim() || id
      this.#state.registerDependent({ dependentId: id, parentId: el.dataset.tugOf!, label })
      if (!this.#releases.has(el)) this.#releases.set(el, employ(el, ConveyTugJobs))
    }
    this.#dependents = found
    this.#schedule()
  }

  #sourceAt(target: EventTarget | null): string | null {
    const el = (target as Element | null)?.closest?.('[data-tug-source]') as HTMLElement | null
    return el && this.contains(el) ? (el.dataset.tugSource ?? null) : null
  }

  #reversible(id: string): boolean {
    return this.#sources.get(id)?.dataset.tugReversible !== 'false'
  }

  /** Mirrors convey's `when { pressed -> 1f; hovered || focused -> 0.35f; else -> release }`. */
  #resolveEngagement(): void {
    const id = this.#hovered ?? this.#focused
    const previous = this.#state.activeSourceId
    if (id === null) {
      if (previous !== null && this.#sources.has(previous)) this.#state.release(previous)
      return
    }
    if (previous !== null && previous !== id) this.#state.release(previous)
    this.#state.engage(id, this.#pressed ? TUG_PRESS_TENSION : TUG_HOVER_TENSION, this.#reversible(id))
  }

  #onOver = (e: Event): void => {
    const id = this.#sourceAt(e.target)
    if (id !== null && id !== this.#hovered) {
      this.#hovered = id
      this.#resolveEngagement()
    }
  }
  #onOut = (e: Event): void => {
    const id = this.#sourceAt(e.target)
    if (id !== null && id === this.#hovered) {
      const to = this.#sourceAt((e as PointerEvent).relatedTarget)
      if (to === id) return
      this.#hovered = null
      this.#resolveEngagement()
    }
  }
  #onDown = (e: Event): void => {
    if (this.#sourceAt(e.target) !== null) {
      this.#hovered = this.#sourceAt(e.target)
      this.#pressed = true
      this.#resolveEngagement()
    }
  }
  #onUp = (): void => {
    if (this.#pressed) {
      this.#pressed = false
      this.#resolveEngagement()
    }
  }
  #onFocusIn = (e: Event): void => {
    const id = this.#sourceAt(e.target)
    if (id !== null) {
      this.#focused = id
      this.#resolveEngagement()
    }
  }
  #onFocusOut = (e: Event): void => {
    const id = this.#sourceAt(e.target)
    if (id !== null && id === this.#focused) {
      this.#focused = null
      this.#pressed = false
      this.#resolveEngagement()
    }
  }
  #onKeyDown = (e: Event): void => {
    const key = (e as KeyboardEvent).key
    if ((key === 'Enter' || key === ' ') && this.#sourceAt(e.target) !== null && !this.#pressed) {
      this.#focused = this.#sourceAt(e.target)
      this.#pressed = true
      this.#resolveEngagement()
    }
  }
  #onKeyUp = (e: Event): void => {
    const key = (e as KeyboardEvent).key
    if ((key === 'Enter' || key === ' ') && this.#pressed) {
      this.#pressed = false
      this.#resolveEngagement()
    }
  }

  // ── Measuring and painting ─────────────────────────────────────────────────────────────────

  #schedule = (): void => {
    if (this.#scheduled) return
    this.#scheduled = true
    queueMicrotask(() => {
      this.#scheduled = false
      if (this.isConnected) this.#refresh(false)
    })
  }

  /** A box's center without the lean this element has applied to itself (convey measures before `graphicsLayer`). */
  #layoutCenter(el: HTMLElement): { center: ConveyTugPoint; rect: DOMRect } {
    const rect = el.getBoundingClientRect()
    let dx = 0
    let dy = 0
    const transform = getComputedStyle(el).transform
    if (transform && transform !== 'none' && typeof DOMMatrix !== 'undefined') {
      const m = new DOMMatrix(transform)
      dx = m.e
      dy = m.f
    }
    return { center: { x: rect.left + rect.width / 2 - dx, y: rect.top + rect.height / 2 - dy }, rect }
  }

  #refresh(animate: boolean): void {
    const state = this.#state
    const host = this.getBoundingClientRect()
    for (const [id, el] of this.#sources) {
      state.setSourceCenter(id, this.#layoutCenter(el).center)
    }
    for (const [id, el] of this.#dependents) {
      const { center, rect } = this.#layoutCenter(el)
      const overlaps = rect.right > host.left && rect.left < host.right && rect.bottom > host.top && rect.top < host.bottom
      state.setDependentBounds(id, { center, onScreen: overlaps })
    }
    const source = state.activeSourceId
    const all = source !== null ? state.dependentsOf(source) : []
    const visible = all.filter((l) => state.isVisible(l.dependentId))
    const offscreen = all.filter((l) => !visible.includes(l))
    const engaged = source !== null && state.tension > 0
    this.#status.textContent = engaged ? conveyTugAnnouncement(visible, offscreen) : ''

    this.#paintFilaments(host, engaged ? source : null, visible)
    this.#offscreenFirst = offscreen[0]
    const showPill = engaged && offscreen.length > 0
    this.#pill.hidden = !showPill
    if (showPill) {
      this.#pill.textContent = `+${offscreen.length}`
      this.#pill.setAttribute('aria-label', `${offscreen.length} more affected off screen`)
    }
    this.#paintLean(source, engaged, animate)
  }

  #paintFilaments(host: DOMRect, source: string | null, visible: readonly ConveyTugLink[]): void {
    const state = this.#state
    const origin = source !== null ? state.sourceCenter(source) : undefined
    if (source === null || origin === undefined || visible.length === 0) {
      this.#overlay.replaceChildren()
      return
    }
    const ns = 'http://www.w3.org/2000/svg'
    const lines = visible.flatMap((link) => {
      const target = state.dependentCenter(link.dependentId)
      if (target === undefined) return []
      const line = document.createElementNS(ns, 'line')
      line.setAttribute('x1', String(origin.x - host.left))
      line.setAttribute('y1', String(origin.y - host.top))
      line.setAttribute('x2', String(target.x - host.left))
      line.setAttribute('y2', String(target.y - host.top))
      if (state.activeReversible) line.setAttribute('data-reversible', '')
      return [line]
    })
    this.#overlay.replaceChildren(...lines)
  }

  /** Leans each dependent toward the engaged source (or releases it), or outlines it at `rest`. */
  #paintLean(source: string | null, engaged: boolean, animate: boolean): void {
    const state = this.#state
    const policy = ConveyMotionPolicy.current
    const grammar = grammarOf(this)
    for (const [id, el] of this.#dependents) {
      const link = state.links.find((l) => l.dependentId === id)
      const pulled = engaged && source !== null && link?.parentId === source
      const sourceCenter = link ? state.sourceCenter(link.parentId) : undefined
      const myCenter = state.dependentCenter(id)
      const offset =
        policy === 'rest' || !pulled || sourceCenter === undefined || myCenter === undefined
          ? { x: 0, y: 0 }
          : conveyTugOffset(myCenter, sourceCenter, state.tension, TUG_MAX_DISPLACEMENT_PX)
      const meaning = pulled ? 'morph' : 'dismiss'
      const { durationMs, easing } = toCss(grammar.get(meaning))
      const transform = offset.x === 0 && offset.y === 0 ? '' : `translate(${offset.x}px, ${offset.y}px)`
      if (pulled) el.dataset.tug = 'pulled'
      else delete el.dataset.tug
      animateChange(
        el,
        ['transform'],
        () => {
          el.style.transform = transform
          el.style.boxShadow = pulled && policy === 'rest' ? `inset 0 0 0 1px ${alpha(ConveyColorVar.Error, 70)}` : ''
        },
        { duration: durationMs, easing, animate },
      )
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-tug')) {
  customElements.define('convey-tug', ConveyTugElement)
}
