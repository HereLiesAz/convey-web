import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import './yield.js'
import type { ConveyOfferPhase } from './offer.js'
import type { ConveyJob } from './employment.js'
import { SR_ONLY, alpha, employ, f32, playRefuse, roundToInt } from './invention-support.js'

/**
 * ConveyProse: living, touchable sentences that replace wizards, rule builders and filter dialogs.
 * The web port of convey's `ConveyProse`.
 *
 * ```
 * Send  [$450]  to  [Maya]  every  [Friday]  .
 * ```
 *
 * Every noun slot is a live Subject (a cyclable `choice` or a scrubbable `quantity`), persistently
 * marked per `text.act-decoration` (primary colour, underlined), and the verb (an `action`) is a
 * live Act carrying its Yield, success or failure in place.
 *
 * ```ts
 * prose.tokens = [
 *   proseAction('send', 'Send', { onInvoke: () => send() }),
 *   proseQuantity('amt', 450, { range: { start: 50, end: 1000 }, step: 50, format: (v) => `$${v}`, onChange }),
 *   proseLiteral('to'),
 *   proseChoice('who', ['Maya', 'Devon'], 0, onSelect),
 * ]
 * ```
 *
 * Tokens are a script property (they carry callbacks). A choice advances to the next option on a
 * press; a quantity steps by one `step` on a press, and by one per 18 px of horizontal drag
 * (convey's `18.dp`); on the keyboard ArrowRight/ArrowUp and ArrowLeft/ArrowDown step it. An
 * action's `phase` (`invite`, `progress`, `success`, `failure`, `interrupted`) is drawn in place:
 * `progress` runs a `<convey-yield>` loop over the verb, `failure` shakes it (grammar `refuse`, not
 * at the `rest` motion level) and outlines it in the error colour, `success` outlines it in the
 * primary colour. The whole sentence is a polite live region that says its plain text
 * (`conveyProsePlainText`) as the nouns change.
 *
 * **Difference from convey:** a Compose caller recomposes with a new `selectedIndex` / `value`
 * after `onSelect` / `onChange`; the web element keeps the choice and the value it was told of
 * (it applies a change to its own copy of the tokens after calling yours) unless the `controlled`
 * attribute is set, which leaves every value to you. Every change also dispatches
 * `convey-prose-change` (`detail.id`, and `index` or `value`) and an action `convey-prose-invoke`
 * (`detail.id`).
 */

/** Everything a living prose sentence does (`employment.jobs`). */
export const ConveyProseJobs: readonly ConveyJob[] = ['report', 'progress', 'confirm', 'invite', 'identify']

/** Plain, non-interactive prose text. */
export interface ConveyProseLiteral {
  readonly kind: 'literal'
  readonly text: string
}

/** A cyclable Subject noun inside the sentence; pressing advances to the next option. */
export interface ConveyProseChoice {
  readonly kind: 'choice'
  readonly id: string
  readonly options: readonly string[]
  readonly selectedIndex: number
  readonly onSelect: (index: number) => void
}

/** A horizontally scrubbable numeric Subject inside the sentence. */
export interface ConveyProseQuantity {
  readonly kind: 'quantity'
  readonly id: string
  readonly value: number
  readonly range: ConveyProseRange
  readonly step: number
  readonly format: (value: number) => string
  readonly onChange: (value: number) => void
}

/** The live verb Act inside the sentence, rendering its own Yield, success or failure in place. */
export interface ConveyProseAction {
  readonly kind: 'action'
  readonly id: string
  readonly label: string
  readonly phase: ConveyOfferPhase
  readonly onInvoke: () => void
}

export interface ConveyProseRange {
  readonly start: number
  readonly end: number
}

export type ConveyProseToken = ConveyProseLiteral | ConveyProseChoice | ConveyProseQuantity | ConveyProseAction

export function proseLiteral(text: string): ConveyProseLiteral {
  return { kind: 'literal', text }
}

/** A choice token; throws when `options` is empty (convey: "must have at least one option"). */
export function proseChoice(
  id: string,
  options: readonly string[],
  selectedIndex: number,
  onSelect: (index: number) => void = () => undefined,
): ConveyProseChoice {
  if (options.length === 0) throw new Error(`Choice '${id}' must have at least one option`)
  return { kind: 'choice', id, options, selectedIndex, onSelect }
}

