import { ConveyElementBase } from './base.js'
import { whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { upgradeProperties } from './upgrade.js'

/**
 * Partial readiness and hold-back for multi-item commitments: the web port of convey's
 * `ConveyStaging` (`ConveyStagingItem`, `conveyStagingPartition`, `ConveyStagingState`).
 *
 * It replaces the all-or-nothing Submit. When one item in a cart, a deploy or a batch is blocked,
 * the ready items can commit now, and the blocked one detaches into a held lane beside its reason,
 * where pressing it goes to fix it.
 *
 * ```ts
 * const state = new ConveyStagingState([
 *   { id: 'a', label: 'API Service', value: api, ready: true },
 *   { id: 'b', label: 'Worker', value: worker, ready: false, blockedReason: 'Missing secret' },
 * ])
 * staging.state = state
 * staging.addEventListener('convey-staging-resolve', (e) => escortTo(e.detail.item))
 * commitButton.disabled = !state.canCommitReady
 * ```
 *
 * Properties: `state` (a `ConveyStagingState`) and `items` (a shortcut: replaces the items of the
 * current state, making one if none). Event: `convey-staging-resolve` with `{ item }` when a held
 * row is pressed (Kotlin's `onResolveHeld`).
 *
 * Accessibility, as Kotlin's: a polite live region says "1 ready, 1 held back" whenever the split
 * changes; each held row is a button named "Worker held: Missing secret. Press to resolve". The
 * two lanes are lists. Kotlin draws no motion here, and neither does this.
 *
 * Jobs (`employment.jobs`): all six of Kotlin's, declared: Group, Separate, Report, Warn, Invite,
 * Locate.
 */

/** The jobs a staging surface does (`employment.jobs`). */
export const ConveyStagingJobs: readonly ConveyJob[] = Object.freeze(['group', 'separate', 'report', 'warn', 'invite', 'locate'])

/** One item in a multi-item commitment. */
export interface ConveyStagingItem<T = unknown> {
  readonly id: string
  readonly label: string
  readonly value: T
  readonly ready: boolean
  readonly blockedReason?: string | null | undefined
}

/** Pure partition of `items` into `[readyItems, heldItems]`, each in the order given. */
export function conveyStagingPartition<T>(
  items: readonly ConveyStagingItem<T>[],
): [ready: ConveyStagingItem<T>[], held: ConveyStagingItem<T>[]] {
  const ready: ConveyStagingItem<T>[] = []
  const held: ConveyStagingItem<T>[] = []
  for (const item of items) (item.ready ? ready : held).push(item)
  return [ready, held]
}

/** What the live region says: "2 ready, 1 held back". */
export function conveyStagingAnnouncement(readyCount: number, heldCount: number): string {
  return `${readyCount} ready, ${heldCount} held back`
}

/** A held row's accessible name. */
export function conveyStagingHeldLabel(item: ConveyStagingItem): string {
  return `${item.label} held: ${item.blockedReason ?? 'blocked'}. Press to resolve`
}

/** State holder for `<convey-staging>`. Subscribe with `onChange`. */
export class ConveyStagingState<T = unknown> {
  #items: readonly ConveyStagingItem<T>[]
  #listeners = new Set<() => void>()

  constructor(items: readonly ConveyStagingItem<T>[] = []) {
    this.#items = Object.freeze([...items])
  }

  get items(): readonly ConveyStagingItem<T>[] {
    return this.#items
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  updateItems(items: readonly ConveyStagingItem<T>[]): void {
    this.#items = Object.freeze([...items])
    for (const listener of [...this.#listeners]) listener()
  }

  get readyItems(): ConveyStagingItem<T>[] {
    return conveyStagingPartition(this.#items)[0]
  }

  get heldItems(): ConveyStagingItem<T>[] {
    return conveyStagingPartition(this.#items)[1]
  }

  get canCommitReady(): boolean {
    return this.readyItems.length > 0
  }
}

/** `detail` of `convey-staging-resolve`. */
export interface ConveyStagingResolveDetail<T = unknown> {
  readonly item: ConveyStagingItem<T>
}

export class ConveyStagingElement extends ConveyElementBase {
  #shadow: ShadowRoot
  #readyLane: HTMLElement
  #readyTitle: HTMLElement
  #readyList: HTMLElement
  #heldLane: HTMLElement
  #heldTitle: HTMLElement
  #heldList: HTMLElement
  #status: HTMLElement
  #state: ConveyStagingState = new ConveyStagingState()
  #unsubscribe: (() => void) | undefined
  #readyRows = new Map<string, HTMLElement>()
  #heldRows = new Map<string, HTMLElement>()
  #heldItems = new Map<string, ConveyStagingItem>()
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .lanes { display: flex; flex-direction: column; gap: 8px; width: 100%; }
        .lane { box-sizing: border-box; padding: 10px; color: ${ConveyColorVar.OnSurface}; ${followShape('surface', '12px')} }
        .lane[hidden] { display: none; }
        .ready { background: ${ConveyColorVar.SurfaceContainer}; }
        .held { border: 1px solid color-mix(in srgb, ${ConveyColorVar.Error} 50%, transparent); }
        .title { margin: 0 0 4px; font-size: 12px; font-weight: 600; }
        .held .title { margin-bottom: 6px; color: ${ConveyColorVar.Error}; }
        ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
        .held ul { gap: 6px; }
        .ready li { font-size: 13px; }
        .row {
          all: unset; box-sizing: border-box; display: flex; width: 100%; justify-content: space-between; align-items: center;
          gap: 12px; cursor: pointer; min-height: 24px; padding-block: 4px;
        }
        .row:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        .name { font-size: 13px; }
        .reason { font-size: 11px; color: ${ConveyColorVar.Error}; text-align: end; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="lanes" part="lanes">
        <section class="lane ready" part="ready" hidden>
          <p class="title" id="rt"></p>
          <ul aria-labelledby="rt"></ul>
        </section>
        <section class="lane held" part="held" hidden>
          <p class="title" id="ht"></p>
          <ul aria-labelledby="ht"></ul>
        </section>
      </div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    const lanes = this.#shadow.querySelectorAll<HTMLElement>('.lane')
    this.#readyLane = lanes[0]!
    this.#heldLane = lanes[1]!
    this.#readyTitle = this.#readyLane.querySelector('.title')!
    this.#heldTitle = this.#heldLane.querySelector('.title')!
    this.#readyList = this.#readyLane.querySelector('ul')!
    this.#heldList = this.#heldLane.querySelector('ul')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'items'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyStagingJobs))
    })
    this.#bind(this.#state)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
  }

  get state(): ConveyStagingState {
    return this.#state
  }

  set state(value: ConveyStagingState) {
    if (!(value instanceof ConveyStagingState)) throw new TypeError('<convey-staging>.state must be a ConveyStagingState.')
    this.#state = value
    if (this.isConnected) this.#bind(value)
  }

  get items(): readonly ConveyStagingItem[] {
    return this.#state.items
  }

  set items(value: readonly ConveyStagingItem[]) {
    this.#state.updateItems(value ?? [])
  }

  #bind(state: ConveyStagingState): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#render())
    this.#readyRows.clear()
    this.#heldRows.clear()
    this.#readyList.replaceChildren()
    this.#heldList.replaceChildren()
    this.#render()
  }

  #render(): void {
    const [ready, held] = conveyStagingPartition(this.#state.items)
    this.#readyLane.hidden = ready.length === 0
    this.#heldLane.hidden = held.length === 0
    this.#readyTitle.textContent = `Ready to commit (${ready.length})`
    this.#heldTitle.textContent = `Held back (${held.length})`

    sync(this.#readyList, this.#readyRows, ready, (item) => {
      const li = document.createElement('li')
      li.dataset.id = item.id
      li.textContent = item.label
      return li
    }, (li, item) => {
      if (li.textContent !== item.label) li.textContent = item.label
    })

    this.#heldItems = new Map(held.map((item) => [item.id, item]))
    sync(this.#heldList, this.#heldRows, held, (item) => {
      const li = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'row'
      button.setAttribute('part', 'held-row')
      button.dataset.id = item.id
      button.innerHTML = '<span class="name"></span><span class="reason"></span>'
      button.addEventListener('click', () => {
        const current = this.#heldItems.get(item.id)
        if (current === undefined) return
        this.dispatchEvent(
          new CustomEvent<ConveyStagingResolveDetail>('convey-staging-resolve', { bubbles: true, composed: true, detail: { item: current } }),
        )
      })
      li.append(button)
      return li
    }, (li, item) => {
      const button = li.firstElementChild as HTMLButtonElement
      button.querySelector('.name')!.textContent = item.label
      button.querySelector('.reason')!.textContent = item.blockedReason ?? 'Blocked'
      button.setAttribute('aria-label', conveyStagingHeldLabel(item))
    })
    this.#status.textContent = conveyStagingAnnouncement(ready.length, held.length)
  }
}

/** Keeps `list`'s children one per item, in order, reusing each item's element so focus survives. */
function sync<E extends HTMLElement>(
  list: HTMLElement,
  rows: Map<string, E>,
  items: readonly ConveyStagingItem[],
  make: (item: ConveyStagingItem) => E,
  update: (row: E, item: ConveyStagingItem) => void,
): void {
  const keep = new Set(items.map((i) => i.id))
  for (const [id, row] of rows) {
    if (keep.has(id)) continue
    row.remove()
    rows.delete(id)
  }
  items.forEach((item, index) => {
    let row = rows.get(item.id)
    if (row === undefined) {
      row = make(item)
      rows.set(item.id, row)
    }
    update(row, item)
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null)
  })
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-staging')) {
  customElements.define('convey-staging', ConveyStagingElement)
}
