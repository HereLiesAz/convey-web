import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import { alpha, employ, meaningTiming, setExpanded, VISUALLY_HIDDEN_CSS } from './invention-support.js'

/**
 * `ConveyMargin` — breathable in-place annotation and review layer for authoring UIs; the web port
 * of convey's `ConveyMargin`.
 *
 * Replaces yellow-highlight soup and cramped comment sidebars: at rest an annotated block shows
 * only a quiet marginal tick (`│ 3`). Touching the tick parts the document vertically in place
 * (the `reveal` meaning) so the review thread lives directly beneath the exact block it is about,
 * then closes cleanly back to pure prose (`dismiss`). Under `rest` motion it just appears and
 * disappears.
 *
 * ```html
 * <convey-margin block-id="p1"><p>The paragraph under review.</p></convey-margin>
 * <script>
 *   const m = document.querySelector('convey-margin')
 *   m.notes = [{ id: 'n1', author: 'Ada', body: 'Cut this.' }]
 *   // share one state across blocks: m.state = state   (ConveyMarginState)
 * </script>
 * ```
 *
 * Attributes: `block-id` (the block's key in the state, default the element's `id`). Properties:
 * `notes`, `state` (a `ConveyMarginState`; one private to the element until you set one),
 * `open` (read-only). Event: `convey-margin-toggle` (`detail: { blockId, open }`).
 *
 * Accessibility: the tick is a native `<button>` named "Open 3 margin notes" / "Close 3 margin
 * notes" in a polite live region, with `aria-expanded`; the thread is a labelled `role="region"`.
 * There is no tick, and nothing to open, while `notes` is empty.
 *
 * Jobs (`employment.jobs`): Report, Group, Confirm (declared) and Invite, Locate (derived in
 * Kotlin; declared here, since this port derives none).
 */

/** Everything a margin annotation does (`employment.jobs`). */
export const ConveyMarginJobs: readonly ConveyJob[] = Object.freeze(['report', 'group', 'confirm', 'invite', 'locate'])

/** One note or review comment attached to a block. */
export interface ConveyMarginNote {
  readonly id: string
  readonly author: string
  readonly body: string
}

type Listener = () => void

/** State holder tracking which blocks have their margin thread parted open. */
export class ConveyMarginState {
  #open = new Set<string>()
  #listeners = new Set<Listener>()

  isOpen(blockId: string): boolean {
    return this.#open.has(blockId)
  }