/** A quantity token; throws when `step` is not positive. */
export function proseQuantity(
  id: string,
  value: number,
  init: {
    range: ConveyProseRange
    step?: number
    format?: (value: number) => string
    onChange?: (value: number) => void
  },
): ConveyProseQuantity {
  const step = init.step ?? 1
  if (!(step > 0)) throw new Error(`Quantity '${id}' step must be positive, was ${step}`)
  return {
    kind: 'quantity',
    id,
    value,
    range: init.range,
    step,
    format: init.format ?? ((v) => String(roundToInt(v))),
    onChange: init.onChange ?? (() => undefined),
  }
}

export function proseAction(
  id: string,
  label: string,
  init: { phase?: ConveyOfferPhase; onInvoke?: () => void } = {},
): ConveyProseAction {
  return { kind: 'action', id, label, phase: init.phase ?? 'invite', onInvoke: init.onInvoke ?? (() => undefined) }
}

/** The label a choice shows: its selected option, the index coerced into range. */
export function proseChoiceLabel(token: ConveyProseChoice): string {
  const i = Math.min(token.options.length - 1, Math.max(0, token.selectedIndex))
  return token.options[i]!
}

/** The index a press on a choice selects: the next, wrapping. */
export function proseChoiceNextIndex(token: ConveyProseChoice): number {
  return (token.selectedIndex + 1) % token.options.length
}

/** What a quantity shows: its value coerced into its range, formatted. */
export function proseQuantityText(token: ConveyProseQuantity): string {
  return token.format(Math.min(token.range.end, Math.max(token.range.start, token.value)))
}

/** Pure math: steps a quantity by `deltaSteps`, snapped to its step grid and clamped to range (32-bit float, as convey). */
export function conveyProseStepQuantity(current: number, deltaSteps: number, range: ConveyProseRange, step: number): number {
  const raw = f32(f32(current) + f32(deltaSteps * step))
  const snapped = f32(f32(roundToInt(f32(f32(raw - range.start) / step)) * step) + range.start)
  return Math.min(range.end, Math.max(range.start, snapped))
}

/** Renders a token list as a single plain-text sentence (`access.semantic-layer`). */
export function conveyProsePlainText(tokens: readonly ConveyProseToken[]): string {
  return tokens
    .map((token) => {
      switch (token.kind) {
        case 'literal':
          return token.text.trim()
        case 'choice':
          return proseChoiceLabel(token)
        case 'quantity':
          return proseQuantityText(token)
        case 'action':
          return token.label
      }
    })
    .join(' ')
    .replaceAll('  ', ' ')
    .trim()
}

/** Horizontal drag per quantity step in px (convey's `18.dp`). */
export const PROSE_DRAG_STEP_PX = 18

export interface ConveyProseChangeDetail {
  id: string
  index?: number
  value?: number
}

