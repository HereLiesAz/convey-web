import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, SR_ONLY, alpha, employ, playRefuse } from './invention-support.js'

/**
 * ConveyChemistry: verbs emerge from contact between Subjects, eliminating toolbars and context
 * menus. The web port of convey's `ConveyChemistry`.
 *
 * Every Subject carries a valence (what kind of thing it is). Bringing one reagent near another
 * checks the registered reaction table:
 * - a compatible pair: a reaction bridge arcs between them naming the emergent verb (Photo + Person
 *   gives Send; Receipt + Expense gives Reconcile), and releasing commits the reaction;
 * - an incompatible pair: the dragged reagent shakes (`refuse`) and nothing else happens, with no
 *   error dialog.
 *
 * ```html
 * <convey-chemistry id="lab">
 *   <img data-reagent="photo.1" data-kind="photo" data-label="Sunset" alt="Sunset">
 *   <button data-reagent="person.maya" data-kind="person" data-label="Maya">Maya</button>
 * </convey-chemistry>
 * <script type="module">
 *   lab.reactions = [{ sourceKind: 'photo', targetKind: 'person', verb: 'send', label: 'Send',
 *                      onReact: (source, target) => send(source, target) }]
 * </script>
 * ```
 *
 * A descendant with `data-reagent="<subject id>"`, `data-kind` and `data-label` (default its text)
 * is a reagent; `registerReagent(el, valence)` registers one from script. Drag a reagent onto
 * another to test the pair. As convey has no non-pointer path, this adds one: with a reagent
 * focused, Enter or Space picks it up, ArrowRight/ArrowDown and ArrowLeft/ArrowUp (or Tab) move
 * over the other reagents, Enter or Space drops it and Escape lets it go. The bridge is an SVG arc
 * (`part="bridge"`), the primary colour on a match, the error colour on a mismatch.
 *
 * A polite status region announces the pair as it is hovered: "Release to send Sunset with Maya"
 * or "Sunset cannot combine with Archive" (`conveyChemistryAnnouncement`). Events:
 * `convey-chemistry-drop` (`detail.outcome`: `reacted`, `repelled` or `cancelled`).
 */

/** Everything a chemistry reagent does (`employment.jobs`). */
export const ConveyChemistryJobs: readonly ConveyJob[] = ['report', 'confirm', 'warn', 'invite', 'identify', 'receive']

/** Semantic identity and chemical kind of a participating Subject. */
export interface ConveyValence {
  readonly subjectId: string
  readonly kind: string
  readonly label: string
}

/** A declared reaction when `sourceKind` meets `targetKind`. `verb` is the emergent verb's name. */
export interface ConveyReaction {
  readonly sourceKind: string
  readonly targetKind: string
  readonly verb: string
  readonly label: string
  readonly onReact: (source: ConveyValence, target: ConveyValence) => void
}

/** Outcome of dropping a source reagent onto a target reagent. */
export type ConveyDropOutcome =
  | { readonly kind: 'reacted'; readonly reaction: ConveyReaction; readonly source: ConveyValence; readonly target: ConveyValence }
  | { readonly kind: 'repelled'; readonly source: ConveyValence; readonly target: ConveyValence }
  | { readonly kind: 'cancelled' }

/** A box in the host's coordinate space (Compose `Rect`: `contains` is half-open). */
export interface ConveyRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

export interface ConveyPoint {
  readonly x: number
  readonly y: number
}

/** Deterministic screen-reader announcement for a live reaction bridge (`access.semantic-layer`). */
export function conveyChemistryAnnouncement(
  source: ConveyValence | null | undefined,
  target: ConveyValence | null | undefined,
  reaction: ConveyReaction | null | undefined,
): string {
  if (!source || !target) return ''
  return reaction
    ? `Release to ${reaction.label.toLowerCase()} ${source.label} with ${target.label}`
    : `${source.label} cannot combine with ${target.label}`
}

function rectContains(rect: ConveyRect, p: ConveyPoint): boolean {
  return p.x >= rect.left && p.x < rect.right && p.y >= rect.top && p.y < rect.bottom
}

