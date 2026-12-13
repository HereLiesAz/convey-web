import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, SR_ONLY, alpha, employ, f32, playRefuse } from './invention-support.js'

/**
 * ConveySieve: faceted filtering with no dead ends. The web port of convey's `ConveySieve`.
 *
 * It replaces "No results found" empty states, greyed-out filter checkboxes and detached "(12)"
 * count badges (`benefit.principle`, `behavior.escort`, `behavior.ghost`): a faceted collection
 * knows the intersection of every candidate filter before the person clicks it. Each facet chip
 * draws its surviving yield proportion inside its own body. Pressing a facet that would produce
 * zero results never dead-ends: the first press shakes (`refuse`) and escorts attention to the
 * conflicting active facet(s); pressing it a second time performs an atomic pivot, dropping only
 * the conflicting facet(s) into a 10 s in-place Ghost chip so the pivot is trivially reversible.
 *
 * ```ts
 * const sieve = document.querySelector('convey-sieve') as ConveySieveElement<Issue, string>
 * sieve.items = issues
 * sieve.facets = [
 *   { key: 'open', label: 'Open', predicate: (i) => i.open },
 *   { key: 'closed', label: 'Closed', predicate: (i) => !i.open },
 * ]
 * sieve.addEventListener('convey-sieve-change', (e) => render(sieve.filteredItems))
 * ```
 *
 * Facets and items are script properties (a facet carries a predicate). Attributes: `label` (the
 * bar's accessible name, default "Filters"), `ghost-window-ms` (how long a dropped facet stays
 * recoverable, default 10000). Events: `convey-sieve-change` (`detail.activeKeys`,
 * `detail.filteredCount`, after any change to the selection) and `convey-sieve-press`
 * (`detail.result`, the `ConveySievePressResult` of a press).
 *
 * Each chip is a `role="checkbox"` button named "<label>, <n> matching" (convey's content
 * description) with its state ("selected", "not selected", "conflicts with active filter, press
 * twice to switch", "dropped, press to undo") as its description; a polite status region says what
 * an escort or a pivot did.
 */

/** Everything a sieve facet does (`employment.jobs`). */
export const ConveySieveJobs: readonly ConveyJob[] = ['report', 'group', 'warn', 'confirm', 'invite', 'locate']

/** One facet predicate over items of type `Item`. */
export interface ConveyFacetSpec<Item, Key> {
  readonly key: Key
  readonly label: string
  readonly predicate: (item: Item) => boolean
}

/** Live evaluation of one facet against the current active selection. */
export interface ConveyFacetEvaluation<Key> {
  readonly key: Key
  readonly label: string
  readonly active: boolean
  readonly matchingCount: number
  readonly yieldFraction: number
  readonly conflictingActiveKeys: ReadonlySet<Key>
}

/** Outcome of pressing a facet in `ConveySieveState.toggleOrEscort`. */
export type ConveySievePressResult<Key> =
  | { readonly kind: 'activated'; readonly key: Key }
  | { readonly kind: 'deactivated'; readonly key: Key }
  | { readonly kind: 'escorted-conflict'; readonly key: Key; readonly conflicts: ReadonlySet<Key> }
  | { readonly kind: 'pivoted'; readonly activated: Key; readonly droppedToGhost: ReadonlySet<Key> }

/** Pure yield proportion (0 to 1) for a facet chip's in-body fill (convey's `conveySieveYield`, in 32-bit float). */
export function conveySieveYield(matchingCount: number, totalCount: number): number {
  if (totalCount <= 0 || matchingCount <= 0) return 0
  return Math.min(1, Math.max(0, f32(f32(matchingCount) / f32(totalCount))))
}

/** The default Ghost window (convey's `ghostWindowMillis`). */
export const SIEVE_GHOST_WINDOW_MS = 10_000

/**
 * Pure state engine for `<convey-sieve>`: computes live intersection counts, identifies the minimal
 * conflicting active facets, and manages atomic pivots with recoverable Ghost facets.
 */
export class ConveySieveState<Item = unknown, Key = unknown> extends Emitter {
  #items: readonly Item[]
  #facets: readonly ConveyFacetSpec<Item, Key>[]
  #activeKeys: ReadonlySet<Key> = new Set()
  #pendingPivotKey: Key | undefined
  #escortedConflicts: ReadonlySet<Key> = new Set()
  /** droppedKey -> the keys that replaced it. */
  readonly #ghostDropped = new Map<Key, ReadonlySet<Key>>()
  readonly ghostWindowMillis: number

  constructor(
    items: readonly Item[],
    facets: readonly ConveyFacetSpec<Item, Key>[],
    ghostWindowMillis: number = SIEVE_GHOST_WINDOW_MS,
  ) {
    super()
    this.#items = items
    this.#facets = facets
    this.ghostWindowMillis = ghostWindowMillis
  }

