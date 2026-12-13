import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { upgradeProperty } from './upgrade.js'

/**
 * `ConveyThread` — on-demand relational gathering for Master-Detail collections; the web port of
 * convey's `Modifier.conveyThreadItem`.
 *
 * It replaces flat lists that hide their links and the separate "Related items" tab: focusing or
 * holding any item draws its related cluster (replies, blockers, the same author, linked issues)
 * into prominence while the unrelated rows gently recede.
 *
 * ```html
 * <convey-thread>
 *   <div data-id="m1" tabindex="0">Original question</div>
 *   <div data-id="m2" tabindex="0">A reply</div>
 *   <div data-id="m9" tabindex="0">Something else</div>
 * </convey-thread>
 * <script>
 *   thread.links = [{ fromId: 'm1', toId: 'm2', relation: 'reply' }]
 * </script>
 * ```
 *
 * The rows are the element's descendants with a `data-id`. While one is the anchor, each row carries
 * `thread-posture`: `anchor` (this row: scaled up `1.015`, a 2px primary border), `related` (linked to
 * it in either direction: `1.005`, a 1px border at 60%), `receded` (any other row: `0.985`) — the
 * numbers of `conveyThreadScale`. With no anchor every row is `neutral`. Scale animates with the
 * grammar (`dismiss` for a row that recedes, `reveal` for the others); borders are outlines drawn
 * inside the row, which is given `10px` corners while it carries one.
 *
 * **What gathers.** Focus entering a row gathers it, focus leaving the thread releases it, and holding
 * a press on a row for `hold-ms` (default 400, Compose's own long-press time) gathers it until the
 * press ends. Put `manual` on the element to turn both off and drive it yourself with `gather(id)` and
 * `release()`. `convey-thread-change` fires with `{ anchorId }` whenever the anchor changes.
 *
 * Reduced motion: under `rest` rows do not scale (Kotlin's target is `1f`), though the borders still
 * say who is related. The scale also follows a policy change while a thread is gathered.
 *
 * Parity: Kotlin's modifier takes the state from `rememberConveyThreadState`; this element owns one
 * unless given `state`. `ConveyThreadState.updateLinks` is the `links` property here.
 * Kotlin has no semantics on a thread row; nor does this.
 *
 * Jobs (`employment.jobs`): Group, Report, Locate, Identify (the element carries them for its rows).
 *
 * Attributes: `hold-ms`, `manual`. Properties: `links`, `state`, `anchorId`. Methods: `gather`,
 * `release`, `postureOf`.
 */

/** Everything a thread relationship does (`employment.jobs`). */
export const ConveyThreadJobs: readonly ConveyJob[] = Object.freeze(['group', 'report', 'locate', 'identify'])

/** An undirected or directed link between two collection items (`ConveyThreadLink`). */
export interface ConveyThreadLink {
  readonly fromId: string
  readonly toId: string
  readonly relation: string
}

/** Posture of an item relative to the currently focused thread anchor (`ConveyThreadPosture`). */
export type ConveyThreadPosture = 'neutral' | 'anchor' | 'related' | 'receded'

/** The scale a row at `posture` rests at: anchor 1.015, related 1.005, neutral 1, receded 0.985. */
export function conveyThreadScale(posture: ConveyThreadPosture): number {
  switch (posture) {
    case 'anchor':
      return 1.015
    case 'related':
      return 1.005
    case 'neutral':
      return 1
    case 'receded':
      return 0.985
  }
}

/** State holder for a thread (`ConveyThreadState`). */
export class ConveyThreadState {
  #links: readonly ConveyThreadLink[]
  #anchorId: string | null = null
  readonly #listeners = new Set<() => void>()

  constructor(links: readonly ConveyThreadLink[] = []) {
    this.#links = [...links]
  }

  /** The id of the active anchor, or `null` when no thread is gathered. */
  get anchorId(): string | null {
    return this.#anchorId
  }