const rectCenter = (r: ConveyRect): ConveyPoint => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 })

/** State holder for `<convey-chemistry>`. */
export class ConveyChemistryState extends Emitter {
  #reactions: readonly ConveyReaction[]
  #draggingSource: ConveyValence | null = null
  #dragPosition: ConveyPoint | null = null
  #hoveredTarget: ConveyValence | null = null
  #lastRepelledTargetId: string | null = null
  readonly boundsBySubject = new Map<string, ConveyRect>()
  readonly valenceBySubject = new Map<string, ConveyValence>()

  constructor(reactions: readonly ConveyReaction[] = []) {
    super()
    this.#reactions = reactions
  }

  get draggingSource(): ConveyValence | null {
    return this.#draggingSource
  }
  get dragPositionInRoot(): ConveyPoint | null {
    return this.#dragPosition
  }
  get hoveredTarget(): ConveyValence | null {
    return this.#hoveredTarget
  }
  get lastRepelledTargetId(): string | null {
    return this.#lastRepelledTargetId
  }
  get reactions(): readonly ConveyReaction[] {
    return this.#reactions
  }

  updateReactions(reactions: readonly ConveyReaction[]): void {
    this.#reactions = reactions
    this.notify()
  }

  /** Looks up the reaction for `sourceKind` meeting `targetKind`, or null if incompatible. */
  reactionFor(sourceKind: string, targetKind: string): ConveyReaction | null {
    return this.#reactions.find((r) => r.sourceKind === sourceKind && r.targetKind === targetKind) ?? null
  }

