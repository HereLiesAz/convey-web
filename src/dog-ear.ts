import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { notRendered, overlayLocal } from './overlay.js'
import { grammarOf, whenContextReady } from './context.js'
import { animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyAct, defaultReversalWindows, type ConveyActVerb } from './act.js'
import { ConveyViolationError } from './weight.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for "Discard unsaved changes?". Invented in this library; `convey`
 * has no counterpart yet.
 *
 * The dialog stops a person on their way out and makes them decide, about work they cannot see,
 * before they may leave. A dog-ear lets them leave. The edits are kept, by value, and the row they
 * came from shows it on itself: its corner is folded, like a page marked to come back to
 * (`one-element.per-element`). Nothing else on the page says "unsaved".
 *
 * - **Leave with edits:** the caller calls `fold(id, draft)`. The corner of the row with that
 *   `data-id` folds over (the `reveal` meaning).
 * - **Re-enter to resume:** the caller opens the row as it always does and calls `resume(id)`,
 *   which hands the draft back and opens the fold (`navigate`, the `return` verb's meaning). The
 *   editor owns the draft again; leaving with edits folds it again.
 * - **Press it flat to commit:** a click, Enter or Space on the fold presses it flat (`confirm`)
 *   and fires `convey-commit` with the draft: the caller's signal to save it for real.
 * - **Tear it off to discard:** dragging the fold away past `TEAR_PX`, or Delete/Backspace on it,
 *   tears it off (`dismiss`). What is left is a Ghost: the row's corner, torn, for `window-ms`
 *   (default 10 s, the item scope's `behavior.ghost-window`). Pressing the torn corner puts the fold
 *   back with its draft; letting the window pass fires `convey-dog-ear-discard`, and the draft is
 *   gone. The window does not pass while the torn corner has focus.
 *
 * **Drafts are stored by value.** `fold` keeps a structured clone of the draft (`cloneDraft`), so
 * the editor's later mutations do not reach it, and a draft that cannot be cloned (a function, a
 * DOM node), or without `structuredClone` one JSON would change, is refused with
 * `ConveyViolationError`. A draft does not need its row: one whose row is
 * not in the DOM (virtualized, re-rendered, not loaded yet) is kept and drawn when the row comes
 * back. `drafts` is every kept draft as a plain record, for an app's own persistence, and setting it
 * folds each one without announcing. `convey-dog-ear-change` fires whenever the kept drafts change.
 *
 * ```html
 * <convey-dog-ear label="Draft" style="--convey-dog-ear-ground: #000">
 *   <a data-id="note-1" href="/notes/1">Groceries</a>
 *   <a data-id="note-2" href="/notes/2">Letter to Ada</a>
 * </convey-dog-ear>
 * <script>
 *   editor.onLeave = (id, edits) => edits && dogEar.fold(id, edits)
 *   editor.onOpen = (id) => editor.load(dogEar.resume(id) ?? store.get(id))
 *   dogEar.addEventListener('convey-commit', (e) => store.save(e.detail.id, e.detail.draft))
 * </script>
 * ```
 *
 * The fold is drawn over the row's top-right corner in the host's shadow tree: the cut corner is
 * painted `--convey-dog-ear-ground` (default `Canvas`: set it to the colour behind the rows) and
 * the flap `--convey-dog-ear-flap` (default the ground), outlined in `currentColor`. Its size is
 * `dogEarSize(row)`. Each fold is a real button: "Draft kept for “Groceries”. Press to save it,
 * Delete to discard it"; torn, "Draft for “Groceries” discarded. Press to undo". The buttons sit in
 * the shadow tree after the rows, so they come after them in tab order. A polite live region says
 * "Draft kept for “Groceries”", "Draft saved", "Draft discarded" and "Draft back".
 *
 * Reduced motion: under `rest` nothing moves. The fold appears and goes at once, a torn flap is
 * simply gone, and dragging a fold still follows the finger.
 *
 * Attributes: `label` (what a draft is called, default "Draft"), `window-ms`. Properties: `drafts`.
 * Methods: `fold(id, draft, options?)`, `resume(id)`, `commit(id)`, `tear(id)`, `restore(id)`,
 * `draftOf(id)`, `stateOf(id)`. Events: `convey-commit` and `convey-dog-ear-discard` with a
 * `ConveyDogEarDetail`; `convey-dog-ear-change` with `{ drafts }`.
 *
 * Jobs (`employment.jobs`): Report (there is unsaved work), Locate (on the row it belongs to),
 * Confirm (pressing it flat), Receive (the row receives the edits its editor could not keep).
 */

/** The jobs a dog-ear does (`employment.jobs`). */
export const ConveyDogEarJobs: readonly ConveyJob[] = Object.freeze(['report', 'locate', 'confirm', 'receive'])

/** Where a row's draft is: `flat` when it has none. */
export type ConveyDogEarState = 'flat' | 'folded' | 'torn'

/** `detail` of `convey-commit` and `convey-dog-ear-discard`. */
export interface ConveyDogEarDetail {
  readonly id: string
  /** A clone of the kept draft. */
  readonly draft: unknown
  /** The act `fold` was given, if any. */
  readonly act: ConveyAct | null
}

/** `detail` of `convey-dog-ear-change`: every kept draft (not torn ones), cloned. */
export interface ConveyDogEarChangeDetail {
  readonly drafts: Readonly<Record<string, unknown>>
}

/** Options for `fold`. */
export interface ConveyDogEarFoldOptions {
  /**
   * The act that pressing the fold flat performs (an `alter`, `create` or `send`), for the words
   * ("Draft sent"). A `destroy` is refused: committing a draft keeps it.
   */
  readonly act?: ConveyAct | null
  /** Fold without announcing it (restoring persisted drafts). */
  readonly quiet?: boolean
}

/** The longest delay `setTimeout` keeps; past it the timer fires at once. */
const MAX_TIMER_MS = 2 ** 31 - 1
/** How far a fold must be dragged before letting go tears it off. */
export const TEAR_PX = 40
/** Pointer travel before a press on a fold is a drag. */
const DRAG_SLOP_PX = 4

/** The fold's side in px for a row of this size: 30% of its shorter side, from 12 to 28. */
export function dogEarSize(box: { readonly width: number; readonly height: number }): number {
  const side = Math.min(box.width, box.height) * 0.3
  return Math.round(Math.max(12, Math.min(28, side)))
}

/**
 * A copy of `draft` that shares nothing with it: `structuredClone`, else a JSON round trip.
 * Throws `ConveyViolationError` for what cannot be copied by value (functions, symbols, DOM nodes)
 * and for `undefined`, which is no draft, and for a `SharedArrayBuffer` anywhere in it (a clone would
 * share its memory). Without `structuredClone`, a draft JSON would change (a
 * `Date`, a `Map`, an `undefined` property, a non-finite number) is refused rather than altered.
 */
export function cloneDraft<T>(draft: T): T {
  if (draft === undefined) throw new ConveyViolationError('A dog-ear keeps a draft: undefined is not one.')
  if (typeof Node !== 'undefined' && draft instanceof Node) {
    throw new ConveyViolationError('A draft is kept by value: a DOM node is not a value. Keep its data instead.')
  }
  try {
    // structuredClone shares a SharedArrayBuffer's memory instead of copying it: not by value.
    if (sharesMemory(draft, new Set())) throw new TypeError('it holds a SharedArrayBuffer, whose memory a copy would share')
    if (typeof structuredClone === 'function') return structuredClone(draft)
    assertJsonFaithful(draft, 'draft', new Set())
    const json = JSON.stringify(draft)
    if (json === undefined) throw new TypeError('not serializable')
    return JSON.parse(json) as T
  } catch (error) {
    throw new ConveyViolationError(
      `A draft is kept by value and this one cannot be copied (${error instanceof Error ? error.message : String(error)}).`,
    )
  }
}

/** Whether `value` holds a `SharedArrayBuffer` (directly, under a view, or anywhere nested). */
function sharesMemory(value: unknown, seen: Set<object>): boolean {
  if (typeof SharedArrayBuffer === 'undefined' || value === null || typeof value !== 'object') return false
  if (seen.has(value)) return false
  seen.add(value)
  if (value instanceof SharedArrayBuffer) return true
  if (ArrayBuffer.isView(value)) return value.buffer instanceof SharedArrayBuffer
  if (value instanceof Map) {
    for (const [k, v] of value) if (sharesMemory(k, seen) || sharesMemory(v, seen)) return true
    return false
  }
  if (value instanceof Set) {
    for (const v of value) if (sharesMemory(v, seen)) return true
    return false
  }
  for (const v of Object.values(value)) if (sharesMemory(v, seen)) return true
  return false
}

/** Throws unless a JSON round trip gives `value` back unchanged: plain data only. */
function assertJsonFaithful(value: unknown, path: string, seen: Set<object>): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return
    throw new TypeError(`${path} is ${value}, which JSON cannot keep`)
  }
  if (typeof value !== 'object') throw new TypeError(`${path} is a ${typeof value}`)
  if (seen.has(value)) throw new TypeError(`${path} refers back to itself`)
  const proto = Object.getPrototypeOf(value)
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) {
    throw new TypeError(`${path} is a ${value.constructor?.name ?? 'non-plain object'}, not plain data`)
  }
  seen.add(value)
  if (Object.getOwnPropertySymbols(value).length > 0) throw new TypeError(`${path} has symbol keys`)
  for (const [key, item] of Object.entries(value)) assertJsonFaithful(item, `${path}.${key}`, seen)
  seen.delete(value)
}