  toggle(blockId: string): void {
    if (this.#open.has(blockId)) this.#open.delete(blockId)
    else this.#open.add(blockId)
    this.#notify()
  }

  closeAll(): void {
    if (this.#open.size === 0) return
    this.#open.clear()
    this.#notify()
  }

  /** Subscribes to changes; returns the unsubscribe function. */
  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

/** The tick's text: a rule and the number of notes (`│ 3`). */
export function marginTickText(count: number): string {
  return `│ ${count}`
}

/** The tick's accessible name, exactly convey's. */
export function marginTickLabel(count: number, open: boolean): string {
  return open ? `Close ${count} margin notes` : `Open ${count} margin notes`
}

/** One thread line: `author: body`. */
export function marginNoteText(note: ConveyMarginNote): string {
  return `${note.author}: ${note.body}`
}

/** True when the thread is showing: opened in the state and there is something to show. */
export function marginIsOpen(state: ConveyMarginState, blockId: string, noteCount: number): boolean {
  return state.isOpen(blockId) && noteCount > 0
}

export interface ConveyMarginToggleDetail {
  readonly blockId: string
  readonly open: boolean
}

export class ConveyMarginElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['block-id']
  }

  #shadow: ShadowRoot
  #tick: HTMLButtonElement
  #thread: HTMLElement
  #notes: readonly ConveyMarginNote[] = []
  #state = new ConveyMarginState()
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #shown = false
  #anim: Animation | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        [hidden] { display: none !important; }
        .col { display: flex; flex-direction: column; gap: 0.375rem; }
        .row { display: flex; justify-content: space-between; align-items: flex-start; }
        .body { flex: 1 1 0; min-width: 0; }
        .tick { position: relative; font: inherit; font-size: 0.75rem; background: none; border: 0; cursor: pointer;
          padding: 0.125rem 0.375rem; color: ${alpha('currentColor', 60)}; ${followShape('control', '0.375rem')} }
        .tick::after { content: ''; position: absolute; inset: -0.5rem -0.25rem; }
        .tick[aria-expanded="true"] { color: ${ConveyColorVar.Primary}; }
        .tick:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        .thread { box-sizing: border-box; display: flex; flex-direction: column; gap: 0.375rem; padding: 0.625rem; font-size: 0.75rem;
          background: ${ConveyColorVar.SurfaceContainerLow}; border: 1px solid ${alpha(ConveyColorVar.Primary, 25)};
          ${followShape('surface', '0.625rem')} }
        .status { ${VISUALLY_HIDDEN_CSS} }
      </style>
      <div class="col" part="column">
        <div class="row">
          <div class="body"><slot></slot></div>
          <button type="button" class="tick" part="tick" aria-live="polite" hidden></button>
        </div>
        <div class="thread" part="thread" role="region" hidden></div>
      </div>
    `
    this.#tick = this.#shadow.querySelector('.tick')!
    this.#thread = this.#shadow.querySelector('.thread')!
    this.#tick.addEventListener('click', () => {
      this.#state.toggle(this.blockId)
      this.dispatchEvent(
        new CustomEvent<ConveyMarginToggleDetail>('convey-margin-toggle', {
          detail: { blockId: this.blockId, open: this.open },
        }),
      )
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['notes', 'state'])
    this.#undoJobs = employ(this, ConveyMarginJobs)
    this.#subscribe()
    this.#render(false)
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    this.#anim?.cancel()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render(false)
  }

  get blockId(): string {
    return this.getAttribute('block-id') ?? this.id
  }

  set blockId(value: string) {
    this.setAttribute('block-id', value)
  }

  get notes(): readonly ConveyMarginNote[] {
    return this.#notes
  }

  set notes(value: readonly ConveyMarginNote[]) {
    this.#notes = Array.isArray(value) ? [...value] : []
    if (this.isConnected) this.#render(false)
  }

  get state(): ConveyMarginState {
    return this.#state
  }

  set state(value: ConveyMarginState) {
    if (!(value instanceof ConveyMarginState)) throw new TypeError('<convey-margin>.state must be a ConveyMarginState.')
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#render(false)
    }
  }

  /** True while the thread is parted open. */
  get open(): boolean {
    return marginIsOpen(this.#state, this.blockId, this.#notes.length)
  }

  #subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.#state.onChange(() => this.#render(true))
  }

  #render(animate: boolean): void {
    const count = this.#notes.length
    const open = this.open
    this.#tick.hidden = count === 0
    this.#tick.textContent = marginTickText(count)
    this.#tick.setAttribute('aria-label', marginTickLabel(count, open))
    this.#tick.setAttribute('aria-expanded', String(open))
    this.#thread.setAttribute('aria-label', `${count} margin ${count === 1 ? 'note' : 'notes'}`)
    this.#thread.replaceChildren(
      ...this.#notes.map((note) => {
        const line = document.createElement('div')
        line.textContent = marginNoteText(note)
        return line
      }),
    )
    if (open === this.#shown) return
    this.#shown = open
    if (!animate) {
      this.#anim?.cancel()
      this.#thread.hidden = !open
      return
    }
    this.#anim = setExpanded(this.#thread, open, meaningTiming(this, open ? 'reveal' : 'dismiss'), this.#anim)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-margin')) {
  customElements.define('convey-margin', ConveyMarginElement)
}