  /** Currently active reaction while dragging over a compatible target. */
  get activeReaction(): ConveyReaction | null {
    if (!this.#draggingSource || !this.#hoveredTarget) return null
    return this.reactionFor(this.#draggingSource.kind, this.#hoveredTarget.kind)
  }

  beginDrag(source: ConveyValence, startInRoot: ConveyPoint): void {
    this.#draggingSource = source
    this.#dragPosition = startInRoot
    this.#hoveredTarget = null
    this.#lastRepelledTargetId = null
    this.notify()
  }

  updateDrag(positionInRoot: ConveyPoint): void {
    this.#dragPosition = positionInRoot
    const srcId = this.#draggingSource?.subjectId
    let hovered: ConveyValence | null = null
    for (const [id, rect] of this.boundsBySubject) {
      if (id !== srcId && rectContains(rect, positionInRoot)) {
        hovered = this.valenceBySubject.get(id) ?? null
        break
      }
    }
    this.#hoveredTarget = hovered
    this.notify()
  }

  /** Finishes a drag, executing the matching reaction or repelling if incompatible. */
  drop(): ConveyDropOutcome {
    const source = this.#draggingSource
    const target = this.#hoveredTarget
    this.#draggingSource = null
    this.#dragPosition = null
    this.#hoveredTarget = null
    let outcome: ConveyDropOutcome
    if (!source || !target) {
      outcome = { kind: 'cancelled' }
    } else {
      const reaction = this.reactionFor(source.kind, target.kind)
      if (reaction) {
        this.#lastRepelledTargetId = null
        reaction.onReact(source, target)
        outcome = { kind: 'reacted', reaction, source, target }
      } else {
        this.#lastRepelledTargetId = target.subjectId
        outcome = { kind: 'repelled', source, target }
      }
    }
    this.notify()
    return outcome
  }

  cancelDrag(): void {
    this.#draggingSource = null
    this.#dragPosition = null
    this.#hoveredTarget = null
    this.notify()
  }
}

export interface ConveyChemistryDropDetail {
  outcome: ConveyDropOutcome
}

export class ConveyChemistryElement extends ConveyElementBase {
  #state = new ConveyChemistryState()
  #unsubscribe: (() => void) | undefined
  #path!: SVGPathElement
  #status!: HTMLElement
  #mutations: MutationObserver | undefined
  /** Reagents by subject id: the element and where its valence came from. */
  #reagents = new Map<string, { el: HTMLElement; valence: ConveyValence; manual: boolean }>()
  #releases = new Map<HTMLElement, () => void>()
  #pointerId: number | null = null
  #grabbed: HTMLElement | null = null
  #lastAnnouncement = ''

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
        path { fill: none; stroke-width: 2; stroke-linecap: round; stroke: ${alpha(ConveyColorVar.Primary, 45)}; }
        path[hidden] { display: none; }
        path[data-match] { stroke: ${ConveyColorVar.Primary}; }
        path[data-mismatch] { stroke: ${ConveyColorVar.Error}; }
        .status { ${SR_ONLY} }
        ::slotted([data-reagent]) { touch-action: none; cursor: grab; }
        ::slotted([data-reagent]:focus-visible) { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; ${followShape('control', '0.5rem')} }
        ::slotted([data-chemistry='source']) { cursor: grabbing; }
        ::slotted([data-chemistry='target']) { outline: 2px solid ${ConveyColorVar.Primary}; outline-offset: 2px; }
        ::slotted([data-chemistry='target'][data-mismatch]) { outline-color: ${ConveyColorVar.Error}; }
      </style>
      <slot></slot>
      <svg part="bridge" aria-hidden="true"><path hidden></path></svg>
      <div class="status" role="status" aria-live="polite" aria-atomic="true"></div>
    `
    this.#path = shadow.querySelector('path')!
    this.#status = shadow.querySelector('.status')!
    this.#subscribe()
  }

  /** The state this host reads and writes. Assigning one lets code (or another host) share it. */
  get state(): ConveyChemistryState {
    return this.#state
  }
  set state(value: ConveyChemistryState) {
    this.#unsubscribe?.()
    this.#state = value
    for (const { valence } of this.#reagents.values()) this.#state.valenceBySubject.set(valence.subjectId, valence)
    this.#subscribe()
    this.#paint()
  }

  get reactions(): readonly ConveyReaction[] {
    return this.#state.reactions
  }
  set reactions(value: readonly ConveyReaction[]) {
    this.#state.updateReactions(value)
  }

  /** Registers `el` as a reagent with `valence` from script (not removed by a rescan). */
  registerReagent(el: HTMLElement, valence: ConveyValence): () => void {
    this.#addReagent(el, valence, true)
    return () => this.#removeReagent(valence.subjectId)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'reactions'])
    this.addEventListener('pointerdown', this.#onPointerDown)
    this.addEventListener('pointermove', this.#onPointerMove)
    this.addEventListener('pointerup', this.#onPointerUp)
    this.addEventListener('pointercancel', this.#onPointerCancel)
    this.addEventListener('keydown', this.#onKeyDown)
    this.addEventListener('focusout', this.#onFocusOut)
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#scan())
      this.#mutations.observe(this, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-reagent', 'data-kind', 'data-label'],
      })
    }
    this.#scan()
  }

  disconnectedCallback(): void {
    this.removeEventListener('pointerdown', this.#onPointerDown)
    this.removeEventListener('pointermove', this.#onPointerMove)
    this.removeEventListener('pointerup', this.#onPointerUp)
    this.removeEventListener('pointercancel', this.#onPointerCancel)
    this.removeEventListener('keydown', this.#onKeyDown)
    this.removeEventListener('focusout', this.#onFocusOut)
    this.#mutations?.disconnect()
    for (const id of [...this.#reagents.keys()]) this.#removeReagent(id)
    this.#state.cancelDrag()
  }

  #subscribe(): void {
    this.#unsubscribe = this.#state.onChange(() => this.#paint())
  }

  // ── Reagents ───────────────────────────────────────────────────────────────────────────────

  #addReagent(el: HTMLElement, valence: ConveyValence, manual: boolean): void {
    const existing = this.#reagents.get(valence.subjectId)
    if (existing && existing.el !== el) this.#removeReagent(valence.subjectId)
    this.#reagents.set(valence.subjectId, { el, valence, manual })
    this.#state.valenceBySubject.set(valence.subjectId, valence)
    if (!el.hasAttribute('data-reagent')) el.setAttribute('data-reagent', valence.subjectId)
    if (!el.hasAttribute('tabindex') && !(el instanceof HTMLButtonElement) && !(el instanceof HTMLAnchorElement)) {
      el.tabIndex = 0
    }
    if (!this.#releases.has(el)) this.#releases.set(el, employ(el, ConveyChemistryJobs))
    this.#measure(valence.subjectId)
  }

  #removeReagent(id: string): void {
    const entry = this.#reagents.get(id)
    if (!entry) return
    this.#releases.get(entry.el)?.()
    this.#releases.delete(entry.el)
    this.#reagents.delete(id)
    this.#state.valenceBySubject.delete(id)
    this.#state.boundsBySubject.delete(id)
  }

  #scan(): void {
    const found = new Map<string, HTMLElement>()
    for (const el of this.querySelectorAll<HTMLElement>('[data-reagent]')) {
      const id = el.dataset.reagent!
      if (id.trim() !== '' && !found.has(id)) found.set(id, el)
    }
    for (const [id, entry] of [...this.#reagents]) {
      if (!entry.manual && found.get(id) !== entry.el) this.#removeReagent(id)
    }
    for (const [id, el] of found) {
      const valence: ConveyValence = {
        subjectId: id,
        kind: el.dataset.kind ?? '',
        label: (el.dataset.label ?? el.getAttribute('alt') ?? el.textContent ?? '').trim() || id,
      }
      const current = this.#reagents.get(id)
      if (current?.manual && current.el === el) continue
      if (current && current.el === el && current.valence.kind === valence.kind && current.valence.label === valence.label) continue
      this.#addReagent(el, valence, false)
    }
  }

  #measure(id: string): void {
    const entry = this.#reagents.get(id)
    if (!entry) return
    const r = entry.el.getBoundingClientRect()
    this.#state.boundsBySubject.set(id, { left: r.left, top: r.top, right: r.right, bottom: r.bottom })
  }

  #measureAll(): void {
    for (const id of this.#reagents.keys()) this.#measure(id)
  }

  #reagentOf(target: EventTarget | null): { id: string; el: HTMLElement } | null {
    const el = (target as Element | null)?.closest?.('[data-reagent]') as HTMLElement | null
    if (!el || !this.contains(el)) return null
    for (const [id, entry] of this.#reagents) if (entry.el === el) return { id, el }
    return null
  }

  // ── Pointer ────────────────────────────────────────────────────────────────────────────────

  #onPointerDown = (e: Event): void => {
    const pe = e as PointerEvent
    if (this.#pointerId !== null || this.#grabbed !== null || (pe.pointerType === 'mouse' && pe.button !== 0)) return
    const hit = this.#reagentOf(pe.target)
    if (!hit) return
    this.#measureAll()
    this.#pointerId = pe.pointerId
    try {
      hit.el.setPointerCapture(pe.pointerId)
    } catch {
      // No capture (not rendered): the drag still follows events on the host.
    }
    this.#state.beginDrag(this.#reagents.get(hit.id)!.valence, { x: pe.clientX, y: pe.clientY })
  }

  #onPointerMove = (e: Event): void => {
    const pe = e as PointerEvent
    if (this.#pointerId !== pe.pointerId || !this.#state.draggingSource) return
    this.#measureAll()
    this.#state.updateDrag({ x: pe.clientX, y: pe.clientY })
  }

  #onPointerUp = (e: Event): void => {
    const pe = e as PointerEvent
    if (this.#pointerId !== pe.pointerId) return
    this.#pointerId = null
    this.#finish()
  }

  #onPointerCancel = (e: Event): void => {
    if (this.#pointerId !== (e as PointerEvent).pointerId) return
    this.#pointerId = null
    this.#state.cancelDrag()
  }

  /** Drops, plays the repel shake on the dragged reagent when incompatible, and tells the page. */
  #finish(): void {
    const source = this.#state.draggingSource
    const el = source ? this.#reagents.get(source.subjectId)?.el : undefined
    const outcome = this.#state.drop()
    if (outcome.kind === 'repelled' && el) void playRefuse(el, grammarOf(this), 6)
    this.dispatchEvent(new CustomEvent<ConveyChemistryDropDetail>('convey-chemistry-drop', { detail: { outcome }, bubbles: true }))
  }

  // ── Keyboard ───────────────────────────────────────────────────────────────────────────────

  #onKeyDown = (e: Event): void => {
    const ke = e as KeyboardEvent
    const hit = this.#reagentOf(ke.target)
    if (!hit) return
    if (this.#grabbed === null) {
      if (ke.key === 'Enter' || ke.key === ' ') {
        ke.preventDefault()
        this.#measureAll()
        this.#grabbed = hit.el
        const b = this.#state.boundsBySubject.get(hit.id)!
        this.#state.beginDrag(this.#reagents.get(hit.id)!.valence, rectCenter(b))
      }
      return
    }
    if (hit.el !== this.#grabbed) return
    if (ke.key === 'Escape') {
      ke.preventDefault()
      this.#grabbed = null
      this.#state.cancelDrag()
    } else if (ke.key === 'Enter' || ke.key === ' ') {
      ke.preventDefault()
      this.#grabbed = null
      this.#finish()
    } else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Tab'].includes(ke.key)) {
      ke.preventDefault()
      const forward = ke.key === 'ArrowRight' || ke.key === 'ArrowDown' || (ke.key === 'Tab' && !ke.shiftKey)
      this.#cycleTarget(hit.id, forward ? 1 : -1)
    }
  }

  #onFocusOut = (e: Event): void => {
    if (this.#grabbed !== null && e.target === this.#grabbed) {
      this.#grabbed = null
      this.#state.cancelDrag()
    }
  }

  /** Moves the grabbed reagent's pointer to the next (or previous) other reagent. */
  #cycleTarget(sourceId: string, step: 1 | -1): void {
    const ids = [...this.#reagents.keys()].filter((id) => id !== sourceId)
    if (ids.length === 0) return
    const current = this.#state.hoveredTarget?.subjectId
    const at = current === undefined ? -1 : ids.indexOf(current)
    // Nothing hovered yet: forward starts at the first other reagent, backward at the last.
    const next = at === -1 ? ids[step === 1 ? 0 : ids.length - 1]! : ids[(at + step + ids.length) % ids.length]!
    this.#measureAll()
    const bounds = this.#state.boundsBySubject.get(next)
    if (bounds) this.#state.updateDrag(rectCenter(bounds))
  }

  // ── Painting ───────────────────────────────────────────────────────────────────────────────

  #paint(): void {
    const state = this.#state
    const source = state.draggingSource
    const target = state.hoveredTarget
    const reaction = state.activeReaction
    for (const [id, entry] of this.#reagents) {
      const role = source?.subjectId === id ? 'source' : target?.subjectId === id ? 'target' : ''
      if (role) entry.el.setAttribute('data-chemistry', role)
      else entry.el.removeAttribute('data-chemistry')
      entry.el.toggleAttribute('data-mismatch', role === 'target' && reaction === null)
    }
    const announcement = conveyChemistryAnnouncement(source, target, reaction)
    if (announcement !== this.#lastAnnouncement) {
      this.#lastAnnouncement = announcement
      this.#status.textContent = announcement
    }
    const dragPos = state.dragPositionInRoot
    const srcBounds = source ? state.boundsBySubject.get(source.subjectId) : undefined
    if (!source || !dragPos || !srcBounds) {
      this.#path.setAttribute('hidden', '')
      return
    }
    const host = this.getBoundingClientRect()
    const start = rectCenter(srcBounds)
    const targetBounds = target ? state.boundsBySubject.get(target.subjectId) : undefined
    const end = targetBounds ? rectCenter(targetBounds) : dragPos
    const sx = start.x - host.left
    const sy = start.y - host.top
    const ex = end.x - host.left
    const ey = end.y - host.top
    // convey: a quadratic arc whose control point sits 24 px above the higher end.
    const mx = (sx + ex) / 2
    const my = Math.min(sy, ey) - 24
    this.#path.setAttribute('d', `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`)
    this.#path.toggleAttribute('data-match', reaction !== null)
    this.#path.toggleAttribute('data-mismatch', target !== null && reaction === null)
    this.#path.removeAttribute('hidden')
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-chemistry')) {
  customElements.define('convey-chemistry', ConveyChemistryElement)
}
