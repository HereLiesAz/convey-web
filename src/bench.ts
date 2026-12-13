import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { ConveyViolationError } from './weight.js'
import { upgradeProperty } from './upgrade.js'

/**
 * `ConveyBench` — a temporary side-by-side working surface for Master-Detail UIs; the web port of
 * convey's `ConveyBench`.
 *
 * It replaces opening twelve browser tabs and flipping back and forth: pull two or three items onto
 * the bench to compare or work between them without leaving the collection; releasing an item returns
 * it to its exact slot (`Return`).
 *
 * ```html
 * <convey-bench capacity="3"></convey-bench>
 * <script>
 *   bench.renderItem = (item, release) => `${item.label}: ${item.value}`
 *   bench.place({ id: 'pr-1', label: 'PR #1', value: 'Fix the build' })
 * </script>
 * ```
 *
 * The bench holds up to `capacity` items (default 3); placing one when it is full evicts the oldest
 * cleanly back to the collection (`ConveyBenchState.place`). Placing an item already on the bench is
 * a no-op. An empty bench renders nothing (the host is `display: none`). Each slot is a button:
 * pressing it, or Enter/Space on it, releases the item (a press that begins on a control inside the
 * item belongs to that control), and fires `convey-bench-release`; `renderItem(item, release)` draws
 * the slot's content and is handed the same release function Kotlin's `itemContent` gets.
 *
 * Semantics (`access.semantic-layer`): the bench is a `group` named "Working bench with N items", and a
 * polite live region says the same each time the count changes (Kotlin's `liveRegion = Polite`);
 * each slot is a `button` named "<label> on bench. Press to return to list".
 *
 * Reduced motion: when the bench's height changes as items come and go it animates (Kotlin's
 * `animateContentSize`, here the `morph` meaning); under `rest` it changes at once.
 *
 * Parity: Kotlin's content is a composable per item, here a function returning a `Node` or a string,
 * drawn inside the bench's shadow tree (style it with `::part(slot)`, `::part(bench)`). The bench's corners follow the
 * system's surface family (Kotlin's `14.dp` is the fallback), its slots keep their `10.dp`.
 *
 * Jobs (`employment.jobs`): Group, Report, Separate, Invite, Identify, Receive.
 *
 * Attributes: `capacity`. Properties: `state`, `renderItem`, `items`. Methods: `place`, `release`,
 * `clear`, `isOnBench`. Events: `convey-bench-change` (`{ items }`) after the bench's items change
 * and `convey-bench-release` (`{ item }`) when a person releases one.
 */

/** Everything a working bench does (`employment.jobs`). */
export const ConveyBenchJobs: readonly ConveyJob[] = Object.freeze([
  'group',
  'report',
  'separate',
  'invite',
  'identify',
  'receive',
])

/** One item temporarily placed on a bench (`ConveyBenchItem<T>`). */
export interface ConveyBenchItem<T = unknown> {
  readonly id: string
  readonly label: string
  readonly value: T
}

/**
 * State holder for a bench (`ConveyBenchState<T>`). Holds up to `capacity` items side by side
 * (default 3); placing a new item when full evicts the oldest one cleanly back to the collection.
 */
export class ConveyBenchState<T = unknown> {
  readonly capacity: number
  readonly #items: ConveyBenchItem<T>[] = []
  readonly #listeners = new Set<() => void>()

