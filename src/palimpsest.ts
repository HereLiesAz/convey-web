import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { animateChange, toCss } from './tokens/motion.js'
import { defaultReversalWindows } from './act.js'
import { notRendered, overlayLocal } from './overlay.js'
import { ConveyViolationError } from './weight.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for sync-conflict modals. Invented in this library; `convey` has no
 * counterpart yet.
 *
 * A conflict modal lists two whole copies of a record side by side, away from the record, and asks
 * which one to keep. A palimpsest leaves the record where it is and prints only what disagrees
 * twice, like a sheet run through the press two times out of register: a field that both versions
 * agree on reads once; a field they disagree on carries both impressions, slightly apart
 * (`one-element.per-element`). Nothing else says "conflict".
 *
 * - **Pull the sheets apart.** Hovering, focusing or pressing a doubled field separates its two
 *   impressions (`reveal`): one rises half a line, the other drops half a line, each with its
 *   version's label, so both can be read. Leaving lets them settle back out of register (`dismiss`).
 * - **Drag one into register.** Dragging an impression back over the field's own place, at least
 *   three quarters of the way, and letting go keeps it; a click, Enter or Space on it does the same.
 *   It settles into register (`confirm`) and the field reads its value. A shorter drag swings back.
 * - **The other becomes a Ghost.** The impression not kept stays, faint and out of register, for
 *   `window-ms` (default 10 s, the item scope's `behavior.ghost-window`). Pressing it opens the
 *   conflict again; letting the window pass fires `convey-commit`, the caller's signal to write the
 *   resolution. The window does not pass while the Ghost has focus.
 *
 * Fields are the descendants with `data-field` (their key; `data-label` names them in words). They
 * hold plain text: the palimpsest writes the kept value as the field's `textContent`, and restores
 * the text it found when a conflict is opened again. `compare(ours, theirs)` opens a conflict on
 * every field whose two values differ once whitespace is collapsed (`palimpsestDiff`), and returns
 * their keys; comparing again first commits any pending Ghost.
 *
 * ```html
 * <convey-palimpsest>
 *   <h2 data-field="title" data-label="Title">Dinner</h2>
 *   <p data-field="time" data-label="Time">7 pm</p>
 * </convey-palimpsest>
 * <script>
 *   palimpsest.compare(
 *     { label: 'Yours', values: { title: 'Dinner', time: '7 pm' } },
 *     { label: 'Ada’s', values: { title: 'Dinner', time: '8 pm' } },
 *   ) // ['time']
 *   palimpsest.addEventListener('convey-commit', (e) => api.resolve(e.detail.field, e.detail.value))
 * </script>
 * ```
 *
 * Each impression is a real button in the host's shadow tree, in the field's own type: "Yours:
 * 7 pm. Press to keep"; the Ghost, "Ada’s: 8 pm, not kept. Press to show both again". The field's
 * own text is hidden (`visibility`) while it is doubled, so it is not read twice. The buttons sit
 * after the fields in tab order. A polite live region says "1 field differs: Time", "Time: Ada’s
 * kept" and "Time: both versions shown". Separated impressions overlap whatever is half a line
 * above and below the field until the pointer or focus leaves.
 *
 * Reduced motion: under `rest` nothing moves on its own: the impressions separate, settle and
 * register at once, and a drag still follows the finger.
 *
 * Attributes: `window-ms`. Properties: `conflicts` (open keys). Methods: `compare(ours, theirs)`,
 * `choose(field, side)`, `restore(field)`, `stateOf(field)`. Events: `convey-palimpsest-choose` and
 * `convey-commit`, each with a `ConveyPalimpsestDetail`.
 *
 * Jobs (`employment.jobs`): Separate (the two versions), Identify (whose each is), Confirm
 * (registering one), Report (only what differs doubles), Locate (on the field itself).
 */

/** The jobs a palimpsest does (`employment.jobs`). */
export const ConveyPalimpsestJobs: readonly ConveyJob[] = Object.freeze(['separate', 'identify', 'confirm', 'report', 'locate'])

/** One version of the record: what it is called, and its value per field key. */
export interface ConveyPalimpsestVersion {
  readonly label: string
  readonly values: Readonly<Record<string, string>>
}

/** Which version. `ours` is the first passed to `compare`. */
export type ConveyPalimpsestSide = 'ours' | 'theirs'

/** Where a field is: `clear` (one impression), `doubled`, or `chosen` (a Ghost is pending). */
export type ConveyPalimpsestState = 'clear' | 'doubled' | 'chosen'

/** `detail` of `convey-palimpsest-choose` and `convey-commit`. */
export interface ConveyPalimpsestDetail {
  readonly field: string
  readonly side: ConveyPalimpsestSide
  readonly value: string
}

/** An impression's offset from register, in px. */
export interface ConveyPalimpsestOffset {
  readonly x: number
  readonly y: number
}

/** How far along the way back to register a drag must carry an impression to keep it. */
export const REGISTER_FRACTION = 0.75
/** The longest delay `setTimeout` keeps; past it the timer fires at once. */
const MAX_TIMER_MS = 2 ** 31 - 1
/** Pointer travel before a press on an impression is a drag. */
const DRAG_SLOP_PX = 4

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

/** `record[key]` when it is an own string property, else empty: `constructor` is not a value. */
const valueOf = (record: Readonly<Record<string, string>>, key: string): string => {
  if (!Object.prototype.hasOwnProperty.call(record, key)) return ''
  const v = record[key]
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

/**
 * The keys whose values differ between `ours` and `theirs` once whitespace is collapsed and
 * trimmed; a key missing on one side counts as empty. `ours`' keys first, in their order.
 */
export function palimpsestDiff(ours: Readonly<Record<string, string>>, theirs: Readonly<Record<string, string>>): string[] {
  const keys = [...new Set([...Object.keys(ours), ...Object.keys(theirs)])]
  return keys.filter((k) => normalize(valueOf(ours, k)) !== normalize(valueOf(theirs, k)))
}

const r = (n: number) => Math.round(n * 10) / 10

/**
 * Where each impression sits for a field set at `fontSizePx` on `lineHeightPx` lines. Out of
 * register (at rest): `ours` up and left by 0.12em by 0.08em, `theirs` the same down and right,
 * like a misregistered second pass. Separated: `ours` half a line up, `theirs` half a line down,
 * one line apart, so neither covers the other.
 */
export function palimpsestOffsets(
  fontSizePx: number,
  lineHeightPx: number,
  separated: boolean,
): Readonly<Record<ConveyPalimpsestSide, ConveyPalimpsestOffset>> {
  if (separated) {
    const half = r(lineHeightPx / 2)
    return { ours: { x: 0, y: -half }, theirs: { x: 0, y: half } }
  }
  const x = r(fontSizePx * 0.12)
  const y = r(fontSizePx * 0.08)
  return { ours: { x: -x, y: -y }, theirs: { x, y } }
}

interface Conflict {
  readonly key: string
  /** Rebound in `#draw` when the caller replaces the element carrying this key. */
  field: HTMLElement
  readonly values: Readonly<Record<ConveyPalimpsestSide, string>>
  readonly original: string
  savedVisibility: string
  state: Exclude<ConveyPalimpsestState, 'clear'>
  chosen: ConveyPalimpsestSide | null
  layer: HTMLElement
  impressions: Record<ConveyPalimpsestSide, HTMLButtonElement>
  separated: boolean
  hovered: boolean
  focused: boolean
  timer: ReturnType<typeof setTimeout> | undefined
  held: boolean
}

const SIDES: readonly ConveyPalimpsestSide[] = ['ours', 'theirs']
const COPIED = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'fontStretch',
  'fontVariationSettings',
  'letterSpacing',
  'wordSpacing',
  'lineHeight',
  'textAlign',
  'textTransform',
  'whiteSpace',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const

export class ConveyPalimpsestElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['window-ms']
  }

  #shadow: ShadowRoot
  #layers: HTMLElement
  #status: HTMLElement
  #conflicts = new Map<string, Conflict>()
  #labels: Record<ConveyPalimpsestSide, string> = { ours: 'Yours', theirs: 'Theirs' }
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #resize: ResizeObserver | undefined
  #mutations: MutationObserver | undefined
  /** Fields whose size the resize observer watches, so impressions follow their field. */
  #observed = new Set<HTMLElement>()
  #frame: number | undefined
  #drag:
    | { conflict: Conflict; side: ConveyPalimpsestSide; x: number; y: number; moved: boolean; progress: number; pointerId: number }
    | undefined
  #suppressClick = false
  readonly #onViewport = () => this.#scheduleDraw()

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .layers { position: absolute; left: 0; top: 0; width: 100%; height: 0; z-index: 1; }
        .layer { position: absolute; box-sizing: border-box; }
        .impression {
          position: absolute; left: 0; right: 0; box-sizing: border-box; margin: 0; border: 0; background: none;
          color: inherit; text-align: inherit; cursor: grab; touch-action: none; -webkit-tap-highlight-color: transparent;
          overflow-wrap: anywhere;
        }
        .impression:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
        .impression[data-side="theirs"] { opacity: 0.55; }
        .impression[data-dragging] { cursor: grabbing; opacity: 1; }
        .impression[data-ghost] { opacity: 0.22; cursor: pointer; }
        .impression[hidden] { display: none; }
        .who {
          font-size: 0.6em; letter-spacing: 0.08em; text-transform: uppercase; margin-inline-start: 0.75em;
          vertical-align: 0.2em; opacity: 0; transition: opacity 120ms;
        }
        .layer[data-separated] .impression:not([data-ghost]) .who { opacity: 0.8; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <slot></slot>
      <div class="layers" part="layers"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#layers = this.#shadow.querySelector('.layers')!
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyPalimpsestJobs))
    })
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.#onViewport)
      window.addEventListener('scroll', this.#onViewport, true)
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#scheduleDraw())
      this.#resize.observe(this)
    }
    this.#observed.clear()
    if (typeof MutationObserver !== 'undefined') {
      // Fields that move, are replaced or change key (not only the host resizing) redraw.
      this.#mutations = new MutationObserver(() => this.#scheduleDraw())
      this.#mutations.observe(this, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-field', 'style', 'class', 'hidden'],
      })
    }
    this.#draw()
    for (const c of this.#conflicts.values()) {
      // Focus does not survive a move, and a removed button gets no focusout: re-read who holds.
      const ghost = this.#ghostOf(c)
      c.held = c.state === 'chosen' && ghost !== null && this.#shadow.activeElement === ghost
      if (c.state === 'chosen' && !c.held) this.#startWindow(c)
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
    this.#resize?.disconnect()
    this.#resize = undefined
    this.#mutations?.disconnect()
    this.#mutations = undefined
    this.#observed.clear()
    if (this.#frame !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.#frame)
    this.#frame = undefined
    for (const c of this.#conflicts.values()) this.#clearWindow(c)
    // A Ghost that leaves the page cannot be pressed: its choice stands. A move is not a departure.
    queueMicrotask(() => {
      if (this.isConnected) return
      for (const c of [...this.#conflicts.values()]) if (c.state === 'chosen') this.#commit(c)
    })
  }

  attributeChangedCallback(): void {
    for (const c of this.#conflicts.values()) if (c.state === 'chosen' && !c.held) this.#startWindow(c)
  }

  /** The keys of the fields still doubled. */
  get conflicts(): string[] {
    return [...this.#conflicts.values()].filter((c) => c.state === 'doubled').map((c) => c.key)
  }

  stateOf(field: string): ConveyPalimpsestState {
    return this.#conflicts.get(field)?.state ?? 'clear'
  }

  /**
   * Doubles every field whose values differ between the two versions; returns their keys. Keys
   * with no `data-field` element are left out. Any pending Ghost commits first, and fields doubled
   * by an earlier comparison are cleared.
   */
  compare(ours: ConveyPalimpsestVersion, theirs: ConveyPalimpsestVersion): string[] {
    for (const v of [ours, theirs]) {
      if (v === null || typeof v !== 'object' || v.values === null || typeof v.values !== 'object') {
        throw new ConveyViolationError('<convey-palimpsest>.compare takes two versions: { label, values }.')
      }
    }
    for (const c of [...this.#conflicts.values()]) {
      // A doubled field still holds its own text (perhaps newer than when it opened): leave it.
      if (c.state === 'chosen') this.#commit(c)
      else this.#clear(c, null)
    }
    this.#labels = { ours: this.#labelOf(ours, 'Yours'), theirs: this.#labelOf(theirs, 'Theirs') }
    const opened: string[] = []
    for (const key of palimpsestDiff(ours.values, theirs.values)) {
      const field = this.#fieldOf(key)
      if (field === null) continue
      this.#open(key, field, { ours: valueOf(ours.values, key), theirs: valueOf(theirs.values, key) })
      opened.push(key)
    }
    this.#draw()
    this.#announce(
      opened.length === 0
        ? 'No fields differ'
        : `${opened.length} ${opened.length === 1 ? 'field differs' : 'fields differ'}: ${opened.map((k) => this.#name(k)).join(', ')}`,
    )
    return opened
  }

  /** Keeps `side`'s value for `field`: it registers, and the other becomes the Ghost. */
  choose(field: string, side: ConveyPalimpsestSide): void {
    const c = this.#conflicts.get(field)
    if (c === undefined || c.state !== 'doubled' || !this.#bound(c)) return
    if (side !== 'ours' && side !== 'theirs') throw new ConveyViolationError(`A palimpsest has two sides: ours and theirs, not "${side}".`)
    const other: ConveyPalimpsestSide = side === 'ours' ? 'theirs' : 'ours'
    const hadFocus = this.#shadow.activeElement === c.impressions[side]
    c.state = 'chosen'
    c.chosen = side
    c.separated = false
    c.layer.removeAttribute('data-separated')
    const winner = c.impressions[side]
    const loser = c.impressions[other]
    winner.removeAttribute('data-dragging')
    loser.setAttribute('data-ghost', '')
    loser.setAttribute('aria-label', `${this.#labels[other]}: ${c.values[other]}, not kept. Press to show both again`)
    const finish = () => {
      // A later compare() may have cleared this conflict (and opened a new one on the same field).
      if (this.#conflicts.get(c.key) !== c || c.state !== 'chosen' || c.chosen !== side || !this.#owns(c)) return
      c.field.textContent = c.values[side]
      c.field.style.visibility = c.savedVisibility
      winner.hidden = true
    }
    const metrics = this.#metrics(c.field)
    const rest = palimpsestOffsets(metrics.fontSize, metrics.lineHeight, false)
    this.#move(loser, rest[other], 'dismiss')
    const anim = this.#move(winner, { x: 0, y: 0 }, 'confirm')
    if (anim === undefined) finish()
    else anim.finished.then(finish, finish)
    if (hadFocus) loser.focus()
    this.#announce(`${this.#name(field)}: ${this.#labels[side]} kept`)
    // The Ghost may already have had focus (as the other impression): no focusin will say so.
    c.held = this.#shadow.activeElement === loser
    if (!c.held) this.#startWindow(c)
    this.dispatchEvent(
      new CustomEvent<ConveyPalimpsestDetail>('convey-palimpsest-choose', { detail: { field, side, value: c.values[side] } }),
    )
  }

  /** Opens a chosen field's conflict again (its Ghost was pressed). */
  restore(field: string): void {
    const c = this.#conflicts.get(field)
    if (c === undefined || c.state !== 'chosen' || c.chosen === null || !this.#bound(c)) return
    this.#clearWindow(c)
    const other: ConveyPalimpsestSide = c.chosen === 'ours' ? 'theirs' : 'ours'
    const ghostHadFocus = this.#shadow.activeElement === c.impressions[other]
    c.state = 'doubled'
    c.chosen = null
    c.held = false
    c.field.textContent = c.original
    c.field.style.visibility = 'hidden'
    for (const side of SIDES) {
      const el = c.impressions[side]
      el.hidden = false
      el.removeAttribute('data-ghost')
      el.setAttribute('aria-label', `${this.#labels[side]}: ${c.values[side]}. Press to keep`)
    }
    const metrics = this.#metrics(c.field)
    const rest = palimpsestOffsets(metrics.fontSize, metrics.lineHeight, false)
    for (const side of SIDES) this.#move(c.impressions[side], rest[side], 'reveal')
    if (ghostHadFocus) c.impressions[other].focus()
    // Focus or the pointer is still on the layer (no new focusin to say so): pull the sheets apart.
    this.#syncSeparation(c)
    this.#announce(`${this.#name(field)}: both versions shown`)
  }

  // ── Conflicts ─────────────────────────────────────────────────────────────

  #open(key: string, field: HTMLElement, values: Record<ConveyPalimpsestSide, string>): void {
    const layer = this.ownerDocument.createElement('div')
    layer.className = 'layer'
    layer.setAttribute('role', 'group')
    layer.setAttribute('part', 'layer')
    layer.dataset.field = key
    layer.setAttribute('aria-label', `${this.#name(key)}: two versions`)
    const impressions = {} as Record<ConveyPalimpsestSide, HTMLButtonElement>
    for (const side of SIDES) {
      const b = this.ownerDocument.createElement('button')
      b.type = 'button'
      b.className = 'impression'
      b.dataset.side = side
      b.setAttribute('part', `impression ${side}`)
      const text = this.ownerDocument.createElement('span')
      text.className = 'text'
      text.textContent = values[side]
      const who = this.ownerDocument.createElement('span')
      who.className = 'who'
      who.setAttribute('aria-hidden', 'true')
      who.textContent = this.#labels[side]
      b.append(text, who)
      b.setAttribute('aria-label', `${this.#labels[side]}: ${values[side]}. Press to keep`)
      impressions[side] = b
    }
    // Ours is printed over theirs.
    layer.append(impressions.theirs, impressions.ours)
    this.#layers.append(layer)
    const c: Conflict = {
      key,
      field,
      values,
      original: field.textContent ?? '',
      savedVisibility: field.style.visibility,
      state: 'doubled',
      chosen: null,
      layer,
      impressions,
      separated: false,
      hovered: false,
      focused: false,
      timer: undefined,
      held: false,
    }
    this.#conflicts.set(key, c)
    field.style.visibility = 'hidden'
    layer.addEventListener('pointerenter', () => {
      c.hovered = true
      this.#syncSeparation(c)
    })
    layer.addEventListener('pointerleave', () => {
      c.hovered = false
      this.#syncSeparation(c)
    })
    layer.addEventListener('focusin', (e) => {
      c.focused = true
      if (c.state === 'chosen' && e.target === this.#ghostOf(c)) {
        c.held = true
        this.#clearWindow(c)
      }
      this.#syncSeparation(c)
    })
    layer.addEventListener('focusout', (e) => {
      if (layer.contains(e.relatedTarget as Node | null)) return
      c.focused = false
      if (c.state === 'chosen' && c.held) {
        c.held = false
        this.#startWindow(c)
      }
      this.#syncSeparation(c)
    })
    for (const side of SIDES) {
      const b = impressions[side]
      b.addEventListener('click', (e) => this.#onClick(c, side, e))
      b.addEventListener('pointerdown', (e) => this.#onPointerDown(c, side, e))
      b.addEventListener('pointermove', (e) => this.#onPointerMove(e))
      b.addEventListener('pointerup', (e) => this.#onPointerUp(e))
      b.addEventListener('pointercancel', (e) => {
        if (this.#drag?.pointerId === e.pointerId) this.#endDrag(false, true)
      })
    }
  }

  /** Puts a field back to one impression, showing `text` (or its own), and forgets its conflict. */
  #clear(c: Conflict, text: string | null): void {
    this.#clearWindow(c)
    this.#conflicts.delete(c.key)
    // A drag on this conflict's impressions ends with it.
    if (this.#drag?.conflict === c) this.#drag = undefined
    // A field that now carries another key, or left this element, is no longer this conflict's to
    // write. One still inside it (the host itself was removed) is: its choice is finished.
    if (this.#owns(c)) {
      if (text !== null) c.field.textContent = text
      c.field.style.visibility = c.savedVisibility
    }
    c.layer.remove()
  }

  #commit(c: Conflict): void {
    if (this.#conflicts.get(c.key) !== c || c.state !== 'chosen' || c.chosen === null) return
    const side = c.chosen
    const ghostHadFocus = this.#shadow.activeElement === this.#ghostOf(c)
    this.#clear(c, c.values[side])
    if (ghostHadFocus) this.#focusField(c.field)
    this.dispatchEvent(
      new CustomEvent<ConveyPalimpsestDetail>('convey-commit', { detail: { field: c.key, side, value: c.values[side] } }),
    )
  }

  /** Focus back on the field, made programmatically focusable if it is not, never dropped to <body>. */
  #focusField(field: HTMLElement): void {
    if (!field.isConnected) return
    if (field.tabIndex < 0 && !field.hasAttribute('tabindex')) field.setAttribute('tabindex', '-1')
    field.focus()
  }

  #ghostOf(c: Conflict): HTMLButtonElement | null {
    return c.chosen === null ? null : c.impressions[c.chosen === 'ours' ? 'theirs' : 'ours']
  }

  #windowMs(): number {
    const raw = this.getAttribute('window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TIMER_MS) : defaultReversalWindows.item
  }

  #startWindow(c: Conflict): void {
    this.#clearWindow(c)
    if (!this.isConnected) return
    c.timer = setTimeout(() => this.#commit(c), this.#windowMs())
  }

  #clearWindow(c: Conflict): void {
    if (c.timer !== undefined) clearTimeout(c.timer)
    c.timer = undefined
  }

  // ── Separation and geometry ───────────────────────────────────────────────

  #syncSeparation(c: Conflict): void {
    const want = c.state === 'doubled' && (c.hovered || c.focused || this.#drag?.conflict === c)
    if (want === c.separated) return
    c.separated = want
    if (want) c.layer.setAttribute('data-separated', '')
    else c.layer.removeAttribute('data-separated')
    const m = this.#metrics(c.field)
    const offsets = palimpsestOffsets(m.fontSize, m.lineHeight, want)
    for (const side of SIDES) this.#move(c.impressions[side], offsets[side], want ? 'reveal' : 'dismiss')
  }

  #move(el: HTMLElement, to: ConveyPalimpsestOffset, meaning: string): Animation | undefined {
    const transform = `translate(${to.x}px, ${to.y}px)`
    if (el.style.transform === transform) return undefined
    const { durationMs, easing } = this.#timing(meaning)
    return animateChange(el, ['transform'], () => (el.style.transform = transform), { duration: durationMs, easing })
  }

  #metrics(field: HTMLElement): { fontSize: number; lineHeight: number } {
    if (typeof getComputedStyle !== 'function') return { fontSize: 16, lineHeight: 24 }
    const style = getComputedStyle(field)
    const fontSize = Number.parseFloat(style.fontSize) || 16
    const lh = Number.parseFloat(style.lineHeight)
    return { fontSize, lineHeight: Number.isFinite(lh) && lh > 0 ? lh : fontSize * 1.2 }
  }

  #fieldOf(key: string): HTMLElement | null {
    for (const el of this.querySelectorAll<HTMLElement>('[data-field]')) if (el.dataset.field === key) return el
    return null
  }

  #scheduleDraw(): void {
    if (this.#frame !== undefined || this.#conflicts.size === 0) return
    if (typeof requestAnimationFrame !== 'function') {
      this.#draw()
      return
    }
    this.#frame = requestAnimationFrame(() => {
      this.#frame = undefined
      this.#draw()
    })
  }

  /** Lays each field's impressions over it, in its own type. */
  #draw(): void {
    const local = overlayLocal(this)
    const fields = new Set<HTMLElement>()
    for (const c of this.#conflicts.values()) {
      this.#rebind(c)
      c.layer.hidden = !this.#bound(c) || notRendered(c.field)
      if (c.layer.hidden) continue
      fields.add(c.field)
      const b = local(c.field.getBoundingClientRect())
      const layer = c.layer
      layer.style.left = `${r(b.left)}px`
      layer.style.top = `${r(b.top)}px`
      layer.style.width = `${r(b.width)}px`
      const m = this.#metrics(c.field)
      // The layer reaches half a line past the field so separated impressions stay under the pointer.
      const reach = r(m.lineHeight / 2)
      layer.style.marginTop = `${-reach}px`
      layer.style.paddingTop = `${reach}px`
      layer.style.height = `${r(b.height + reach * 2)}px`
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(c.field) : null
      for (const side of SIDES) {
        const el = c.impressions[side]
        el.style.top = `${reach}px`
        el.style.height = `${r(b.height)}px`
        if (style !== null) for (const p of COPIED) el.style[p] = style[p]
        if (el.style.transform === '' && c.state === 'doubled') {
          const o = palimpsestOffsets(m.fontSize, m.lineHeight, c.separated)[side]
          el.style.transform = `translate(${o.x}px, ${o.y}px)`
        }
      }
    }
    this.#watch(fields)
  }

  /**
   * The caller may re-render a field as a new element with the same key: the conflict moves onto
   * it (its text hidden while doubled, the chosen value written once chosen).
   */
  #rebind(c: Conflict): void {
    if (this.#bound(c)) {
      // Its key came back (the same element reused): hide its text again while doubled.
      if (c.state === 'doubled') c.field.style.visibility = 'hidden'
      return
    }
    // The old element now carries another key (or left): give it back its own visibility.
    if (c.state === 'doubled' && c.field.style.visibility === 'hidden') c.field.style.visibility = c.savedVisibility
    const next = this.#fieldOf(c.key)
    if (next === null || next === c.field) return
    c.field = next
    c.savedVisibility = next.style.visibility
    if (c.state === 'doubled') next.style.visibility = 'hidden'
    else if (c.chosen !== null && c.impressions[c.chosen].hidden) next.textContent = c.values[c.chosen]
  }

  /** Whether the conflict's field is on the page, in this element, still carrying its key. */
  #bound(c: Conflict): boolean {
    return c.field.isConnected && this.#owns(c)
  }

  /** Whether the conflict's field is still in this element and carries its key, connected or not. */
  #owns(c: Conflict): boolean {
    return this.contains(c.field) && c.field.dataset.field === c.key
  }

  /** Keeps the resize observer on exactly the fields that are doubled or chosen. */
  #watch(fields: Set<HTMLElement>): void {
    const resize = this.#resize
    if (resize === undefined) return
    for (const f of this.#observed) if (!fields.has(f)) resize.unobserve(f)
    for (const f of fields) if (!this.#observed.has(f)) resize.observe(f)
    this.#observed = fields
  }

  // ── Press and drag ────────────────────────────────────────────────────────

  #onClick(c: Conflict, side: ConveyPalimpsestSide, e: MouseEvent): void {
    e.preventDefault()
    if (this.#suppressClick) {
      this.#suppressClick = false
      return
    }
    if (c.state === 'doubled') this.choose(c.key, side)
    else if (c.state === 'chosen' && c.chosen !== side) this.restore(c.key)
  }

  #onPointerDown(c: Conflict, side: ConveyPalimpsestSide, e: PointerEvent): void {
    if ((e.button !== undefined && e.button !== 0) || c.state !== 'doubled') return
    // One drag at a time: a second finger does not take over the first one's impression.
    if (this.#drag !== undefined || e.isPrimary === false) return
    this.#suppressClick = false
    this.#drag = { conflict: c, side, x: e.clientX, y: e.clientY, moved: false, progress: 0, pointerId: e.pointerId }
    // Captured from the press, so a quick drag off the impression's edge still reaches it.
    try {
      c.impressions[side].setPointerCapture?.(e.pointerId)
    } catch {
      // No pointer capture (jsdom, or the pointer is gone): the drag still follows button events.
    }
    // A press pulls the sheets apart, so the drag is measured from where each can be read.
    this.#syncSeparation(c)
  }

  #onPointerMove(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    const el = drag.conflict.impressions[drag.side]
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_SLOP_PX) return
      drag.moved = true
      el.setAttribute('data-dragging', '')
    }
    const m = this.#metrics(drag.conflict.field)
    const base = palimpsestOffsets(m.fontSize, m.lineHeight, true)[drag.side]
    const length = Math.hypot(base.x, base.y)
    // Only the part of the motion back toward register counts as progress.
    drag.progress = length === 0 ? 1 : (dx * -base.x + dy * -base.y) / (length * length)
    el.getAnimations?.().forEach((a) => a.cancel())
    el.style.transform = `translate(${r(base.x + dx)}px, ${r(base.y + dy)}px)`
  }

  #onPointerUp(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId) return
    this.#endDrag(drag.moved && drag.progress >= REGISTER_FRACTION)
  }

  #endDrag(registered: boolean, cancelled = false): void {
    const drag = this.#drag
    this.#drag = undefined
    if (drag === undefined) return
    const c = drag.conflict
    // The conflict this drag began on is gone (compared again): the gesture chooses nothing.
    if (this.#conflicts.get(c.key) !== c) return
    if (!drag.moved) {
      this.#syncSeparation(c)
      return
    }
    // A cancelled pointer produces no click, so there is none to swallow.
    if (!cancelled) this.#suppressClick = true
    c.impressions[drag.side].removeAttribute('data-dragging')
    if (registered) {
      this.choose(c.key, drag.side)
      return
    }
    // Let go short of register: it swings back to where it can be read.
    const m = this.#metrics(c.field)
    this.#move(c.impressions[drag.side], palimpsestOffsets(m.fontSize, m.lineHeight, c.separated)[drag.side], 'morph')
    this.#syncSeparation(c)
  }

  // ── Words ─────────────────────────────────────────────────────────────────

  #labelOf(v: ConveyPalimpsestVersion, fallback: string): string {
    const label = typeof v.label === 'string' ? v.label.trim() : ''
    return label === '' ? fallback : label
  }

  #name(key: string): string {
    const label = this.#fieldOf(key)?.dataset.label?.trim()
    return label === undefined || label === '' ? key : label
  }

  #timing(meaning: string): { durationMs: number; easing: string } {
    return toCss(grammarOf(this).get(meaning))
  }

  #announce(text: string): void {
    this.#status.textContent = text
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-palimpsest')) {
  customElements.define('convey-palimpsest', ConveyPalimpsestElement)
}
