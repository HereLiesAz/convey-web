import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { upgradeProperties } from './upgrade.js'

/**
 * The living post-commit subject: the web port of convey's `ConveyReceipt`
 * (`ConveyReceiptState`, `ConveyReceiptPhase`).
 *
 * It replaces the dead "Thank you! Order #8492 confirmed!" screen. Once a `<convey-seal>` completes,
 * the commitment surface folds, in place, into a receipt that keeps carrying the commitment's live
 * status, an Undo while it can still be undone, and the next acts (`one-element.identity`).
 *
 * ```html
 * <convey-receipt label="Wire transfer" reversible>
 *   <form>...the commitment...</form>
 * </convey-receipt>
 * <script>
 *   const state = new ConveyReceiptState()
 *   receipt.state = state
 *   seal.addEventListener('convey-seal', () => state.seal('Dispatching wire...'))
 *   receipt.addEventListener('convey-reverse', () => bank.cancel())
 *   // later: state.settle('Wire delivered')
 * </script>
 * ```
 *
 * The default slot is the drafting surface, shown while the phase is `drafting`. In any other phase
 * it is replaced, in place, by a card: the title, the status line, and (while `sealed` and
 * `reversible`) an Undo that calls `state.reverse()` and fires `convey-reverse`. The phases are
 * `drafting`, `sealed`, `settled` and `reversed`; `reset()` goes back to drafting. The fold animates
 * the host's height and fades the card in (`morph`); under `rest` it is a swap.
 *
 * Attributes: `label` (Kotlin's `title`: `title` is a native tooltip on any element), `reversible`
 * (Kotlin's `onReverse != null`). Property: `state`. Event: `convey-reverse`.
 *
 * Accessibility, as Kotlin's: a group named for the title, and a polite live region that says
 * "Wire transfer: Dispatching wire..." whenever the phase or status changes; the phase is its
 * description ("sealed", "settled", "reversed"). Undo is a button named "Undo Wire transfer".
 *
 * The drafting surface stays in the DOM while folded away (hidden), so what was typed in it is still
 * there after a `reset()`. Kotlin recomposes it from whatever the caller still holds.
 *
 * Jobs (`employment.jobs`): all six of Kotlin's, declared: Report, Confirm, Interrupt, Invite,
 * Identify, Receive.
 */

/** The jobs a living receipt does (`employment.jobs`). */
export const ConveyReceiptJobs: readonly ConveyJob[] = Object.freeze(['report', 'confirm', 'interrupt', 'invite', 'identify', 'receive'])

/** Lifecycle phase of a receipt. */
export type ConveyReceiptPhase = 'drafting' | 'sealed' | 'settled' | 'reversed'

/** The receipt's words: "Wire transfer: Dispatching wire..." (Kotlin's `contentDescription`). */
export function conveyReceiptDescription(title: string, statusLine: string): string {
  return `${title}: ${statusLine}`
}

/** True while the Undo shows: the receipt can be reversed and has been sealed, not yet settled or undone. */
export function conveyReceiptShowsUndo(phase: ConveyReceiptPhase, reversible: boolean): boolean {
  return reversible && phase === 'sealed'
}

/** State holder for `<convey-receipt>`. Subscribe with `onChange`. */
export class ConveyReceiptState {
  #phase: ConveyReceiptPhase
  #statusLine = ''
  #listeners = new Set<() => void>()

  constructor(initialPhase: ConveyReceiptPhase = 'drafting') {
    this.#phase = initialPhase
  }

  get phase(): ConveyReceiptPhase {
    return this.#phase
  }

  get statusLine(): string {
    return this.#statusLine
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  seal(status: string): void {
    this.#set('sealed', status)
  }

  settle(status: string): void {
    this.#set('settled', status)
  }

  reverse(status = 'Reversed'): void {
    this.#set('reversed', status)
  }

  reset(): void {
    this.#set('drafting', '')
  }

  #set(phase: ConveyReceiptPhase, status: string): void {
    this.#phase = phase
    this.#statusLine = status
    for (const listener of [...this.#listeners]) listener()
  }
}

export class ConveyReceiptElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label', 'reversible']
  }

