import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { upgradeProperties } from './upgrade.js'

/**
 * Non-linear, gate-aware commitment stages: the web port of convey's `ConveyCheckpoint`
 * (`ConveyCheckpointStage`, `ConveyCheckpointState`).
 *
 * It replaces the rigid linear wizard ("Step 1 of 5") and the Back button that throws work away.
 * Any stage can be opened in any order; a satisfied stage compresses to one crisp line, the fact it
 * committed; and opening an earlier stage never discards a later one's work.
 *
 * ```html
 * <convey-checkpoint stage-id="addr" label="Address" satisfied summary="Portland, OR">
 *   <input name="street" />
 * </convey-checkpoint>
 * <convey-checkpoint stage-id="pay" label="Payment" missing-reason="Card needed">...</convey-checkpoint>
 * <script>
 *   const state = new ConveyCheckpointState()
 *   for (const stage of document.querySelectorAll('convey-checkpoint')) stage.state = state
 *   // The Place Order button, while a stage is unmet, escorts rather than looks disabled:
 *   state.escortToFirstUnmet(stages)
 * </script>
 * ```
 *
 * Attributes (the stage; `stage` is the same as a property): `stage-id`, `label`, `satisfied`
 * (boolean), `summary` (Kotlin's `committedSummary`), `missing-reason`. One `ConveyCheckpointState`
 * shared by several checkpoints says which is open; a checkpoint with no `state` of its own keeps a
 * private one and toggles itself.
 *
 * The header is one `<button aria-expanded>`: its name is the label and the badge ("Portland, OR",
 * or the missing reason, or "Ready" / "Needed"), and it is described by Kotlin's `stateDescription`
 * ("ready: Portland, OR", the missing reason, or "incomplete"). The body opens and closes with
 * `reveal` and `dismiss`; under `rest` it changes at once.
 *
 * Two deliberate differences from Kotlin, both about not losing work: only the header toggles (in
 * Kotlin the whole card is clickable, so pressing inside an open stage's content folds it), and a
 * closed stage's content stays in the DOM, hidden, instead of being removed, so a field in it keeps
 * what was typed.
 *
 * Events: `convey-checkpoint-toggle` (bubbles, composed) with `{ id, open }` whenever this
 * checkpoint opens or closes, whoever caused it.
 *
 * Jobs (`employment.jobs`): all six of Kotlin's, declared: Report, Navigate, Confirm, Warn, Invite,
 * Locate.
 */

/** The jobs a checkpoint stage does (`employment.jobs`). */
export const ConveyCheckpointJobs: readonly ConveyJob[] = Object.freeze([
  'report',
  'navigate',
  'confirm',
  'warn',
  'invite',
  'locate',
])

/** Metadata for one stage. */
export interface ConveyCheckpointStage {
  readonly id: string
  readonly label: string
  readonly satisfied: boolean
  readonly committedSummary?: string | null | undefined
  readonly missingReason?: string | null | undefined
}

/** The text on the right of a stage's header: the committed fact, or what is missing. */
export function conveyCheckpointBadge(stage: ConveyCheckpointStage): string {
  return stage.satisfied ? (stage.committedSummary ?? 'Ready') : (stage.missingReason ?? 'Needed')
}

/** Kotlin's `stateDescription`: "ready: Portland, OR" when satisfied, else the reason or "incomplete". */
export function conveyCheckpointStateDescription(stage: ConveyCheckpointStage): string {
  return stage.satisfied ? `ready: ${stage.committedSummary ?? ''}` : (stage.missingReason ?? 'incomplete')
}

/** How a stage's outline reads: `open` (the primary colour), `satisfied` (40% of it), else `unmet`. */
export function conveyCheckpointTone(stage: ConveyCheckpointStage, isOpen: boolean): 'open' | 'satisfied' | 'unmet' {
  return isOpen ? 'open' : stage.satisfied ? 'satisfied' : 'unmet'
}

