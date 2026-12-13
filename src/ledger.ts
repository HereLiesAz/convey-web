import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { upgradeProperties } from './upgrade.js'

/**
 * The live running consequence spine for multi-step commitments: the web port of convey's
 * `ConveyLedger` (`ConveyLedgerState`, `ConveyLedgerEntry`, `conveyLedgerSummary`).
 *
 * It replaces blind "Step 1 of 5" rails and the cost or scope surprise on the last screen. Every
 * choice made anywhere in the commitment updates the ledger in place (`alter`), so the exact
 * consequence (the total, the arrival date, the target environment, the blast radius) stays in view
 * while a person is still deciding.
 *
 * ```ts
 * const ledger = new ConveyLedgerState([{ id: 'sub', label: 'Subtotal', value: '$400' }])
 * ledger.put({ id: 'tot', label: 'Total', value: '$450', emphasized: true })
 * ```
 * ```html
 * <convey-ledger></convey-ledger>
 * <script>document.querySelector('convey-ledger').state = ledger</script>
 * ```
 *
 * `put` inserts a new line at the end or replaces the line with that `id` where it is: lines never
 * reorder. A changed value cross-fades in (`confirm`); under `rest` it is simply replaced. A ledger
 * with no entries draws nothing (the host is `display: none`), as Kotlin's composes nothing.
 *
 * Properties: `state` (a `ConveyLedgerState`; the element makes its own when none is given) and
 * `entries` (a shortcut that replaces `state` with a fresh one holding those lines).
 *
 * Accessibility, as Kotlin's merged node: the visible lines are hidden from assistive technology and
 * one polite live region (`role="status"`) carries `conveyLedgerSummary(entries)`, "Subtotal: $400,
 * Total: $450", so a change in any line is announced as the whole current consequence.
 *
 * Jobs (`employment.jobs`): all five of Kotlin's, declared (this port derives none): Report, Group,
 * Confirm, Identify, Receive.
 */

/** The jobs a consequence ledger does (`employment.jobs`). */
export const ConveyLedgerJobs: readonly ConveyJob[] = Object.freeze(['report', 'group', 'confirm', 'identify', 'receive'])

/** One live consequence line in a ledger. */
export interface ConveyLedgerEntry {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly emphasized?: boolean | undefined
}

/** Deterministic plain-text summary of `entries` for assistive technology (`access.semantic-layer`). */
export function conveyLedgerSummary(entries: readonly ConveyLedgerEntry[]): string {
  return entries.map((e) => `${e.label}: ${e.value}`).join(', ')
}

/** State holder for `<convey-ledger>`. Subscribe with `onChange`. */
export class ConveyLedgerState {
  #entries: readonly ConveyLedgerEntry[]
  #listeners = new Set<() => void>()

  constructor(initialEntries: readonly ConveyLedgerEntry[] = []) {
    this.#entries = Object.freeze([...initialEntries])
  }

  get entries(): readonly ConveyLedgerEntry[] {
    return this.#entries
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Inserts or updates `entry` in place, without reordering the existing lines. */
  put(entry: ConveyLedgerEntry): void {
    const index = this.#entries.findIndex((e) => e.id === entry.id)
    const next = [...this.#entries]
    if (index >= 0) next[index] = entry
    else next.push(entry)
    this.#set(next)
  }

  /** Removes the line `id`; true when there was one. */
  remove(id: string): boolean {
    const next = this.#entries.filter((e) => e.id !== id)
    if (next.length === this.#entries.length) return false
    this.#set(next)
    return true
  }

  entry(id: string): ConveyLedgerEntry | undefined {
    return this.#entries.find((e) => e.id === id)
  }

  #set(next: ConveyLedgerEntry[]): void {
    this.#entries = Object.freeze(next)
    for (const listener of [...this.#listeners]) listener()
  }
}

interface Row {
  readonly root: HTMLElement
  readonly label: HTMLElement
  readonly value: HTMLElement
}

export class ConveyLedgerElement extends ConveyElementBase {
  #shadow: ShadowRoot
  #list: HTMLElement
  #summary: HTMLElement
  #state = new ConveyLedgerState()
  #unsubscribe: (() => void) | undefined
  #rows = new Map<string, Row>()
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]), :host([data-empty]) { display: none; }
        .ledger {
          box-sizing: border-box; width: 100%; display: flex; flex-direction: column; gap: 6px; padding: 10px 14px;
          background: ${ConveyColorVar.SurfaceContainer}; color: ${ConveyColorVar.OnSurface};
          border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
          ${followShape('surface', '12px')}
        }
        .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
        .label { font-size: 12px; font-weight: 400; }
        .value { font-size: 13px; font-weight: 500; }
        .row[data-emphasized] .label { font-size: 14px; font-weight: 600; }
        .row[data-emphasized] .value { font-size: 15px; font-weight: 700; color: ${ConveyColorVar.Primary}; }
        .summary { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="ledger" part="ledger" aria-hidden="true"></div>
      <div class="summary" role="status" aria-live="polite"></div>
    `
    this.#list = this.#shadow.querySelector('.ledger')!
    this.#summary = this.#shadow.querySelector('.summary')!
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'entries'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyLedgerJobs))
    })
    this.#bind(this.#state, false)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
  }

  get state(): ConveyLedgerState {
    return this.#state
  }

  set state(value: ConveyLedgerState) {
    if (!(value instanceof ConveyLedgerState)) throw new TypeError('<convey-ledger>.state must be a ConveyLedgerState.')
    this.#state = value
    if (this.isConnected) this.#bind(value, false)
  }

  get entries(): readonly ConveyLedgerEntry[] {
    return this.#state.entries
  }

  set entries(value: readonly ConveyLedgerEntry[]) {
    this.state = new ConveyLedgerState(value ?? [])
  }

  #bind(state: ConveyLedgerState, animate: boolean): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#render(true))
    this.#rows.clear()
    this.#list.replaceChildren()
    this.#render(animate)
  }

  #render(animate: boolean): void {
    const entries = this.#state.entries
    const keep = new Set(entries.map((e) => e.id))
    for (const [id, row] of this.#rows) {
      if (keep.has(id)) continue
      row.root.remove()
      this.#rows.delete(id)
    }
    entries.forEach((entry, index) => {
      let row = this.#rows.get(entry.id)
      if (row === undefined) {
        row = this.#makeRow()
        this.#rows.set(entry.id, row)
      }
      row.root.toggleAttribute('data-emphasized', entry.emphasized === true)
      if (row.label.textContent !== entry.label) row.label.textContent = entry.label
      if (row.value.textContent !== entry.value) {
        const changed = row.value.textContent !== ''
        row.value.textContent = entry.value
        if (animate && changed) this.#fade(row.value)
      }
      if (this.#list.children[index] !== row.root) this.#list.insertBefore(row.root, this.#list.children[index] ?? null)
    })
    this.toggleAttribute('data-empty', entries.length === 0)
    this.#summary.textContent = entries.length === 0 ? '' : conveyLedgerSummary(entries)
  }

  #makeRow(): Row {
    const root = document.createElement('div')
    root.className = 'row'
    root.setAttribute('part', 'row')
    const label = document.createElement('span')
    label.className = 'label'
    label.setAttribute('part', 'label')
    const value = document.createElement('span')
    value.className = 'value'
    value.setAttribute('part', 'value')
    root.append(label, value)
    return { root, label, value }
  }

  #fade(el: HTMLElement): void {
    const { durationMs, easing } = toCss(grammarOf(this).get('confirm'))
    safeAnimate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: durationMs, easing })
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-ledger')) {
  customElements.define('convey-ledger', ConveyLedgerElement)
}
