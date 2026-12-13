import { ConveyElementBase } from './base.js'
import { whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyViolationError } from './weight.js'
import { upgradeProperty } from './upgrade.js'

/**
 * `ConveyReturnPin` — spatial edge tabs for half-finished work in Master-Detail surfaces; the web
 * port of convey's `ConveyReturnPinRail`.
 *
 * It replaces a separate "Drafts" folder and losing your place: leaving an item mid-read or
 * mid-edit pins a quiet, tactile tab at its normalised scroll position (`0..1`). Pressing the tab
 * glides straight back to the exact item and position; finishing it flattens the tab away.
 *
 * ```html
 * <convey-return-pin label="Half-finished"></convey-return-pin>
 * <script>
 *   pins.pin('doc-7', 'Quarterly report', 0.62)
 *   pins.addEventListener('convey-return', (e) => { scrollTo(e.detail.pin); pins.flatten(e.detail.pin.id) })
 * </script>
 * ```
 *
 * The element is the rail. Its tabs are ordered by `scrollFraction` (a stable sort; equal fractions
 * keep the order they were pinned in) and each carries its fraction as the CSS custom property
 * `--convey-return-pin-fraction` (`0`–`1`) for a stylesheet that wants to place the rail along an edge.
 * Pressing a tab fires `convey-return` with `{ pin }`; as in Kotlin, returning to a pin does not
 * flatten it, the caller does that once the work is done. An empty rail renders nothing.
 *
 * Semantics: each tab is a button named "Return to <label>"; the rail is a `group` (`label`,
 * default "Half-finished work"), and a polite live region says "Return to <label>" when a pin is
 * added, which is what Kotlin's per-tab `liveRegion = Polite` gets a screen reader.
 *
 * Reduced motion: nothing here moves. A pin appears and flattens at once, as it does in Kotlin.
 *
 * Parity: not ported, as there is nothing to port, is the glide itself (Kotlin's `onReturnTo` is the
 * caller's: it scrolls its own list); `convey-return` is that hook. Pin fractions are clamped into
 * `0..1`, infinities included; `NaN` is refused (Kotlin's `coerceIn` lets it through to sort
 * unpredictably).
 *
 * Jobs (`employment.jobs`): Navigate, Report, Confirm, Invite, Locate, Identify.
 *
 * Attributes: `label`. Properties: `state`, `pins`. Methods: `pin`, `flatten`, `isPinned`.
 * Events: `convey-return` (`{ pin }`) and `convey-return-pin-change` (`{ pins }`).
 */

/** Everything a return pin does (`employment.jobs`). */
export const ConveyReturnPinJobs: readonly ConveyJob[] = Object.freeze([
  'navigate',
  'report',
  'confirm',
  'invite',
  'locate',
  'identify',
])

/** One pinned half-finished item on the surface margin (`ConveyReturnPinEntry`). */
export interface ConveyReturnPinEntry {
  readonly id: string
  readonly label: string
  readonly scrollFraction: number
}

/** State holder for the rail (`ConveyReturnPinState`). */
export class ConveyReturnPinState {
  readonly #pins: ConveyReturnPinEntry[] = []
  readonly #listeners = new Set<(added: ConveyReturnPinEntry | undefined) => void>()