export class ConveyProseElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['controlled']
  }

  #tokens: readonly ConveyProseToken[] = []
  #root!: HTMLElement
  #status!: HTMLElement
  #release: (() => void) | undefined
  #lastSentence: string | undefined
  #lastPhase = new Map<string, ConveyOfferPhase>()
  #drag: { pointerId: number; id: string; accum: number; moved: boolean } | null = null

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .sentence { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375rem; font-size: 1.125rem; }
        .noun { font: inherit; font-weight: 500; text-decoration: underline; color: ${ConveyColorVar.Primary};
          background: transparent; border: 0; cursor: pointer; padding: 0.125rem 0.25rem; position: relative;
          border-radius: 0.375rem; touch-action: pan-y; }
        .noun::after { content: ''; position: absolute; inset: -0.5rem -0.25rem; }
        .noun:focus-visible, .verb:focus-visible { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        convey-yield { display: inline-block; ${followShape('control', '0.625rem')} overflow: hidden; }
        .verb { position: relative; font: inherit; font-weight: 600; color: inherit; background: transparent; cursor: pointer;
          padding: 0.25rem 0.625rem; border: 1px solid ${alpha('currentColor', 35)}; ${followShape('control', '0.625rem')} }
        .verb::after { content: ''; position: absolute; inset: -0.375rem; }
        .verb[data-phase='failure'] { border-color: ${ConveyColorVar.Error}; }
        .verb[data-phase='success'] { border-color: ${ConveyColorVar.Primary}; }
        .live { ${SR_ONLY} }
      </style>
      <div class="sentence" part="sentence" role="group"></div>
      <div class="live" role="status" aria-live="polite" aria-atomic="true"></div>
    `
    this.#root = shadow.querySelector('.sentence')!
    this.#status = shadow.querySelector('.live')!
    this.#root.addEventListener('click', this.#onClick)
    this.#root.addEventListener('keydown', this.#onKeyDown)
    this.#root.addEventListener('pointerdown', this.#onPointerDown)
    this.#root.addEventListener('pointermove', this.#onPointerMove)
    this.#root.addEventListener('pointerup', this.#onPointerEnd)
    this.#root.addEventListener('pointercancel', this.#onPointerEnd)
  }

  get tokens(): readonly ConveyProseToken[] {
    return this.#tokens
  }
  set tokens(value: readonly ConveyProseToken[]) {
    this.#tokens = value
    this.#render()
  }

  /** The sentence as plain text. */
  get sentence(): string {
    return conveyProsePlainText(this.#tokens)
  }

  get controlled(): boolean {
    return this.hasAttribute('controlled')
  }
  set controlled(value: boolean) {
    this.toggleAttribute('controlled', value)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['tokens', 'controlled'])
    this.#release = employ(this, ConveyProseJobs)
    this.#render()
  }

  disconnectedCallback(): void {
    this.#release?.()
  }

  // ── Rendering ──────────────────────────────────────────────────────────────────────────────

  #render(): void {
    const nodes: Node[] = []
    for (const token of this.#tokens) {
      switch (token.kind) {
        case 'literal': {
          const span = document.createElement('span')
          span.textContent = token.text
          nodes.push(span)
          break
        }
        case 'choice': {
          const b = this.#noun(token.id, proseChoiceLabel(token), `${proseChoiceLabel(token)}, press to change`)
          nodes.push(b)
          break
        }
        case 'quantity': {
          const text = proseQuantityText(token)
          nodes.push(this.#noun(token.id, text, `${text}, drag or press to adjust`))
          break
        }
        case 'action':
          nodes.push(this.#verb(token))
          break
      }
    }
    const focusedId = (this.shadowRoot?.activeElement as HTMLElement | null)?.dataset?.token
    this.#root.replaceChildren(...nodes)
    if (focusedId !== undefined) this.#tokenElement(focusedId)?.focus()
    this.#root.setAttribute('aria-label', this.sentence)
    this.#announce()
  }

  #tokenElement(id: string): HTMLElement | undefined {
    return [...this.#root.querySelectorAll<HTMLElement>('[data-token]')].find((e) => e.dataset.token === id)
  }

  #noun(id: string, text: string, name: string): HTMLButtonElement {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'noun'
    b.dataset.token = id
    b.textContent = text
    b.setAttribute('aria-label', name)
    return b
  }

  #verb(token: ConveyProseAction): HTMLElement {
    const yieldEl = document.createElement('convey-yield')
    yieldEl.setAttribute('state', token.phase === 'progress' ? 'indeterminate' : 'idle')
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'verb'
    b.dataset.token = token.id
    b.dataset.phase = token.phase
    b.textContent = token.label
    b.setAttribute('aria-label', token.label)
    b.setAttribute('aria-description', token.phase)
    if (token.phase === 'progress') b.setAttribute('aria-busy', 'true')
    yieldEl.append(b)
    const previous = this.#lastPhase.get(token.id)
    this.#lastPhase.set(token.id, token.phase)
    if (token.phase === 'failure' && previous !== 'failure') {
      // The shake targets the button once it is in the document.
      queueMicrotask(() => void playRefuse(b, grammarOf(this), 5))
    }
    return yieldEl
  }

  #announce(): void {
    const sentence = this.sentence
    if (this.#lastSentence !== undefined && this.#lastSentence !== '' && sentence !== this.#lastSentence) this.#status.textContent = sentence
    this.#lastSentence = sentence
  }

  // ── Interaction ────────────────────────────────────────────────────────────────────────────

  #tokenOf(target: EventTarget | null): ConveyProseToken | undefined {
    const id = (target as Element | null)?.closest?.<HTMLElement>('[data-token]')?.dataset.token
    return id === undefined ? undefined : this.#tokens.find((t) => t.kind !== 'literal' && t.id === id)
  }

  #replace(token: ConveyProseToken, next: ConveyProseToken): void {
    if (this.controlled) return
    this.#tokens = this.#tokens.map((t) => (t === token ? next : t))
    this.#render()
  }

  #select(token: ConveyProseChoice, index: number): void {
    token.onSelect(index)
    this.dispatchEvent(
      new CustomEvent<ConveyProseChangeDetail>('convey-prose-change', { detail: { id: token.id, index }, bubbles: true }),
    )
    this.#replace(token, { ...token, selectedIndex: index })
  }

  #change(token: ConveyProseQuantity, deltaSteps: number): void {
    const value = conveyProseStepQuantity(token.value, deltaSteps, token.range, token.step)
    token.onChange(value)
    this.dispatchEvent(
      new CustomEvent<ConveyProseChangeDetail>('convey-prose-change', { detail: { id: token.id, value }, bubbles: true }),
    )
    this.#replace(token, { ...token, value })
  }

  #onClick = (e: Event): void => {
    const token = this.#tokenOf(e.target)
    if (!token) return
    if (this.#drag?.moved) {
      this.#drag = null
      return
    }

    if (token.kind === 'choice') this.#select(token, proseChoiceNextIndex(token))
    else if (token.kind === 'quantity') this.#change(token, 1)
    else if (token.kind === 'action') {
      token.onInvoke()
      this.dispatchEvent(new CustomEvent('convey-prose-invoke', { detail: { id: token.id }, bubbles: true }))
    }
  }

  #onKeyDown = (e: Event): void => {
    const ke = e as KeyboardEvent
    const token = this.#tokenOf(ke.target)
    if (!token || token.kind !== 'quantity') return
    const delta = ke.key === 'ArrowRight' || ke.key === 'ArrowUp' ? 1 : ke.key === 'ArrowLeft' || ke.key === 'ArrowDown' ? -1 : 0
    if (delta === 0) return
    ke.preventDefault()
    this.#change(token, delta)
    this.#tokenElement(token.id)?.focus()
  }

  #onPointerDown = (e: Event): void => {
    const pe = e as PointerEvent
    const token = this.#tokenOf(pe.target)
    if (token?.kind !== 'quantity') return
    this.#drag = { pointerId: pe.pointerId, id: token.id, accum: 0, moved: false }
    this.#lastX = pe.clientX
  }

  #lastX = 0

  #onPointerMove = (e: Event): void => {
    const pe = e as PointerEvent
    const drag = this.#drag
    if (!drag || drag.pointerId !== pe.pointerId) return
    const token = this.#tokens.find((t) => t.kind === 'quantity' && t.id === drag.id)
    const quantity = token?.kind === 'quantity' ? token : undefined
    if (!quantity) return
    const dx = pe.clientX - this.#lastX
    this.#lastX = pe.clientX
    if (dx === 0) return
    if (!drag.moved) {
      // The sentence is rebuilt after each step, so the stable root holds the capture.
      this.#root.setPointerCapture?.(pe.pointerId)
      drag.moved = true
    }
    drag.accum += dx
    const steps = Math.trunc(drag.accum / PROSE_DRAG_STEP_PX)
    if (steps !== 0) {
      drag.accum -= steps * PROSE_DRAG_STEP_PX
      // After each change the sentence is rebuilt, so the quantity is read again from the tokens.
      this.#change(quantity, steps)
    }
  }

  #onPointerEnd = (e: Event): void => {
    const drag = this.#drag
    if (!drag || drag.pointerId !== (e as PointerEvent).pointerId) return
    // A drag that moved keeps `moved` for the click that follows the pointer-up, then clears on it.
    if (!drag.moved) this.#drag = null
    else setTimeout(() => (this.#drag = null), 0)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-prose')) {
  customElements.define('convey-prose', ConveyProseElement)
}
