import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import { Emitter, alpha, employ } from './invention-support.js'

/**
 * ConveyShortlist: live convergence pool for exploration and comparison UIs. The web port of
 * convey's `ConveyShortlist`.
 *
 * It replaces the favourites graveyard and the "Compare" checkboxes: the active candidates stay on
 * the surface so you can narrow from 8 to 3 to 1 in one flow. Knocking a candidate out leaves a
 * reversible Ghost in place for a window (`behavior.ghost`, 10 s as in convey).
 *
 * ```html
 * <convey-shortlist id="pool" ghost-window-ms="10000"></convey-shortlist>
 * <script>
 *   const pool = document.getElementById('pool')
 *   pool.state.add({ id: 'a', label: 'Option A', value: a })
 *   pool.addEventListener('convey-shortlist-change', (e) => console.log(e.detail.winner))
 * </script>
 * ```
 *
 * Each candidate is a button ("Option A ×", name "Option A. Press to remove from shortlist");
 * the last one left is the winner ("Option A ★"). A knocked-out candidate becomes an "Undo Option A"
 * button (name "Restore Option A to shortlist") until its window passes. A polite live region
 * says "Shortlist with N candidates" or "Converged on X". The element is hidden while it holds
 * nothing. Reduced motion: nothing here animates, so nothing changes.
 *
 * Attribute: `ghost-window-ms` (default 10000, the window a Ghost stays recoverable; read when
 * the element makes its own state, so set it before assigning `state`, or build your own
 * `ConveyShortlistState`). Properties: `state`. Events: `convey-shortlist-change`
 * (`detail.active`, `detail.ghosts`, `detail.winner`).
 *
 * Differences from convey: a Ghost's window does not run while its Undo button holds focus (the
 * way `<convey-reversal>`'s does not), because a timer a person did not choose should not take the
 * button from under a keyboard; focus moves to the Undo button on a knock-out and back to the
 * candidate on a restore.
 */

/** Everything a shortlist does (`employment.jobs`). */
export const ConveyShortlistJobs: readonly ConveyJob[] = ['group', 'report', 'confirm', 'invite', 'identify', 'receive']

/** convey's default Ghost window. */
export const SHORTLIST_GHOST_WINDOW_MS = 10_000

/** One candidate inside a `ConveyShortlistState`. */
export interface ConveyShortlistItem<T = unknown> {
  readonly id: string
  readonly label: string
  readonly value: T
}

/** State holder for `<convey-shortlist>`: the active pool and its recoverable Ghosts. */
export class ConveyShortlistState<T = unknown> extends Emitter {
  #active: ConveyShortlistItem<T>[] = []
  #ghosts: ConveyShortlistItem<T>[] = []
  readonly ghostWindowMillis: number

  constructor(ghostWindowMillis: number = SHORTLIST_GHOST_WINDOW_MS) {
    super()
    this.ghostWindowMillis = ghostWindowMillis
  }

  get activeItems(): readonly ConveyShortlistItem<T>[] {
    return this.#active
  }
  get ghostItems(): readonly ConveyShortlistItem<T>[] {
    return this.#ghosts
  }
  /** The single remaining candidate once the pool has converged, else `null`. */
  get winner(): ConveyShortlistItem<T> | null {
    return this.#active.length === 1 ? this.#active[0]! : null
  }

  /** Adds `item` (dropping a Ghost of the same id); an id already active is left alone. */
  add(item: ConveyShortlistItem<T>): void {
    this.#ghosts = this.#ghosts.filter((g) => g.id !== item.id)
    if (!this.#active.some((a) => a.id === item.id)) this.#active = [...this.#active, item]
    this.notify()
  }

  /** Knocks `id` out of the active pool into a reversible Ghost. False when it is not active. */
  knockOut(id: string): boolean {
    const index = this.#active.findIndex((a) => a.id === id)
    if (index < 0) return false
    const removed = this.#active[index]!
    this.#active = this.#active.filter((_, i) => i !== index)
    this.#ghosts = [...this.#ghosts, removed]
    this.notify()
    return true
  }

  /** Restores a knocked-out Ghost into the active pool (at the end). False when none has that id. */
  restoreGhost(id: string): boolean {
    const index = this.#ghosts.findIndex((g) => g.id === id)
    if (index < 0) return false
    const restored = this.#ghosts[index]!
    this.#ghosts = this.#ghosts.filter((_, i) => i !== index)
    this.#active = [...this.#active, restored]
    this.notify()
    return true
  }

  /** Lets a Ghost go. */
  expireGhost(id: string): void {
    if (!this.#ghosts.some((g) => g.id === id)) return
    this.#ghosts = this.#ghosts.filter((g) => g.id !== id)
    this.notify()
  }
}

/** What the live region announces (convey's `contentDescription`). */
export function shortlistDescription(activeCount: number, winnerLabel: string | null): string {
  return winnerLabel !== null ? `Converged on ${winnerLabel}` : `Shortlist with ${activeCount} candidates`
}

export interface ConveyShortlistChangeDetail<T = unknown> {
  active: readonly ConveyShortlistItem<T>[]
  ghosts: readonly ConveyShortlistItem<T>[]
  winner: ConveyShortlistItem<T> | null
}

export class ConveyShortlistElement<T = unknown> extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['ghost-window-ms']
  }