/** Which stage is open. Share one among checkpoints. Subscribe with `onChange`. */
export class ConveyCheckpointState {
  #openStageId: string | null
  #listeners = new Set<() => void>()

  constructor(initialOpenId: string | null = null) {
    this.#openStageId = initialOpenId
  }

  get openStageId(): string | null {
    return this.#openStageId
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  open(id: string): void {
    this.#set(id)
  }

  toggle(id: string): void {
    this.#set(this.#openStageId === id ? null : id)
  }

  /** Opens the first unsatisfied stage in `stages` and returns its id, or null when all are ready. */
  escortToFirstUnmet(stages: readonly ConveyCheckpointStage[]): string | null {
    const unmet = stages.find((s) => !s.satisfied)
    if (unmet === undefined) return null
    this.#set(unmet.id)
    return unmet.id
  }

  allSatisfied(stages: readonly ConveyCheckpointStage[]): boolean {
    return stages.every((s) => s.satisfied)
  }

  #set(id: string | null): void {
    if (this.#openStageId === id) return
    this.#openStageId = id
    for (const listener of [...this.#listeners]) listener()
  }
}

let counter = 0

export class ConveyCheckpointElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['stage-id', 'label', 'satisfied', 'summary', 'missing-reason']
  }

  #shadow: ShadowRoot
  #frame: HTMLElement
  #header: HTMLButtonElement
  #labelEl: HTMLElement
  #badge: HTMLElement
  #description: HTMLElement
  #body: HTMLElement
  #state = new ConveyCheckpointState()
  #unsubscribe: (() => void) | undefined
  #rendered = false
  #open = false
  #token = 0
  #anim: Animation | undefined
  #fallbackId = `checkpoint-${++counter}`
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .frame {
          box-sizing: border-box; width: 100%; display: flex; flex-direction: column; gap: 8px; padding: 12px;
          color: ${ConveyColorVar.OnSurface}; border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
          ${followShape('surface', '12px')}
        }
        .frame[data-tone="satisfied"] { border-color: color-mix(in srgb, ${ConveyColorVar.Primary} 40%, transparent); }
        .frame[data-tone="open"] { border-color: ${ConveyColorVar.Primary}; }
        .header {
          all: unset; box-sizing: border-box; display: flex; width: 100%; justify-content: space-between; align-items: center;
          gap: 12px; cursor: pointer; min-height: 24px;
        }
        .header:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
        .label { font-size: 14px; font-weight: 600; }
        .badge { font-size: 12px; color: ${ConveyColorVar.Error}; text-align: end; }
        .frame[data-satisfied] .badge { color: ${ConveyColorVar.Primary}; }
        .body[hidden] { display: none; }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="frame" part="frame">
        <button class="header" part="header" type="button" aria-expanded="false">
          <span class="label" part="label"></span>
          <span class="badge" part="badge"></span>
        </button>
        <span class="sr" id="sd"></span>
        <div class="body" part="body" id="body" hidden><slot></slot></div>
      </div>
    `
    this.#frame = this.#shadow.querySelector('.frame')!
    this.#header = this.#shadow.querySelector('.header')!
    this.#labelEl = this.#shadow.querySelector('.label')!
    this.#badge = this.#shadow.querySelector('.badge')!
    this.#description = this.#shadow.querySelector('.sr')!
    this.#body = this.#shadow.querySelector('.body')!
    this.#header.setAttribute('aria-controls', 'body')
    this.#header.setAttribute('aria-describedby', 'sd')
    this.#header.addEventListener('click', () => this.#state.toggle(this.#id()))
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'stage'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyCheckpointJobs))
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
    this.#anim?.cancel()
    this.#anim = undefined
  }

  attributeChangedCallback(): void {
    if (!this.isConnected) return
    const wasOpen = this.#open
    this.#renderHeader()
    // A renamed stage-id is a different stage: whether it is the open one is read again.
    this.#sync(wasOpen)
  }

  /** The stage these attributes describe. Setting it writes the attributes. */
  get stage(): ConveyCheckpointStage {
    return {
      id: this.#id(),
      label: this.getAttribute('label') ?? '',
      satisfied: this.hasAttribute('satisfied'),
      committedSummary: this.getAttribute('summary'),
      missingReason: this.getAttribute('missing-reason'),
    }
  }

  set stage(value: ConveyCheckpointStage) {
    this.setAttribute('stage-id', value.id)
    this.setAttribute('label', value.label)
    this.toggleAttribute('satisfied', value.satisfied)
    if (value.committedSummary == null) this.removeAttribute('summary')
    else this.setAttribute('summary', value.committedSummary)
    if (value.missingReason == null) this.removeAttribute('missing-reason')
    else this.setAttribute('missing-reason', value.missingReason)
  }

  get state(): ConveyCheckpointState {
    return this.#state
  }

  set state(value: ConveyCheckpointState) {
    if (!(value instanceof ConveyCheckpointState)) throw new TypeError('<convey-checkpoint>.state must be a ConveyCheckpointState.')
    this.#state = value
    if (this.isConnected) this.#bind(value)
  }

  /** True while this checkpoint's stage is the open one. */
  get open(): boolean {
    return this.#open
  }

  #id(): string {
    return this.getAttribute('stage-id') ?? (this.id || this.#fallbackId)
  }

  #bind(state: ConveyCheckpointState): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#sync(this.#open))
    this.#renderHeader()
    this.#rendered = false
    this.#sync(false)
  }

  #renderHeader(): void {
    const stage = this.stage
    this.#labelEl.textContent = stage.label
    this.#badge.textContent = conveyCheckpointBadge(stage)
    this.#description.textContent = conveyCheckpointStateDescription(stage)
    this.#frame.toggleAttribute('data-satisfied', stage.satisfied)
    this.#frame.dataset.tone = conveyCheckpointTone(stage, this.#open)
  }

  /** Reads whether this stage is the open one now and brings the body to it. */
  #sync(wasOpen: boolean): void {
    const isOpen = this.#state.openStageId === this.#id()
    this.#open = isOpen
    this.#header.setAttribute('aria-expanded', String(isOpen))
    this.#frame.dataset.tone = conveyCheckpointTone(this.stage, isOpen)
    if (!this.#rendered) {
      this.#rendered = true
      this.#body.hidden = !isOpen
      return
    }
    if (isOpen === wasOpen && this.#body.hidden === !isOpen) return
    this.#move(isOpen)
    this.dispatchEvent(new CustomEvent('convey-checkpoint-toggle', { bubbles: true, composed: true, detail: { id: this.#id(), open: isOpen } }))
  }

  #move(open: boolean): void {
    const token = ++this.#token
    this.#anim?.cancel()
    this.#anim = undefined
    const body = this.#body
    const clear = () => {
      body.style.height = ''
      body.style.opacity = ''
      body.style.overflow = ''
    }
    const meaning = open ? 'reveal' : 'dismiss'
    const { durationMs, easing } = toCss(grammarOf(this).get(meaning))
    if (open) body.hidden = false
    const full = body.scrollHeight
    const from = open ? { height: '0px', opacity: '0' } : { height: `${full}px`, opacity: '1' }
    const to = open ? { height: `${full}px`, opacity: '1' } : { height: '0px', opacity: '0' }
    body.style.overflow = 'hidden'
    const done = () => {
      if (token !== this.#token) return
      clear()
      body.hidden = !open
      this.#anim = undefined
    }
    const anim = safeAnimate(body, [from, to], { duration: durationMs, easing, fill: 'forwards' })
    this.#anim = anim
    if (anim === undefined) done()
    else anim.addEventListener('finish', done)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-checkpoint')) {
  customElements.define('convey-checkpoint', ConveyCheckpointElement)
}