const PHRASES: Partial<Record<ConveyActVerb, string>> = { alter: 'saved', create: 'created', send: 'sent' }

interface Fold {
  readonly id: string
  draft: unknown
  act: ConveyAct | null
  state: Exclude<ConveyDogEarState, 'flat'>
  corner: HTMLButtonElement | null
  timer: ReturnType<typeof setTimeout> | undefined
  held: boolean
}

const SVG_NS = 'http://www.w3.org/2000/svg'

export class ConveyDogEarElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['window-ms']
  }

  #shadow: ShadowRoot
  #corners: HTMLElement
  #status: HTMLElement
  #folds = new Map<string, Fold>()
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #mutations: MutationObserver | undefined
  #resize: ResizeObserver | undefined
  #frame: number | undefined
  /** Rows whose size the resize observer watches, so a fold follows its row. */
  #observed = new Set<HTMLElement>()
  #drag: { fold: Fold; x: number; y: number; moved: boolean; dx: number; dy: number; pointerId: number } | undefined
  #suppressClick = false
  readonly #onViewport = () => this.#scheduleDraw()

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .corners { position: absolute; left: 0; top: 0; width: 100%; height: 0; z-index: 1; }
        .corner {
          position: absolute; padding: 0; margin: 0; border: 0; background: none; color: inherit; font: inherit;
          cursor: pointer; transform-origin: 100% 0; touch-action: none; -webkit-tap-highlight-color: transparent;
        }
        .corner[hidden] { display: none; }
        .corner:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
        .corner svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
        .ground polygon { fill: var(--convey-dog-ear-ground, Canvas); }
        .ground polyline { fill: none; stroke: currentColor; stroke-width: 1px; vector-effect: non-scaling-stroke; display: none; }
        .flap polygon {
          fill: var(--convey-dog-ear-flap, var(--convey-dog-ear-ground, Canvas));
          stroke: currentColor; stroke-width: 1px; stroke-linejoin: round; vector-effect: non-scaling-stroke;
        }
        .corner[data-state="torn"] .flap { display: none; }
        .corner[data-state="torn"] .ground polyline { display: inline; stroke-dasharray: 2 2; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <slot></slot>
      <div class="corners" part="corners"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#corners = this.#shadow.querySelector('.corners')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    // `drafts` assigned before the upgrade would shadow the accessor and never fold.
    upgradeProperty(this, 'drafts')
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyDogEarJobs))
    })
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.#onViewport)
      window.addEventListener('scroll', this.#onViewport, true)
    }
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#scheduleDraw())
      this.#mutations.observe(this, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-id', 'style', 'class', 'hidden'],
      })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#scheduleDraw())
      this.#resize.observe(this)
    }
    this.#observed.clear()
    this.#draw()
    for (const fold of this.#folds.values()) {
      // Focus does not survive a move, and a removed button gets no blur: re-read who holds.
      fold.held = fold.state === 'torn' && this.#hasFocus(fold)
      if (fold.state === 'torn' && !fold.held) this.#startWindow(fold)
    }
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.#onViewport)
      window.removeEventListener('scroll', this.#onViewport, true)
    }
    this.#mutations?.disconnect()
    this.#resize?.disconnect()
    this.#observed.clear()
    this.#mutations = undefined
    this.#resize = undefined
    if (this.#frame !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.#frame)
    this.#frame = undefined
    for (const fold of this.#folds.values()) this.#clearWindow(fold)
    // A torn corner that leaves the page cannot be pressed: its discard stands. A move (disconnect
    // and reconnect in one run) is not a departure.
    queueMicrotask(() => {
      if (this.isConnected) return
      for (const fold of [...this.#folds.values()]) if (fold.state === 'torn') this.#discard(fold)
    })
  }

  attributeChangedCallback(): void {
    for (const fold of this.#folds.values()) if (fold.state === 'torn' && !fold.held) this.#startWindow(fold)
  }

  /** Every kept draft (folded, not torn), cloned. Setting it folds each one quietly. */
  get drafts(): Readonly<Record<string, unknown>> {
    const out: Record<string, unknown> = {}
    for (const fold of this.#folds.values()) {
      if (fold.state !== 'folded') continue
      // Defined, not assigned: an id of "__proto__" must be an own property, not the prototype.
      Object.defineProperty(out, fold.id, { value: cloneDraft(fold.draft), enumerable: true, writable: true, configurable: true })
    }
    return out
  }

  set drafts(record: Readonly<Record<string, unknown>> | null | undefined) {
    for (const [id, draft] of Object.entries(record ?? {})) this.fold(id, draft, { quiet: true })
  }

  /** Where the row `id`'s draft is. */
  stateOf(id: string): ConveyDogEarState {
    return this.#folds.get(id)?.state ?? 'flat'
  }

  /** A clone of the draft kept for `id` (folded or torn), or `undefined`. Leaves it kept. */
  draftOf(id: string): unknown {
    const fold = this.#folds.get(id)
    return fold === undefined ? undefined : cloneDraft(fold.draft)
  }

  /**
   * Keeps `draft` for the row `id` (by value) and folds its corner. Folding a row that is already
   * folded replaces the draft; folding a torn one puts the fold back with the new draft.
   */
  fold(id: string, draft: unknown, options: ConveyDogEarFoldOptions = {}): void {
    if (typeof id !== 'string' || id.trim() === '') throw new ConveyViolationError('<convey-dog-ear>.fold needs a row id.')
    const act = options.act ?? null
    if (act !== null) {
      if (!ConveyAct.isAct(act)) throw new ConveyViolationError('<convey-dog-ear>.fold takes a ConveyAct made by one of its factories.')
      if (act.verb === 'destroy') {
        throw new ConveyViolationError(`"${act.id}" destroys: pressing a draft flat keeps it. Tearing the fold off is the discard.`)
      }
      if (PHRASES[act.verb] === undefined) {
        throw new ConveyViolationError(`"${act.id}" is a ${act.verb}: pressing a draft flat saves, creates or sends it.`)
      }
    }
    const value = cloneDraft(draft)
    const existing = this.#folds.get(id)
    if (existing !== undefined) {
      this.#clearWindow(existing)
      existing.draft = value
      existing.act = act
      const wasTorn = existing.state === 'torn'
      existing.state = 'folded'
      existing.held = false
      this.#draw()
      if (wasTorn && existing.corner !== null) this.#foldIn(existing.corner)
      if (!options.quiet) this.#announce(`${this.#noun()} kept for ${this.#quoted(id)}`)
      this.#changed()
      return
    }
    const fold: Fold = { id, draft: value, act, state: 'folded', corner: null, timer: undefined, held: false }
    this.#folds.set(id, fold)
    this.#draw()
    if (fold.corner !== null && !options.quiet) this.#foldIn(fold.corner)
    if (!options.quiet) this.#announce(`${this.#noun()} kept for ${this.#quoted(id)}`)
    this.#changed()
  }

  /**
   * The person re-entered the row `id`: hands its draft back (a clone) and opens the fold. Returns
   * `undefined` when nothing is folded there; a torn draft's discard stands and it is gone.
   */
  resume(id: string): unknown {
    const fold = this.#folds.get(id)
    if (fold === undefined) return undefined
    if (fold.state === 'torn') {
      this.#discard(fold)
      return undefined
    }
    this.#folds.delete(id)
    this.#remove(fold, 'navigate')
    this.#changed()
    return fold.draft
  }

  /** Presses the fold flat: fires `convey-commit` with the draft and forgets it. */
  commit(id: string): void {
    const fold = this.#folds.get(id)
    if (fold === undefined || fold.state !== 'folded') return
    this.#folds.delete(id)
    const hadFocus = this.#hasFocus(fold)
    this.#remove(fold, 'confirm')
    if (hadFocus) this.#focusRow(id)
    this.#announce(`${this.#noun()} ${fold.act !== null ? PHRASES[fold.act.verb] : 'saved'}`)
    this.#emit('convey-commit', fold)
    this.#changed()
  }

  /** Tears the fold off: the draft is discarded once the Ghost's window passes. */
  tear(id: string, direction: { x: number; y: number } = { x: 1, y: -1 }): void {
    const fold = this.#folds.get(id)
    if (fold === undefined || fold.state !== 'folded') return
    fold.state = 'torn'
    const corner = fold.corner
    if (corner !== null) {
      const flap = corner.querySelector('.flap') as SVGSVGElement
      const length = Math.hypot(direction.x, direction.y) || 1
      const from = flap.style.transform === '' ? 'translate(0px, 0px)' : flap.style.transform
      const away = `translate(${Math.round((direction.x / length) * TEAR_PX * 1.5)}px, ${Math.round((direction.y / length) * TEAR_PX * 1.5)}px) rotate(${direction.x >= 0 ? 24 : -24}deg)`
      flap.style.transform = ''
      const { durationMs, easing } = this.#timing('dismiss')
      // The torn flap is a copy that falls away; the corner itself shows the tear at once.
      const ghost = flap.cloneNode(true) as SVGSVGElement
      ghost.style.display = 'block'
      corner.append(ghost)
      const anim = safeAnimate(ghost, [{ transform: from, opacity: 1 }, { transform: away, opacity: 0 }], {
        duration: durationMs,
        easing,
      })
      if (anim === undefined) ghost.remove()
      else anim.finished.then(() => ghost.remove(), () => ghost.remove())
    }
    this.#draw()
    this.#announce(`${this.#noun()} discarded`)
    if (!this.#hasFocus(fold)) this.#startWindow(fold)
    else fold.held = true
    this.#changed()
  }

  /** Puts a torn fold back, with its draft. */
  restore(id: string): void {
    const fold = this.#folds.get(id)
    if (fold === undefined || fold.state !== 'torn') return
    this.#clearWindow(fold)
    fold.state = 'folded'
    fold.held = false
    this.#draw()
    if (fold.corner !== null) this.#foldIn(fold.corner)
    this.#announce(`${this.#noun()} back`)
    this.#changed()
  }

  // ── The window ────────────────────────────────────────────────────────────

  #windowMs(): number {
    const raw = this.getAttribute('window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TIMER_MS) : defaultReversalWindows.item
  }

  #startWindow(fold: Fold): void {
    this.#clearWindow(fold)
    if (!this.isConnected) return
    fold.timer = setTimeout(() => this.#discard(fold), this.#windowMs())
  }

  #clearWindow(fold: Fold): void {
    if (fold.timer !== undefined) clearTimeout(fold.timer)
    fold.timer = undefined
  }

  #discard(fold: Fold): void {
    if (this.#folds.get(fold.id) !== fold || fold.state !== 'torn') return
    this.#clearWindow(fold)
    this.#folds.delete(fold.id)
    const hadFocus = this.#hasFocus(fold)
    this.#remove(fold, null)
    if (hadFocus) this.#focusRow(fold.id)
    this.#emit('convey-dog-ear-discard', fold)
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  #rowOf(id: string): HTMLElement | null {
    for (const el of this.querySelectorAll<HTMLElement>('[data-id]')) if (el.dataset.id === id) return el
    return null
  }

  #scheduleDraw(): void {
    if (this.#frame !== undefined || this.#folds.size === 0) return
    if (typeof requestAnimationFrame !== 'function') {
      this.#draw()
      return
    }
    this.#frame = requestAnimationFrame(() => {
      this.#frame = undefined
      this.#draw()
    })
  }

  /** Places every fold on its row's corner; hides one whose row is not in the DOM. */
  #draw(): void {
    const local = overlayLocal(this)
    const rows = new Set<HTMLElement>()
    for (const fold of this.#folds.values()) {
      const corner = fold.corner ?? this.#makeCorner(fold)
      const row = this.#rowOf(fold.id)
      if (row !== null) rows.add(row)
      corner.dataset.state = fold.state
      // A row that is not in the DOM, or filtered out of view, keeps its draft but shows no fold.
      if (row === null || notRendered(row)) {
        corner.hidden = true
        continue
      }
      corner.hidden = false
      const b = local(row.getBoundingClientRect())
      const size = dogEarSize(b)
      corner.style.left = `${Math.round((b.right - size) * 10) / 10}px`
      corner.style.top = `${Math.round(b.top * 10) / 10}px`
      corner.style.width = `${size}px`
      corner.style.height = `${size}px`
      const what = this.#quoted(fold.id)
      corner.setAttribute(
        'aria-label',
        fold.state === 'torn'
          ? `${this.#noun()} for ${what} discarded. Press to undo`
          : `${this.#noun()} kept for ${what}. Press to save it, Delete to discard it`,
      )
    }
    this.#watch(rows)
  }

  /** Keeps the resize observer on exactly the rows that carry a fold. */
  #watch(rows: Set<HTMLElement>): void {
    const resize = this.#resize
    if (resize === undefined) return
    for (const row of this.#observed) if (!rows.has(row)) resize.unobserve(row)
    for (const row of rows) if (!this.#observed.has(row)) resize.observe(row)
    this.#observed = rows
  }

  #makeCorner(fold: Fold): HTMLButtonElement {
    const corner = this.ownerDocument.createElement('button')
    corner.type = 'button'
    corner.className = 'corner'
    corner.setAttribute('part', 'fold')
    corner.dataset.id = fold.id
    const ground = this.ownerDocument.createElementNS(SVG_NS, 'svg')
    ground.setAttribute('class', 'ground')
    ground.setAttribute('viewBox', '0 0 1 1')
    ground.setAttribute('preserveAspectRatio', 'none')
    ground.setAttribute('aria-hidden', 'true')
    // The cut corner, and the torn edge left when the flap is gone.
    ground.innerHTML =
      '<polygon points="0,0 1,0 1,1"/><polyline points="0,0 0.22,0.14 0.3,0.33 0.52,0.44 0.6,0.66 0.82,0.75 1,1"/>'
    const flap = this.ownerDocument.createElementNS(SVG_NS, 'svg')
    flap.setAttribute('class', 'flap')
    flap.setAttribute('viewBox', '0 0 1 1')
    flap.setAttribute('preserveAspectRatio', 'none')
    flap.setAttribute('aria-hidden', 'true')
    // The corner folded over its diagonal: its point lands at the bottom-left.
    flap.innerHTML = '<polygon points="0,0 1,1 0,1"/>'
    corner.append(ground, flap)
    corner.addEventListener('click', (e) => this.#onClick(fold, e))
    corner.addEventListener('keydown', (e) => this.#onKeyDown(fold, e))
    corner.addEventListener('pointerdown', (e) => this.#onPointerDown(fold, e))
    corner.addEventListener('pointermove', (e) => this.#onPointerMove(e))
    corner.addEventListener('pointerup', (e) => this.#onPointerUp(e))
    corner.addEventListener('pointercancel', (e) => {
      if (this.#drag?.pointerId === e.pointerId) this.#endDrag(false, true)
    })
    corner.addEventListener('focus', () => {
      if (fold.state !== 'torn') return
      fold.held = true
      this.#clearWindow(fold)
    })
    corner.addEventListener('blur', () => {
      if (fold.state !== 'torn' || !fold.held) return
      fold.held = false
      this.#startWindow(fold)
    })
    this.#corners.append(corner)
    fold.corner = corner
    return corner
  }

  #foldIn(corner: HTMLElement): void {
    const { durationMs, easing } = this.#timing('reveal')
    safeAnimate(corner, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: durationMs, easing })
  }

  /** Takes a fold's corner away: closing (`meaning`) or at once (`null`). */
  #remove(fold: Fold, meaning: string | null): void {
    this.#clearWindow(fold)
    const corner = fold.corner
    fold.corner = null
    if (corner === null) return
    if (meaning === null || corner.hidden) {
      corner.remove()
      return
    }
    corner.style.pointerEvents = 'none'
    corner.tabIndex = -1
    const { durationMs, easing } = this.#timing(meaning)
    const anim = safeAnimate(corner, [{ transform: 'scale(1)' }, { transform: 'scale(0)' }], {
      duration: durationMs,
      easing,
      fill: 'forwards',
    })
    if (anim === undefined) corner.remove()
    else anim.finished.then(() => corner.remove(), () => corner.remove())
  }

  #hasFocus(fold: Fold): boolean {
    return fold.corner !== null && this.#shadow.activeElement === fold.corner
  }

  #focusRow(id: string): void {
    const row = this.#rowOf(id)
    if (row === null) return
    // A row that is not focusable becomes programmatically focusable, so focus is not dropped to <body>.
    if (row.tabIndex < 0 && !row.hasAttribute('tabindex')) row.setAttribute('tabindex', '-1')
    row.focus()
  }

  // ── Press, drag, keys ─────────────────────────────────────────────────────

  #onClick(fold: Fold, e: MouseEvent): void {
    e.preventDefault()
    if (this.#suppressClick) {
      this.#suppressClick = false
      return
    }
    if (fold.state === 'torn') this.restore(fold.id)
    else this.commit(fold.id)
  }

  #onKeyDown(fold: Fold, e: KeyboardEvent): void {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return
    if (fold.state !== 'folded') return
    e.preventDefault()
    this.tear(fold.id)
  }

  #onPointerDown(fold: Fold, e: PointerEvent): void {
    if ((e.button !== undefined && e.button !== 0) || fold.state !== 'folded') return
    // One drag at a time: a second finger does not take over the first one's flap.
    if (this.#drag !== undefined || e.isPrimary === false) return
    this.#suppressClick = false
    this.#drag = { fold, x: e.clientX, y: e.clientY, moved: false, dx: 0, dy: 0, pointerId: e.pointerId }
    // Captured from the press, so a quick drag off the corner's edge still reaches it.
    try {
      fold.corner?.setPointerCapture?.(e.pointerId)
    } catch {
      // No pointer capture (jsdom, or the pointer is gone): the drag still follows corner events.
    }
  }

  #onPointerMove(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId || drag.fold.corner === null) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_SLOP_PX) return
      drag.moved = true
    }
    drag.dx = dx
    drag.dy = dy
    // The flap follows the finger, leaving the cut corner behind it.
    const flap = drag.fold.corner.querySelector('.flap') as SVGSVGElement
    flap.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`
  }

  #onPointerUp(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId) return
    this.#endDrag(drag.moved && Math.hypot(drag.dx, drag.dy) >= TEAR_PX)
  }

  #endDrag(torn: boolean, cancelled = false): void {
    const drag = this.#drag
    this.#drag = undefined
    if (drag === undefined || !drag.moved) return
    // A cancelled pointer produces no click, so there is none to swallow.
    if (!cancelled) this.#suppressClick = true
    const fold = drag.fold
    if (torn) {
      this.tear(fold.id, { x: drag.dx, y: drag.dy })
      return
    }
    // Let go short of the mark: the flap settles back onto the corner.
    const flap = fold.corner?.querySelector('.flap') as HTMLElement | null | undefined
    if (flap == null) return
    const { durationMs, easing } = this.#timing('morph')
    animateChange(flap, ['transform'], () => (flap.style.transform = ''), { duration: durationMs, easing })
  }

  // ── Words ─────────────────────────────────────────────────────────────────

  #timing(meaning: string): { durationMs: number; easing: string } {
    return toCss(grammarOf(this).get(meaning))
  }

  #noun(): string {
    const label = (this.getAttribute('label') ?? '').trim()
    if (label === '') return 'Draft'
    return label[0]!.toUpperCase() + label.slice(1)
  }

  #quoted(id: string): string {
    const text = (this.#rowOf(id)?.textContent ?? '').replace(/\s+/g, ' ').trim()
    return text === '' ? id : `“${text}”`
  }

  #announce(text: string): void {
    this.#status.textContent = text
  }

  #emit(type: string, fold: Fold): void {
    const detail: ConveyDogEarDetail = { id: fold.id, draft: cloneDraft(fold.draft), act: fold.act }
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  #changed(): void {
    const detail: ConveyDogEarChangeDetail = { drafts: this.drafts }
    this.dispatchEvent(new CustomEvent('convey-dog-ear-change', { detail }))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-dog-ear')) {
  customElements.define('convey-dog-ear', ConveyDogEarElement)
}