  #root!: HTMLElement
  #status!: HTMLElement
  #state: ConveyShortlistState<T> | undefined
  #unsubscribe: (() => void) | undefined
  #release: (() => void) | undefined
  #timers = new Map<string, ReturnType<typeof setTimeout>>()
  #paused = new Set<string>()
  #focusKey: string | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]), :host([empty]) { display: none; }
        .pool { display: flex; flex-wrap: wrap; gap: 0.5rem; }
        button {
          font: inherit; color: inherit; cursor: pointer; padding: 0.375rem 0.625rem;
          ${followShape('control', '0.625rem')}
        }
        .item {
          font-size: 0.8125rem; background: ${ConveyColorVar.SurfaceContainerHigh};
          border: 1px solid ${alpha(ConveyColorVar.Primary, 40)};
        }
        .item[data-winner] { background: ${ConveyColorVar.PrimaryContainer}; color: ${ConveyColorVar.OnPrimaryContainer}; }
        .ghost { font-size: 0.75rem; background: transparent; border: 1px solid ${alpha('currentColor', 35)}; }
        .status { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      </style>
      <div class="pool" part="pool"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#root = shadow.querySelector('.pool')!
    this.#status = shadow.querySelector('.status')!
    this.#root.addEventListener('click', (e) => this.#onClick(e))
    this.#root.addEventListener('focusin', (e) => this.#onFocus(e, true))
    this.#root.addEventListener('focusout', (e) => this.#onFocus(e, false))
  }

  get state(): ConveyShortlistState<T> {
    if (!this.#state) this.state = new ConveyShortlistState<T>(this.#windowMs())
    return this.#state!
  }
  set state(value: ConveyShortlistState<T>) {
    this.#unsubscribe?.()
    this.#clearTimers()
    this.#state = value
    this.#unsubscribe = value.onChange(() => this.#changed())
    this.#render()
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
    this.#release = employ(this, ConveyShortlistJobs)
    void this.state
    this.#render()
  }

  disconnectedCallback(): void {
    this.#release?.()
    this.#clearTimers()
  }

  #windowMs(): number {
    const n = Number(this.getAttribute('ghost-window-ms'))
    return this.hasAttribute('ghost-window-ms') && Number.isFinite(n) && n >= 0 ? n : SHORTLIST_GHOST_WINDOW_MS
  }

  #changed(): void {
    this.#render()
    const state = this.#state!
    this.dispatchEvent(
      new CustomEvent<ConveyShortlistChangeDetail<T>>('convey-shortlist-change', {
        detail: { active: state.activeItems, ghosts: state.ghostItems, winner: state.winner },
        bubbles: true,
      }),
    )
  }

  #onClick(e: Event): void {
    const button = (e.target as Element).closest('button[data-id]') as HTMLElement | null
    if (!button || !this.#state) return
    const id = button.dataset.id!
    if (button.dataset.kind === 'ghost') {
      this.#focusKey = `item:${id}`
      this.#state.restoreGhost(id)
    } else {
      this.#focusKey = `ghost:${id}`
      this.#state.knockOut(id)
    }
  }

  #onFocus(e: Event, entering: boolean): void {
    const button = (e.target as Element).closest('button[data-kind="ghost"]') as HTMLElement | null
    if (!button) return
    const id = button.dataset.id!
    if (entering) {
      this.#paused.add(id)
      this.#stopTimer(id)
    } else {
      this.#paused.delete(id)
      if (this.#state?.ghostItems.some((g) => g.id === id)) this.#startTimer(id)
    }
  }

  #stopTimer(id: string): void {
    const t = this.#timers.get(id)
    if (t !== undefined) clearTimeout(t)
    this.#timers.delete(id)
  }

  #startTimer(id: string): void {
    this.#stopTimer(id)
    this.#timers.set(
      id,
      setTimeout(() => {
        this.#timers.delete(id)
        this.#state?.expireGhost(id)
      }, this.#state!.ghostWindowMillis),
    )
  }

  #clearTimers(): void {
    for (const t of this.#timers.values()) clearTimeout(t)
    this.#timers.clear()
    this.#paused.clear()
  }

  #render(): void {
    const state = this.#state
    if (!state) return
    const winner = state.winner
    this.toggleAttribute('empty', state.activeItems.length === 0 && state.ghostItems.length === 0)

    const nodes: HTMLElement[] = []
    for (const item of state.activeItems) {
      const isWinner = winner?.id === item.id
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'item'
      button.dataset.id = item.id
      button.dataset.kind = 'item'
      button.toggleAttribute('data-winner', isWinner)
      button.textContent = isWinner ? `${item.label} ★` : `${item.label} ×`
      button.setAttribute('aria-label', `${item.label}. Press to remove from shortlist`)
      nodes.push(button)
    }
    for (const ghost of state.ghostItems) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'ghost'
      button.dataset.id = ghost.id
      button.dataset.kind = 'ghost'
      button.textContent = `Undo ${ghost.label}`
      button.setAttribute('aria-label', `Restore ${ghost.label} to shortlist`)
      nodes.push(button)
    }
    this.#root.replaceChildren(...nodes)

    // A Ghost's window: one timer per Ghost, started when it appears, dropped when it goes.
    const ghostIds = new Set(state.ghostItems.map((g) => g.id))
    for (const id of [...this.#timers.keys()]) if (!ghostIds.has(id)) this.#stopTimer(id)
    for (const id of ghostIds) if (!this.#timers.has(id) && !this.#paused.has(id)) this.#startTimer(id)
    for (const id of [...this.#paused]) if (!ghostIds.has(id)) this.#paused.delete(id)

    this.#status.textContent =
      state.activeItems.length === 0 && state.ghostItems.length === 0
        ? ''
        : shortlistDescription(state.activeItems.length, winner?.label ?? null)

    if (this.#focusKey) {
      const [kind, id] = this.#focusKey.split(/:(.*)/s)
      this.#focusKey = undefined
      const target = [...this.#root.querySelectorAll<HTMLElement>('button')].find(
        (b) => b.dataset.kind === kind && b.dataset.id === id,
      )
      target?.focus()
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-shortlist')) {
  customElements.define('convey-shortlist', ConveyShortlistElement)
}