  get activeKeys(): ReadonlySet<Key> {
    return this.#activeKeys
  }
  get pendingPivotKey(): Key | undefined {
    return this.#pendingPivotKey
  }
  get escortedConflicts(): ReadonlySet<Key> {
    return this.#escortedConflicts
  }
  /** Facet keys currently held as recoverable Ghosts after an atomic pivot. */
  get ghostDroppedKeys(): ReadonlySet<Key> {
    return new Set(this.#ghostDropped.keys())
  }

  updateData(items: readonly Item[], facets: readonly ConveyFacetSpec<Item, Key>[] = this.#facets): void {
    this.#items = items
    this.#facets = facets
    this.notify()
  }

  /** Items matching all currently active facets. */
  get filteredItems(): Item[] {
    if (this.#activeKeys.size === 0) return [...this.#items]
    const activeSpecs = this.#facets.filter((f) => this.#activeKeys.has(f.key))
    return this.#items.filter((item) => activeSpecs.every((s) => s.predicate(item)))
  }

  /** Live evaluation of every declared facet, in declaration order. */
  get evaluations(): Map<Key, ConveyFacetEvaluation<Key>> {
    const total = this.#items.length
    const specByKey = new Map<Key, ConveyFacetSpec<Item, Key>>()
    for (const f of this.#facets) specByKey.set(f.key, f)
    const out = new Map<Key, ConveyFacetEvaluation<Key>>()
    for (const spec of this.#facets) {
      const isActive = this.#activeKeys.has(spec.key)
      const candidateKeys = isActive ? this.#activeKeys : new Set([...this.#activeKeys, spec.key])
      const candidateSpecs = [...candidateKeys].flatMap((k) => {
        const s = specByKey.get(k)
        return s === undefined ? [] : [s]
      })
      const matches = this.#items.filter((item) => candidateSpecs.every((s) => s.predicate(item))).length
      let conflicts: ReadonlySet<Key> = new Set()
      if (!isActive && matches === 0 && this.#activeKeys.size > 0) {
        // Active keys that individually leave no overlap with this facet, or all of them when the contradiction is joint.
        const direct = new Set(
          [...this.#activeKeys].filter((activeKey) => {
            const activeSpec = specByKey.get(activeKey)
            if (activeSpec === undefined) return false
            return !this.#items.some((it) => spec.predicate(it) && activeSpec.predicate(it))
          }),
        )
        conflicts = direct.size > 0 ? direct : this.#activeKeys
      }
      out.set(spec.key, {
        key: spec.key,
        label: spec.label,
        active: isActive,
        matchingCount: matches,
        yieldFraction: conveySieveYield(matches, total),
        conflictingActiveKeys: conflicts,
      })
    }
    return out
  }

  /**
   * Toggles `key`. If activating `key` would yield 0 items: the first press records
   * `pendingPivotKey` and `escortedConflicts` and returns `escorted-conflict`; the second press
   * atomically drops the conflicting active key(s) into `ghostDroppedKeys` and activates `key`,
   * returning `pivoted`.
   */
  toggleOrEscort(key: Key): ConveySievePressResult<Key> {
    const evaluation = this.evaluations.get(key)
    if (evaluation === undefined) return { kind: 'deactivated', key }
    if (evaluation.active) {
      const next = new Set(this.#activeKeys)
      next.delete(key)
      this.#activeKeys = next
      this.#pendingPivotKey = undefined
      this.#escortedConflicts = new Set()
      this.notify()
      return { kind: 'deactivated', key }
    }
    if (evaluation.conflictingActiveKeys.size > 0) {
      if (this.#pendingPivotKey !== undefined && Object.is(this.#pendingPivotKey, key)) {
        const dropped = evaluation.conflictingActiveKeys
        const next = new Set(this.#activeKeys)
        for (const d of dropped) next.delete(d)
        next.add(key)
        this.#activeKeys = next
        for (const d of dropped) this.#ghostDropped.set(d, new Set([key]))
        this.#pendingPivotKey = undefined
        this.#escortedConflicts = new Set()
        this.notify()
        return { kind: 'pivoted', activated: key, droppedToGhost: dropped }
      }
      this.#pendingPivotKey = key
      this.#escortedConflicts = evaluation.conflictingActiveKeys
      this.notify()
      return { kind: 'escorted-conflict', key, conflicts: evaluation.conflictingActiveKeys }
    }
    this.#activeKeys = new Set([...this.#activeKeys, key])
    this.#pendingPivotKey = undefined
    this.#escortedConflicts = new Set()
    this.#ghostDropped.delete(key)
    this.notify()
    return { kind: 'activated', key }
  }

  /** Restores a Ghost-dropped facet, reversing the atomic pivot that dropped it. */
  restoreGhost(key: Key): void {
    const replacedBy = this.#ghostDropped.get(key)
    if (replacedBy === undefined) return
    this.#ghostDropped.delete(key)
    const next = new Set(this.#activeKeys)
    for (const r of replacedBy) next.delete(r)
    next.add(key)
    this.#activeKeys = next
    this.#pendingPivotKey = undefined
    this.#escortedConflicts = new Set()
    this.notify()
  }

  /** Lets a Ghost expire once its reversal window ends. */
  expireGhost(key: Key): void {
    if (this.#ghostDropped.delete(key)) this.notify()
  }
}

export interface ConveySieveChangeDetail<Key = unknown> {
  activeKeys: Key[]
  filteredCount: number
}

export class ConveySieveElement<Item = unknown, Key = unknown> extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label', 'ghost-window-ms']
  }

  #bar!: HTMLElement
  #status!: HTMLElement
  #items: readonly Item[] = []
  #facets: readonly ConveyFacetSpec<Item, Key>[] = []
  #state: ConveySieveState<Item, Key>
  #unsubscribe: (() => void) | undefined
  #buttons = new Map<Key, HTMLButtonElement>()
  #keyOf = new WeakMap<HTMLElement, Key>()
  #timers = new Map<Key, ReturnType<typeof setTimeout>>()
  #release: (() => void) | undefined
  #lastActive: ReadonlySet<Key> = new Set()

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .bar { display: flex; flex-wrap: wrap; gap: 0.5rem; }
        button { position: relative; font: inherit; font-size: 0.8125rem; color: inherit; background: transparent;
          border: 0; padding: 0; cursor: pointer; }
        button::after { content: ''; position: absolute; inset: -0.375rem; }
        button:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .body { position: relative; display: block; overflow: hidden; padding: 0.375rem 0.75rem;
          border: 1px solid ${alpha('currentColor', 22)}; ${followShape('control', '0.75rem')} }
        .fill { position: absolute; inset-block: 0; inset-inline-start: 0; width: 0; pointer-events: none;
          background: ${alpha(ConveyColorVar.Primary, 12)}; }
        .text { position: relative; }
        button[data-active] .fill { background: ${alpha(ConveyColorVar.Primary, 24)}; }
        button[data-active] .body { border-color: ${ConveyColorVar.Primary}; }
        button[data-ghost] .body { border-color: ${alpha('currentColor', 45)}; }
        button[data-conflict] .body { border-color: ${ConveyColorVar.Error}; }
        .status { ${SR_ONLY} }
      </style>
      <div class="bar" part="bar" role="group"></div>
      <div class="status" role="status" aria-live="polite" aria-atomic="true"></div>
    `
    this.#bar = shadow.querySelector('.bar')!
    this.#status = shadow.querySelector('.status')!
    this.#bar.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button')
      if (button) this.#press(this.#keyOf.get(button)!)
    })
    this.#state = new ConveySieveState<Item, Key>([], [])
    this.#subscribe()
  }

  /** The state this sieve reads and writes. Assigning one lets code (or a second view) share it. */
  get state(): ConveySieveState<Item, Key> {
    return this.#state
  }
  set state(value: ConveySieveState<Item, Key>) {
    this.#unsubscribe?.()
    this.#state = value
    this.#lastActive = value.activeKeys
    this.#subscribe()
    this.#render()
  }

  get items(): readonly Item[] {
    return this.#items
  }
  set items(value: readonly Item[]) {
    this.#items = value
    this.#state.updateData(value, this.#facets)
  }

  get facets(): readonly ConveyFacetSpec<Item, Key>[] {
    return this.#facets
  }
  set facets(value: readonly ConveyFacetSpec<Item, Key>[]) {
    this.#facets = value
    this.#state.updateData(this.#items, value)
  }

  /** Items matching every active facet. */
  get filteredItems(): Item[] {
    return this.#state.filteredItems
  }

  connectedCallback(): void {
    upgradeProperties(this, ['items', 'facets', 'state'])
    this.#release = employ(this, ConveySieveJobs)
    this.#syncLabel()
    this.#render()
  }

  disconnectedCallback(): void {
    this.#release?.()
    for (const t of this.#timers.values()) clearTimeout(t)
    this.#timers.clear()
  }

  attributeChangedCallback(name: string): void {
    if (name === 'label') this.#syncLabel()
    else if (name === 'ghost-window-ms') this.#rescheduleGhosts()
  }

  #ghostWindow(): number {
    const raw = this.getAttribute('ghost-window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n >= 0 ? n : this.#state.ghostWindowMillis
  }

  #syncLabel(): void {
    this.#bar.setAttribute('aria-label', this.getAttribute('label') ?? 'Filters')
  }

  #subscribe(): void {
    this.#unsubscribe = this.#state.onChange(() => {
      this.#render()
      const active = this.#state.activeKeys
      if (!sameSet(active, this.#lastActive)) {
        this.#lastActive = active
        this.dispatchEvent(
          new CustomEvent<ConveySieveChangeDetail<Key>>('convey-sieve-change', {
            detail: { activeKeys: [...active], filteredCount: this.#state.filteredItems.length },
            bubbles: true,
          }),
        )
      }
    })
  }

  #press(key: Key): void {
    const ghost = this.#state.ghostDroppedKeys.has(key) && !this.#state.activeKeys.has(key)
    if (ghost) {
      const label = this.#labelOf(key)
      this.#state.restoreGhost(key)
      this.#say(`${label} restored`)
      return
    }
    const result = this.#state.toggleOrEscort(key)
    if (result.kind === 'escorted-conflict') {
      const names = [...result.conflicts].map((k) => this.#labelOf(k)).join(', ')
      this.#say(`${this.#labelOf(key)} conflicts with ${names}. Press again to switch.`)
      const button = this.#buttons.get(key)
      if (button) void playRefuse(button, grammarOf(this), 5)
    } else if (result.kind === 'pivoted') {
      const names = [...result.droppedToGhost].map((k) => this.#labelOf(k)).join(', ')
      this.#say(`${this.#labelOf(key)} selected. ${names} dropped, press to undo.`)
    }
    this.dispatchEvent(new CustomEvent('convey-sieve-press', { detail: { result }, bubbles: true }))
  }

  #labelOf(key: Key): string {
    return this.#facets.find((f) => Object.is(f.key, key))?.label ?? String(key)
  }

  #say(text: string): void {
    this.#status.textContent = text
  }

  #rescheduleGhosts(): void {
    for (const t of this.#timers.values()) clearTimeout(t)
    this.#timers.clear()
    this.#render()
  }

  #render(): void {
    const evaluations = this.#state.evaluations
    const ghostKeys = this.#state.ghostDroppedKeys
    const escorted = this.#state.escortedConflicts
    let index = 0
    const live = new Set<Key>()
    for (const evaluation of evaluations.values()) {
      live.add(evaluation.key)
      let button = this.#buttons.get(evaluation.key)
      if (button === undefined) {
        button = document.createElement('button')
        button.type = 'button'
        button.setAttribute('role', 'checkbox')
        button.innerHTML = '<span class="body"><span class="fill"></span><span class="text"></span></span>'
        this.#buttons.set(evaluation.key, button)
        this.#keyOf.set(button, evaluation.key)
      }
      const isGhost = ghostKeys.has(evaluation.key) && !evaluation.active
      const conflictHighlighted = escorted.has(evaluation.key)
      button.toggleAttribute('data-active', evaluation.active)
      button.toggleAttribute('data-ghost', isGhost)
      button.toggleAttribute('data-conflict', conflictHighlighted)
      button.setAttribute('aria-checked', String(evaluation.active))
      button.setAttribute(
        'aria-label',
        isGhost ? `Restore ${evaluation.label} filter` : `${evaluation.label}, ${evaluation.matchingCount} matching`,
      )
      const stateText = isGhost
        ? 'dropped, press to undo'
        : evaluation.active
          ? 'selected'
          : evaluation.conflictingActiveKeys.size > 0
            ? 'conflicts with active filter, press twice to switch'
            : 'not selected'
      button.setAttribute('aria-description', stateText)
      button.dataset.state = stateText
      const fill = button.querySelector<HTMLElement>('.fill')!
      fill.style.width = isGhost || evaluation.yieldFraction <= 0 ? '0' : `${evaluation.yieldFraction * 100}%`
      button.querySelector<HTMLElement>('.text')!.textContent = isGhost ? `Undo ${evaluation.label}` : evaluation.label
      if (this.#bar.children[index] !== button) this.#bar.insertBefore(button, this.#bar.children[index] ?? null)
      index++
    }
    for (const [key, button] of this.#buttons) {
      if (!live.has(key)) {
        button.remove()
        this.#buttons.delete(key)
      }
    }
    this.#syncGhostTimers(ghostKeys)
  }

  /** Auto-expires each Ghost after the window; a restored or expired one's timer is dropped. */
  #syncGhostTimers(ghostKeys: ReadonlySet<Key>): void {
    for (const [key, timer] of this.#timers) {
      if (!ghostKeys.has(key)) {
        clearTimeout(timer)
        this.#timers.delete(key)
      }
    }
    if (!this.isConnected) return
    for (const key of ghostKeys) {
      if (this.#timers.has(key)) continue
      this.#timers.set(
        key,
        setTimeout(() => {
          this.#timers.delete(key)
          this.#state.expireGhost(key)
        }, this.#ghostWindow()),
      )
    }
  }
}

function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a.size !== b.size) return false
  for (const v of a) if (!b.has(v)) return false
  return true
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-sieve')) {
  customElements.define('convey-sieve', ConveySieveElement)
}