  /** All active return pins ordered by their `scrollFraction` (a copy). */
  get pins(): readonly ConveyReturnPinEntry[] {
    return [...this.#pins].sort((a, b) => a.scrollFraction - b.scrollFraction)
  }

  /** Pins `id` at `scrollFraction` (`0..1`). Updates its label and position if already pinned. */
  pin(id: string, label: string, scrollFraction: number): void {
    if (typeof id !== 'string' || id.trim() === '') throw new ConveyViolationError('Pin id must not be blank')
    if (typeof label !== 'string' || label.trim() === '') throw new ConveyViolationError('Pin label must not be blank')
    if (typeof scrollFraction !== 'number' || Number.isNaN(scrollFraction)) {
      throw new ConveyViolationError('Pin scrollFraction must be a number')
    }
    const entry: ConveyReturnPinEntry = Object.freeze({
      id,
      label: label.trim(),
      scrollFraction: Math.min(1, Math.max(0, scrollFraction)),
    })
    const index = this.#pins.findIndex((pin) => pin.id === id)
    if (index >= 0) this.#pins[index] = entry
    else this.#pins.push(entry)
    this.#emit(index >= 0 ? undefined : entry)
  }

  /** Flattens and removes a pin once the work is finished or returned to. True when it was pinned. */
  flatten(id: string): boolean {
    const before = this.#pins.length
    for (let i = this.#pins.length - 1; i >= 0; i--) if (this.#pins[i]!.id === id) this.#pins.splice(i, 1)
    const removed = this.#pins.length < before
    if (removed) this.#emit(undefined)
    return removed
  }

  isPinned(id: string): boolean {
    return this.#pins.some((pin) => pin.id === id)
  }

  /** Calls `listener` after the pins change, with the entry just added (none for an update or a removal). */
  subscribe(listener: (added: ConveyReturnPinEntry | undefined) => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  #emit(added: ConveyReturnPinEntry | undefined): void {
    for (const listener of [...this.#listeners]) listener(added)
  }
}

/** The name of a tab's button. */
export function conveyReturnPinDescription(pin: Pick<ConveyReturnPinEntry, 'label'>): string {
  return `Return to ${pin.label}`
}

/** `detail` of `convey-return`. */
export interface ConveyReturnPinReturnDetail {
  readonly pin: ConveyReturnPinEntry
}

/** `detail` of `convey-return-pin-change`. */
export interface ConveyReturnPinChangeDetail {
  readonly pins: readonly ConveyReturnPinEntry[]
}

export class ConveyReturnPinElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label']
  }

  #shadow: ShadowRoot
  #rail: HTMLElement
  #status: HTMLElement
  #state = new ConveyReturnPinState()
  #unsubscribe: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]), :host(:not([has-pins])) { display: none; }
        .rail { display: flex; flex-direction: column; gap: 0.375rem; align-items: flex-end; }
        .tab {
          font: inherit;
          font-size: 0.75rem;
          margin: 0;
          padding: 0.375rem 0.625rem;
          cursor: pointer;
          color: ${ConveyColorVar.OnSecondaryContainer};
          background: ${ConveyColorVar.SecondaryContainer};
          border: 1px solid color-mix(in srgb, ${ConveyColorVar.Primary} 40%, transparent);
          border-start-start-radius: 0.625rem;
          border-end-start-radius: 0.625rem;
          border-start-end-radius: 0;
          border-end-end-radius: 0;
        }
        .tab:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="rail" part="rail" role="group"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#rail = this.#shadow.querySelector('.rail')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    upgradeProperty(this, 'state')
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyReturnPinJobs))
    })
    this.#subscribe()
    this.#draw(undefined)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#rail.setAttribute('aria-label', this.#label())
  }

  #label(): string {
    const label = this.getAttribute('label')?.trim()
    return label ? label : 'Half-finished work'
  }

  /** The state the rail draws. Replace it to share one with your own code. */
  get state(): ConveyReturnPinState {
    return this.#state
  }

  set state(state: ConveyReturnPinState) {
    this.#state = state
    if (this.isConnected) {
      this.#subscribe()
      this.#draw(undefined)
    }
  }

  get pins(): readonly ConveyReturnPinEntry[] {
    return this.#state.pins
  }

  pin(id: string, label: string, scrollFraction: number): void {
    this.#state.pin(id, label, scrollFraction)
  }

  flatten(id: string): boolean {
    return this.#state.flatten(id)
  }

  isPinned(id: string): boolean {
    return this.#state.isPinned(id)
  }

  #subscribe(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = this.#state.subscribe((added) => {
      this.#draw(added)
      this.dispatchEvent(
        new CustomEvent<ConveyReturnPinChangeDetail>('convey-return-pin-change', { detail: { pins: this.#state.pins } }),
      )
    })
  }

  #draw(added: ConveyReturnPinEntry | undefined): void {
    const pins = this.#state.pins
    this.toggleAttribute('has-pins', pins.length > 0)
    this.#rail.setAttribute('aria-label', this.#label())
    this.#rail.replaceChildren(
      ...pins.map((pin) => {
        const tab = document.createElement('button')
        tab.type = 'button'
        tab.className = 'tab'
        tab.setAttribute('part', 'tab')
        tab.dataset.id = pin.id
        tab.style.setProperty('--convey-return-pin-fraction', String(pin.scrollFraction))
        tab.setAttribute('aria-label', conveyReturnPinDescription(pin))
        tab.textContent = pin.label
        tab.addEventListener('click', () => {
          this.dispatchEvent(new CustomEvent<ConveyReturnPinReturnDetail>('convey-return', { detail: { pin } }))
        })
        return tab
      }),
    )
    if (added) this.#status.textContent = conveyReturnPinDescription(added)
    else if (pins.length === 0) this.#status.textContent = ''
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-return-pin')) {
  customElements.define('convey-return-pin', ConveyReturnPinElement)
}