  constructor(capacity = 3) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new ConveyViolationError(`ConveyBench capacity must be at least 1, was ${capacity}`)
    }
    this.capacity = capacity
  }

  /** The items on the bench, oldest first. A copy: it does not change under you. */
  get items(): readonly ConveyBenchItem<T>[] {
    return [...this.#items]
  }

  isOnBench(id: string): boolean {
    return this.#items.some((item) => item.id === id)
  }

  /** Places `item` on the bench. No-op if already present; evicts the oldest if at `capacity`. */
  place(item: ConveyBenchItem<T>): void {
    if (this.isOnBench(item.id)) return
    if (this.#items.length >= this.capacity) this.#items.shift()
    this.#items.push(item)
    this.#emit()
  }

  /** Returns the item with `id` back to the collection: the item, or `null` when it was not on the bench. */
  release(id: string): ConveyBenchItem<T> | null {
    const index = this.#items.findIndex((item) => item.id === id)
    if (index < 0) return null
    const [item] = this.#items.splice(index, 1)
    this.#emit()
    return item!
  }

  clear(): void {
    if (this.#items.length === 0) return
    this.#items.length = 0
    this.#emit()
  }

  /** Calls `listener` after the items change. Returns the unsubscribe function. */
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

/** What the bench's accessible name and live announcement say (`contentDescription`). */
export function conveyBenchDescription(count: number): string {
  return `Working bench with ${count} items`
}

/** The name of one slot's button. */
export function conveyBenchSlotDescription(label: string): string {
  return `${label} on bench. Press to return to list`
}

/** `detail` of `convey-bench-change`. */
export interface ConveyBenchChangeDetail<T = unknown> {
  readonly items: readonly ConveyBenchItem<T>[]
}

/** `detail` of `convey-bench-release`. */
export interface ConveyBenchReleaseDetail<T = unknown> {
  readonly item: ConveyBenchItem<T>
}

const CONTROL_SELECTOR =
  'a[href], button, input, select, textarea, summary, [contenteditable=""], [contenteditable="true"], ' +
  '[role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="menuitem"], [tabindex]:not([tabindex="-1"])'

export class ConveyBenchElement<T = unknown> extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['capacity']
  }

  #shadow: ShadowRoot
  #bench: HTMLElement
  #status: HTMLElement
  #state: ConveyBenchState<T>
  #unsubscribe: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #render: ((item: ConveyBenchItem<T>, release: () => void) => Node | string) | undefined
  #lastDescription = ''
  #lastHeight = 0

  constructor() {
    super()
    this.#state = new ConveyBenchState<T>(this.#capacityFromAttribute())
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]), :host(:not([has-items])) { display: none; }
        .bench {
          box-sizing: border-box;
          display: flex;
          gap: 0.5rem;
          width: 100%;
          padding: 0.5rem;
          overflow: hidden;
          background: ${ConveyColorVar.SurfaceContainer};
          border: 1px solid color-mix(in srgb, ${ConveyColorVar.Primary} 35%, transparent);
          ${followShape('surface', '0.875rem')}
        }
        .slot {
          flex: 1 1 0;
          min-width: 0;
          box-sizing: border-box;
          padding: 0.5rem;
          border-radius: 0.625rem;
          background: ${ConveyColorVar.Surface};
          color: ${ConveyColorVar.OnSurface};
          cursor: pointer;
        }
        .slot:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="bench" part="bench" role="group"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#bench = this.#shadow.querySelector('.bench')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    upgradeProperty(this, 'state')
    upgradeProperty(this, 'renderItem')
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyBenchJobs))
    })
    this.#subscribe()
    this.#draw(false)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
  }

  attributeChangedCallback(name: string): void {
    if (name !== 'capacity') return
    // A different capacity is a different state; the newest items that fit carry over.
    const next = new ConveyBenchState<T>(this.#capacityFromAttribute())
    for (const item of this.#state.items.slice(-next.capacity)) next.place(item)
    this.state = next
  }

  #capacityFromAttribute(): number {
    const raw = this.getAttribute('capacity')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isInteger(n) && n >= 1 ? n : 3
  }

  /** The state the bench draws. Replace it to share one between benches or with your own code. */
  get state(): ConveyBenchState<T> {
    return this.#state
  }

  set state(state: ConveyBenchState<T>) {
    this.#state = state
    if (this.isConnected) {
      this.#subscribe()
      this.#draw(false)
    }
  }

  /** Draws one slot's content. Given the item and the function that releases it. Default: the label. */
  get renderItem(): ((item: ConveyBenchItem<T>, release: () => void) => Node | string) | undefined {
    return this.#render
  }

  set renderItem(fn: ((item: ConveyBenchItem<T>, release: () => void) => Node | string) | undefined) {
    this.#render = fn
    if (this.isConnected) this.#draw(false)
  }

  get items(): readonly ConveyBenchItem<T>[] {
    return this.#state.items
  }

  place(item: ConveyBenchItem<T>): void {
    this.#state.place(item)
  }

  release(id: string): ConveyBenchItem<T> | null {
    return this.#state.release(id)
  }

  clear(): void {
    this.#state.clear()
  }

  isOnBench(id: string): boolean {
    return this.#state.isOnBench(id)
  }

  #subscribe(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = this.#state.subscribe(() => {
      this.#draw(true)
      this.dispatchEvent(
        new CustomEvent<ConveyBenchChangeDetail<T>>('convey-bench-change', { detail: { items: this.#state.items } }),
      )
    })
  }

  #press(item: ConveyBenchItem<T>): void {
    if (this.#state.release(item.id)) {
      this.dispatchEvent(new CustomEvent<ConveyBenchReleaseDetail<T>>('convey-bench-release', { detail: { item } }))
    }
  }

  #draw(animate: boolean): void {
    const items = this.#state.items
    const before = this.#lastHeight
    this.toggleAttribute('has-items', items.length > 0)

    const slots = items.map((item) => {
      const slot = document.createElement('div')
      slot.className = 'slot'
      slot.setAttribute('part', 'slot')
      slot.setAttribute('role', 'button')
      slot.tabIndex = 0
      slot.dataset.id = item.id
      slot.setAttribute('aria-label', conveyBenchSlotDescription(item.label))
      const release = () => this.#press(item)
      const content = this.#render ? this.#render(item, release) : item.label
      slot.append(content)
      slot.addEventListener('click', (e) => {
        for (const node of e.composedPath()) {
          if (node === slot) break
          if (node instanceof Element && node.matches(CONTROL_SELECTOR)) return
        }
        release()
      })
      slot.addEventListener('keydown', (e) => {
        if (e.target !== slot) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          release()
        }
      })
      return slot
    })
    this.#bench.replaceChildren(...slots)

    const description = conveyBenchDescription(items.length)
    this.#bench.setAttribute('aria-label', description)
    if (items.length > 0 && description !== this.#lastDescription) this.#status.textContent = description
    if (items.length === 0) this.#status.textContent = ''
    this.#lastDescription = items.length > 0 ? description : ''

    const after = items.length > 0 ? this.#bench.getBoundingClientRect().height : 0
    this.#lastHeight = after
    if (animate && before > 0 && after > 0 && Math.abs(before - after) > 0.5) {
      const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
      safeAnimate(this.#bench, [{ height: `${before}px` }, { height: `${after}px` }], { duration: durationMs, easing })
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-bench')) {
  customElements.define('convey-bench', ConveyBenchElement)
}