  get links(): readonly ConveyThreadLink[] {
    return this.#links
  }

  updateLinks(links: readonly ConveyThreadLink[]): void {
    this.#links = [...links]
    this.#emit()
  }

  /** Sets `id` as the active thread anchor, gathering its related items. */
  gather(id: string): void {
    if (this.#anchorId === id) return
    this.#anchorId = id
    this.#emit()
  }

  /** Releases the active thread so every item returns to `neutral`. */
  release(): void {
    if (this.#anchorId === null) return
    this.#anchorId = null
    this.#emit()
  }

  /** All item ids directly linked to `id`, in either direction. */
  relatedTo(id: string): ReadonlySet<string> {
    const related = new Set<string>()
    for (const link of this.#links) {
      if (link.fromId === id) related.add(link.toId)
      if (link.toId === id) related.add(link.fromId)
    }
    return related
  }

  /** Current posture of `id`. */
  postureOf(id: string): ConveyThreadPosture {
    const anchor = this.#anchorId
    if (anchor === null) return 'neutral'
    if (id === anchor) return 'anchor'
    if (this.relatedTo(anchor).has(id)) return 'related'
    return 'receded'
  }

  /** Calls `listener` after the anchor or the links change. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #emit(): void {
    for (const listener of [...this.#listeners]) listener()
  }
}

/** `detail` of `convey-thread-change`. */
export interface ConveyThreadChangeDetail {
  readonly anchorId: string | null
}

const DEFAULT_HOLD_MS = 400

export class ConveyThreadElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['manual', 'hold-ms']
  }

  #state = new ConveyThreadState()
  #unsubscribe: (() => void) | undefined
  #unsubscribePolicy: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #mutations: MutationObserver | undefined
  #holdTimer: ReturnType<typeof setTimeout> | undefined
  #heldBy: string | undefined
  #emittedAnchor: string | null = null
  #shown = new WeakMap<HTMLElement, ConveyThreadPosture>()

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>:host { display: block; } :host([hidden]) { display: none; }</style><slot></slot>`
    shadow.addEventListener('slotchange', () => this.#apply(false))
    this.addEventListener('focusin', this.#onFocusIn)
    this.addEventListener('focusout', this.#onFocusOut)
    this.addEventListener('pointerdown', this.#onPointerDown)
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) this.addEventListener(type, this.#onPointerEnd)
  }

  connectedCallback(): void {
    upgradeProperty(this, 'state')
    upgradeProperty(this, 'links')
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyThreadJobs))
    })
    this.#subscribe()
    // Under `rest` the scale is 1 and an anchor must not leave rows scaled; follow the policy live.
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => this.#apply(false))
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#apply(false))
      this.#mutations.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] })
    }
    this.#apply(false)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    this.#mutations?.disconnect()
    this.#mutations = undefined
    this.#endHold()
  }

  attributeChangedCallback(name: string): void {
    if (name === 'manual' && this.hasAttribute('manual')) this.#endHold()
  }

  get state(): ConveyThreadState {
    return this.#state
  }

  set state(state: ConveyThreadState) {
    this.#state = state
    if (this.isConnected) {
      this.#subscribe()
      this.#apply(false)
    }
  }

  get links(): readonly ConveyThreadLink[] {
    return this.#state.links
  }

  set links(links: readonly ConveyThreadLink[]) {
    this.#state.updateLinks(links)
  }

  get anchorId(): string | null {
    return this.#state.anchorId
  }

  gather(id: string): void {
    this.#state.gather(id)
  }

  release(): void {
    this.#endHold()
    this.#state.release()
  }

  postureOf(id: string): ConveyThreadPosture {
    return this.#state.postureOf(id)
  }

  #subscribe(): void {
    this.#unsubscribe?.()
    this.#emittedAnchor = this.#state.anchorId
    this.#unsubscribe = this.#state.subscribe(() => {
      this.#apply(true)
      const anchorId = this.#state.anchorId
      if (anchorId !== this.#emittedAnchor) {
        this.#emittedAnchor = anchorId
        this.dispatchEvent(new CustomEvent<ConveyThreadChangeDetail>('convey-thread-change', { detail: { anchorId } }))
      }
    })
  }

  #rowOf(target: EventTarget | null): HTMLElement | null {
    const row = target instanceof Element ? target.closest<HTMLElement>('[data-id]') : null
    return row && this.contains(row) ? row : null
  }

  readonly #onFocusIn = (e: FocusEvent): void => {
    if (this.hasAttribute('manual')) return
    const row = this.#rowOf(e.target)
    if (row?.dataset.id) this.#state.gather(row.dataset.id)
  }

  readonly #onFocusOut = (e: FocusEvent): void => {
    if (this.hasAttribute('manual')) return
    const next = e.relatedTarget
    // Focus moving to another row gathers that one; only leaving the thread releases it.
    if (next instanceof Node && this.contains(next) && this.#rowOf(next)) return
    if (this.#heldBy === undefined) this.#state.release()
  }

  readonly #onPointerDown = (e: PointerEvent): void => {
    if (this.hasAttribute('manual')) return
    const row = this.#rowOf(e.target)
    const id = row?.dataset.id
    if (!id) return
    this.#endHold()
    const raw = this.getAttribute('hold-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    const ms = Number.isFinite(n) && n >= 0 ? n : DEFAULT_HOLD_MS
    this.#holdTimer = setTimeout(() => {
      this.#holdTimer = undefined
      this.#heldBy = id
      this.#state.gather(id)
    }, ms)
  }

  readonly #onPointerEnd = (): void => {
    const held = this.#heldBy
    this.#endHold()
    // A hold gathered it, so its end lets go, unless focus is keeping another row gathered.
    if (held !== undefined && !this.hasAttribute('manual')) {
      const root = this.getRootNode() as Document | ShadowRoot
      const active = this.#rowOf(root.activeElement ?? null)
      if (active?.dataset.id) this.#state.gather(active.dataset.id)
      else this.#state.release()
    }
  }

  #endHold(): void {
    if (this.#holdTimer !== undefined) clearTimeout(this.#holdTimer)
    this.#holdTimer = undefined
    this.#heldBy = undefined
  }

  /** Paints each row's posture: the attribute, the scale and the border. */
  #apply(animate: boolean): void {
    const grammar = grammarOf(this)
    const rest = ConveyMotionPolicy.current === 'rest'
    for (const row of this.querySelectorAll<HTMLElement>('[data-id]')) {
      const id = row.dataset.id!
      const posture = this.#state.postureOf(id)
      const previous = this.#shown.get(row)
      this.#shown.set(row, posture)
      if (row.getAttribute('thread-posture') !== posture) row.setAttribute('thread-posture', posture)

      const scale = rest ? 1 : conveyThreadScale(posture)
      const { durationMs, easing } = toCss(grammar.get(posture === 'receded' ? 'dismiss' : 'reveal'))
      animateChange(
        row,
        ['scale'],
        () => {
          row.style.scale = String(scale)
        },
        { duration: durationMs, easing, animate: animate && previous !== undefined },
      )

      if (posture === 'anchor') {
        row.style.outline = `2px solid ${ConveyColorVar.Primary}`
        row.style.outlineOffset = '-2px'
        row.style.borderRadius = '0.625rem'
      } else if (posture === 'related') {
        row.style.outline = `1px solid color-mix(in srgb, ${ConveyColorVar.Primary} 60%, transparent)`
        row.style.outlineOffset = '-1px'
        row.style.borderRadius = '0.625rem'
      } else {
        row.style.removeProperty('outline')
        row.style.removeProperty('outline-offset')
        row.style.removeProperty('border-radius')
      }
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-thread')) {
  customElements.define('convey-thread', ConveyThreadElement)
}