  #shadow: ShadowRoot
  #drafting: HTMLElement
  #card: HTMLElement
  #titleEl: HTMLElement
  #statusEl: HTMLElement
  #undo: HTMLButtonElement
  #phaseText: HTMLElement
  #live: HTMLElement
  #state = new ConveyReceiptState()
  #unsubscribe: (() => void) | undefined
  #shownDrafting: boolean | undefined
  #token = 0
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .drafting[hidden], .card[hidden] { display: none; }
        .card {
          box-sizing: border-box; width: 100%; display: flex; flex-direction: column; gap: 8px; padding: 14px;
          background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
          border: 1px solid ${ConveyColorVar.Primary}; ${followShape('surface', '14px')}
        }
        .card[data-phase="reversed"] { border-color: color-mix(in srgb, currentColor 30%, transparent); }
        .head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
        .title { margin: 0; font-size: 15px; font-weight: 600; }
        .status { margin: 0; font-size: 13px; }
        .status:empty { display: none; }
        .undo {
          all: unset; box-sizing: border-box; cursor: pointer; font-size: 12px; color: ${ConveyColorVar.Primary};
          min-height: 24px; padding: 4px 8px; display: inline-flex; align-items: center;
        }
        .undo[hidden] { display: none; }
        .undo:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="drafting" part="drafting"><slot></slot></div>
      <div class="card" part="card" role="group" aria-describedby="phase" hidden>
        <div class="head">
          <p class="title" part="title"></p>
          <button class="undo" part="undo" type="button" hidden>Undo</button>
        </div>
        <p class="status" part="status"></p>
      </div>
      <span class="sr" id="phase"></span>
      <div class="sr live" role="status" aria-live="polite"></div>
    `
    this.#drafting = this.#shadow.querySelector('.drafting')!
    this.#card = this.#shadow.querySelector('.card')!
    this.#titleEl = this.#shadow.querySelector('.title')!
    this.#statusEl = this.#shadow.querySelector('.status')!
    this.#undo = this.#shadow.querySelector('.undo')!
    this.#phaseText = this.#shadow.querySelector('#phase')!
    this.#live = this.#shadow.querySelector('.live')!
    this.#undo.addEventListener('click', () => {
      this.#state.reverse()
      this.dispatchEvent(new CustomEvent('convey-reverse', { bubbles: true, composed: true }))
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyReceiptJobs))
    })
    this.#bind(this.#state)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#token++
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#renderCard()
  }

  get state(): ConveyReceiptState {
    return this.#state
  }

  set state(value: ConveyReceiptState) {
    if (!(value instanceof ConveyReceiptState)) throw new TypeError('<convey-receipt>.state must be a ConveyReceiptState.')
    this.#state = value
    if (this.isConnected) this.#bind(value)
  }

  get phase(): ConveyReceiptPhase {
    return this.#state.phase
  }

  #title(): string {
    return this.getAttribute('label') ?? ''
  }

  #bind(state: ConveyReceiptState): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#render(true))
    this.#shownDrafting = undefined
    this.#render(false)
  }

  #renderCard(): void {
    const state = this.#state
    const title = this.#title()
    this.#titleEl.textContent = title
    this.#statusEl.textContent = state.statusLine
    this.#card.dataset.phase = state.phase
    this.#card.setAttribute('aria-label', title)
    this.#phaseText.textContent = state.phase
    this.#undo.hidden = !conveyReceiptShowsUndo(state.phase, this.hasAttribute('reversible'))
    this.#undo.setAttribute('aria-label', `Undo ${title}`)
    this.#live.textContent = state.phase === 'drafting' ? '' : conveyReceiptDescription(title, state.statusLine)
  }

  #render(animate: boolean): void {
    const drafting = this.#state.phase === 'drafting'
    this.#renderCard()
    if (this.#shownDrafting === drafting) return
    const first = this.#shownDrafting === undefined
    this.#shownDrafting = drafting
    const swap = () => {
      this.#drafting.hidden = !drafting
      this.#card.hidden = drafting
    }
    if (first || !animate) {
      swap()
      return
    }
    // The fold: the host takes the new surface's height, and the surface that arrives fades in.
    const token = ++this.#token
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    const settleOverflow = () => {
      if (token === this.#token) this.style.overflow = ''
    }
    if (ConveyMotionPolicy.current !== 'rest') this.style.overflow = 'hidden'
    const grow = animateChange(this, ['height'], swap, { duration: durationMs, easing })
    if (grow === undefined) settleOverflow()
    else {
      grow.addEventListener('finish', settleOverflow)
      grow.addEventListener('cancel', settleOverflow)
    }
    const arriving = drafting ? this.#drafting : this.#card
    safeAnimate(arriving, [{ opacity: 0 }, { opacity: 1 }], { duration: durationMs, easing })
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-receipt')) {
  customElements.define('convey-receipt', ConveyReceiptElement)
}
