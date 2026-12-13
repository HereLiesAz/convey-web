import { ConveyElementBase } from '../base.js'
import { upgradeProperties } from '../upgrade.js'
import { grammarOf } from '../context.js'
import { playRefuseShake } from '../escort.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from '../employment.js'
import { ConveyColorVar } from '../tokens/color.js'
import { safeAnimate, springPosition, estimatedDurationMs, toCss, type AnimationSpec } from '../tokens/motion.js'

// ── Public vocabulary ───────────────────────────────────────────────────────

/** The axes a scrub field can be dragged along. */
export type ConveyScrubAxis = 'horizontal' | 'vertical' | 'both'

/**
 * Which way a scrub field may be dragged. `up`/`down` restrict the vertical axis and
 * `left`/`right` the horizontal one; with `both` axes the other axis stays bidirectional.
 */
export type ConveyScrubDirection = 'bidirectional' | 'up' | 'down' | 'left' | 'right'

/** What holds the number. */
export type ConveyScrubShape = 'circle' | 'square' | 'rounded'

/** How a field is sized: by its diameter, or by its font size and padding (CSS px). */
export type ConveyScrubSize =
  | { readonly diameter: number }
  | { readonly fontSize: number; readonly padding: number }

/** Every measurement of a field, in CSS px, all derived from one `ConveyScrubSize`. */
export interface ConveyScrubMetrics {
  readonly diameter: number
  readonly fontSize: number
  readonly padding: number
  readonly dot: number
  readonly line: number
}

/** A point or a drag in CSS px, screen coordinates (+y is down). */
export interface ConveyScrubPoint {
  readonly x: number
  readonly y: number
}

/** `convey-change` and `convey-change-end` detail. */
export interface ConveyScrubChangeDetail {
  readonly value: number
}

/** The jobs a scrub field does (`employment.jobs`). This port derives none, so all are declared. */
export const ConveyScrubFieldJobs: readonly ConveyJob[] = Object.freeze(['report', 'confirm', 'invite', 'locate'])

/** Font size as a share of the diameter, in diameter mode. */
export const SCRUB_FONT_RATIO = 0.4
/** The text line's height as a multiple of its font size; padding fills the rest of the diameter. */
export const SCRUB_LINE_HEIGHT = 1.25
/** The dot's diameter as a share of the field's. */
export const SCRUB_DOT_RATIO = 0.3
/** The line's width as a share of the field's diameter, never thinner than 1px. */
export const SCRUB_LINE_RATIO = 0.05
/** How long the dot stays where the finger left it before it springs home, in milliseconds. */
export const SCRUB_LINGER_MS = 120
/** How far a press may travel before it is a drag rather than a tap, in CSS px. */
export const SCRUB_SLOP_PX = 8

// ── Pure rules (the same rules as convey's ConveyScrubField.kt) ────────────

/**
 * Every measurement of a field sized by `size`. By diameter, the font is `SCRUB_FONT_RATIO` of it
 * and the padding is what is left around one line; by font size and padding, the diameter is one
 * line plus the padding on both sides. Either way the dot is `SCRUB_DOT_RATIO` and the line
 * `SCRUB_LINE_RATIO` of the diameter. Throws `RangeError` for a size that cannot be drawn.
 */
export function scrubMetrics(size: ConveyScrubSize): ConveyScrubMetrics {
  if ('diameter' in size) {
    const d = size.diameter
    if (!(d > 0) || !Number.isFinite(d)) throw new RangeError(`scrub field: diameter must be positive, was ${d}`)
    const fontSize = d * SCRUB_FONT_RATIO
    return {
      diameter: d,
      fontSize,
      padding: (d - fontSize * SCRUB_LINE_HEIGHT) / 2,
      dot: d * SCRUB_DOT_RATIO,
      line: Math.max(1, d * SCRUB_LINE_RATIO),
    }
  }
  const { fontSize, padding } = size
  if (!(fontSize > 0) || !Number.isFinite(fontSize)) {
    throw new RangeError(`scrub field: font size must be positive, was ${fontSize}`)
  }
  if (!(padding >= 0) || !Number.isFinite(padding)) {
    throw new RangeError(`scrub field: padding must not be negative, was ${padding}`)
  }
  const d = fontSize * SCRUB_LINE_HEIGHT + padding * 2
  return { diameter: d, fontSize, padding, dot: d * SCRUB_DOT_RATIO, line: Math.max(1, d * SCRUB_LINE_RATIO) }
}

/** Whether `direction` restricts an axis that `axis` moves on. */
export function scrubCompatible(axis: ConveyScrubAxis, direction: ConveyScrubDirection): boolean {
  if (direction === 'up' || direction === 'down') return axis !== 'horizontal'
  if (direction === 'left' || direction === 'right') return axis !== 'vertical'
  return true
}

/** `p` with the components `axis` does not move on removed. */
export function scrubProject(p: ConveyScrubPoint, axis: ConveyScrubAxis): ConveyScrubPoint {
  return { x: axis === 'vertical' ? 0 : p.x, y: axis === 'horizontal' ? 0 : p.y }
}

/** A drag as the field may take it: projected onto `axis`, then the forbidden half of the restricted axis clamped to zero. */
export function scrubConstrain(
  drag: ConveyScrubPoint,
  axis: ConveyScrubAxis,
  direction: ConveyScrubDirection,
): ConveyScrubPoint {
  const p = scrubProject(drag, axis)
  switch (direction) {
    case 'left':
      return { x: Math.min(p.x, 0), y: p.y }
    case 'right':
      return { x: Math.max(p.x, 0), y: p.y }
    case 'up':
      return { x: p.x, y: Math.min(p.y, 0) }
    case 'down':
      return { x: p.x, y: Math.max(p.y, 0) }
    default:
      return p
  }
}

/** How far a constrained drag moves the value: right and up count up, left and down count down. */
export function scrubTravel(p: ConveyScrubPoint): number {
  return p.x - p.y
}

/** `raw` clamped into `[min, max]` and, with a positive `step`, snapped to a multiple of it from `min`. NaN reads as `min`. */
export function scrubResolve(raw: number, min: number, max: number, step: number): number {
  if (Number.isNaN(raw)) return min
  const clamped = Math.min(max, Math.max(min, raw))
  if (!(step > 0)) return clamped
  const n = Math.round((clamped - min) / step)
  const snapped = min + n * step
  // Strip float noise from the multiplication (0.1 * 3), at the grid's own precision: a `min`
  // with more decimals than `step` (1.5 with a step of 1) puts the grid on those decimals.
  const decimals = scrubGridDecimals(min, step)
  return Math.min(max, Math.max(min, Number(snapped.toFixed(Math.max(decimals, 0)))))
}

/** The value a constrained drag of `drag` px from `start` asks for, at `valuePerPx`. */
export function scrubValueFor(
  start: number,
  drag: ConveyScrubPoint,
  valuePerPx: number,
  min: number,
  max: number,
  step: number,
): number {
  return scrubResolve(start + scrubTravel(drag) * valuePerPx, min, max, step)
}

/** Whether `direction` lets the value move from `from` to `to`. */
export function scrubAllows(direction: ConveyScrubDirection, from: number, to: number): boolean {
  if (direction === 'up' || direction === 'right') return to >= from
  if (direction === 'down' || direction === 'left') return to <= from
  return true
}

/** The keys that move a focused field. */
export type ConveyScrubKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'PageUp' | 'PageDown'

/** How many steps `key` moves a field: one per arrow along an allowed axis, ten for Page Up/Down; zero when forbidden. */
export function scrubKeySteps(key: ConveyScrubKey, axis: ConveyScrubAxis, direction: ConveyScrubDirection): number {
  if (key === 'PageUp') return scrubAllows(direction, 0, 1) ? 10 : 0
  if (key === 'PageDown') return scrubAllows(direction, 0, -1) ? -10 : 0
  const arrow =
    key === 'ArrowLeft' ? { x: -1, y: 0 } : key === 'ArrowRight' ? { x: 1, y: 0 } : key === 'ArrowUp' ? { x: 0, y: -1 } : { x: 0, y: 1 }
  return scrubTravel(scrubConstrain(arrow, axis, direction)) + 0 // + 0 turns -0 into 0
}

/** How many decimals a value with `step` needs: the step's own (at most 6), or 2 when continuous. */
export function scrubDecimals(step: number): number {
  if (!(step > 0)) return 2
  for (let d = 0; d <= 6; d++) {
    const scaled = step * 10 ** d
    if (Math.abs(scaled - Math.round(scaled)) < 1e-3) return d
  }
  return 6
}

/**
 * How many decimals the `min + n * step` grid needs: the more precise of `step`'s
 * (`scrubDecimals`) and `min`'s own (at most 6).
 */
export function scrubGridDecimals(min: number, step: number): number {
  const origin = Math.abs(min)
  if (!Number.isFinite(origin) || origin === 0) return scrubDecimals(step)
  return Math.max(scrubDecimals(step), scrubDecimals(origin))
}

/** `value` with `decimals` places, trailing zeros (and a bare point) removed, and no "-0". */
export function scrubFormat(value: number, decimals: number): string {
  const factor = 10 ** Math.min(9, Math.max(0, decimals))
  const units = Math.round(value * factor)
  const whole = Math.trunc(Math.abs(units) / factor)
  const fraction = String(Math.abs(units) % factor)
    .padStart(decimals, '0')
    .replace(/0+$/, '')
  const sign = units < 0 ? '-' : ''
  return fraction === '' || decimals === 0 ? `${sign}${whole}` : `${sign}${whole}.${fraction}`
}

/** Reads typed text as a number: trims it, takes a comma as the decimal point; null for anything else. */
export function scrubParse(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '' || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** What committing typed text does: take a value, or refuse in place. */
export type ConveyScrubCommit = { readonly kind: 'accept'; readonly value: number } | { readonly kind: 'refuse' }

/** Decides what typed `text` does to a field at `current`. */
export function scrubCommit(
  text: string,
  current: number,
  min: number,
  max: number,
  step: number,
  direction: ConveyScrubDirection,
  parse: (text: string) => number | null = scrubParse,
): ConveyScrubCommit {
  const parsed = parse(text)
  if (parsed === null || !Number.isFinite(parsed)) return { kind: 'refuse' }
  const value = scrubResolve(parsed, min, max, step)
  if (!scrubAllows(direction, current, value)) return { kind: 'refuse' }
  return { kind: 'accept', value }
}

/** The dot and line colour: the outline when there is one, else the fill, drawn or not. */
export function scrubTetherColor(fill: string, outline: string, showOutline: boolean): string {
  return showOutline ? outline : fill
}

/**
 * The fraction of the spring-home animation's duration at which a dot `distance` px out comes
 * within `radius` px of the centre, which is when the field gulps it. A spring is sampled with
 * the same oscillator `toCss` encodes; a tween is read as linear; a snap arrives at once.
 */
export function scrubArrivalFraction(spec: AnimationSpec, distance: number, radius: number): number {
  if (distance <= radius) return 0
  if (spec.kind === 'snap') return 0
  const need = 1 - radius / distance
  if (spec.kind === 'tween') return need
  const total = estimatedDurationMs(spec)
  if (!(total > 0)) return 0
  for (let t = 0; t <= total; t += 4) {
    if (springPosition(spec, t / 1000) >= need) return t / total
  }
  return 1
}

// ── The element ─────────────────────────────────────────────────────────────

function readNumber(el: Element, name: string, fallback: number): number {
  const raw = el.getAttribute(name)
  if (raw === null || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

function readEnum<T extends string>(el: Element, name: string, allowed: readonly T[], fallback: T): T {
  const raw = el.getAttribute(name)
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

const AXES = ['horizontal', 'vertical', 'both'] as const
const DIRECTIONS = ['bidirectional', 'up', 'down', 'left', 'right'] as const
const SHAPES = ['circle', 'square', 'rounded'] as const
const KEYS = new Set<string>(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'])

/**
 * `<convey-scrub-field>`: a number you drag — the web port of convey's `ConveyScrubField`, at
 * parity with it. The field holds an editable number in a circle, square or rounded square;
 * dragging scrubs the value, and the finger pulls a dot out of the field on a line, so how far
 * you have dragged stays visible as a thing tied to the number it changes
 * (`continuity.antecedent`: the dot comes out of the field and goes back into it). On release
 * the dot lingers (`SCRUB_LINGER_MS`), springs home on the grammar's `delight` meaning,
 * overshooting through the field, and the field gulps it (`confirm` out, `delight` back). Under
 * `rest` motion nothing travels: the dot goes home after the linger.
 *
 * ```html
 * <convey-scrub-field label="Tempo" value="120" min="20" max="300" axis="vertical" diameter="64" auto>
 * </convey-scrub-field>
 * ```
 *
 * Attributes:
 * - `value`, `min` (0), `max` (100), `step` (1; 0 is continuous), `value-per-px` (0.5).
 * - `axis`: `horizontal` (default), `vertical`, `both`. `direction`: `bidirectional` (default),
 *   `up`, `down`, `left`, `right`. A direction for an axis the field cannot move on throws
 *   `RangeError` (reported, since it throws from a reaction). Right and up count up; with `both`
 *   axes the two add, so a single direction only ever moves the value one way.
 * - Size: `diameter` (CSS px, default 56) derives the font, padding, dot and line; or
 *   `font-size` + `padding` (CSS px) derive the diameter, and from it the dot and line
 *   (`scrubMetrics`). A number wider than the field widens it into a pill.
 * - `shape`: `circle` (default), `square`, `rounded`.
 * - Colours: `text-color`, `fill-color`, `outline-color` (any CSS colour); `no-fill` hides the
 *   fill, `outline` draws the outline at the line's width. The dot and line take the outline
 *   colour when there is an outline and the fill colour when there is not, drawn or not.
 * - `label`: the accessible name (else `aria-label`).
 * - `auto`: the field sets its own `value`. Without it, as with every control here, it only
 *   reports, and the page sets `value`.
 *
 * Events: `convey-change` (`{ value }`) for each new value, `convey-change-end` (`{ value }`)
 * when a drag ends or typed text is accepted.
 *
 * Typing: a tap (a press that moves less than `SCRUB_SLOP_PX`), Enter or a click opens the
 * number for typing; Enter or moving focus away commits, Escape cancels. Text that is not a
 * number, or that the direction forbids, is refused in place (one shake on `refuse`) and the
 * number is restored. `format` and `parse` are settable JS properties.
 *
 * Semantics: the host is a `role="spinbutton"` with `aria-valuenow`/`min`/`max`/`valuetext`.
 * Arrow keys along the allowed axes move one `step` (a hundredth of the range when
 * continuous), Page Up/Down ten. `touch-action` lets the page scroll along the axis the field
 * does not use.
 *
 * Jobs: report, confirm, invite, locate (`ConveyScrubFieldJobs`).
 */
export class ConveyScrubFieldElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return [
      'value', 'min', 'max', 'step', 'axis', 'direction', 'diameter', 'font-size', 'padding', 'shape',
      'text-color', 'fill-color', 'outline-color', 'no-fill', 'outline', 'label', 'aria-label',
    ]
  }

  #field!: HTMLElement
  #text!: HTMLElement
  #input!: HTMLInputElement
  #line!: HTMLElement
  #dot!: HTMLElement
  #format: ((value: number) => string) | null = null
  #parse: (text: string) => number | null = scrubParse
  #employment: ConveyEmploymentRegistry | undefined
  #drag: { id: number; down: ConveyScrubPoint; start: number; dragging: boolean } | null = null
  #dotAt: ConveyScrubPoint = { x: 0, y: 0 }
  #linger: ReturnType<typeof setTimeout> | undefined
  #gulpTimer: ReturnType<typeof setTimeout> | undefined
  #flight: Animation[] = []
  #editing = false

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-flex; position: relative; vertical-align: middle; outline: none; }
        :host([hidden]) { display: none; }
        :host([data-active]) { z-index: 1; }
        .tether { position: absolute; left: 50%; top: 50%; width: 0; height: 0; pointer-events: none; }
        .line { position: absolute; left: 0; top: 0; width: 1px; transform-origin: 0 50%; visibility: hidden; }
        .dot { position: absolute; left: 0; top: 0; border-radius: 50%; visibility: hidden; }
        :host([data-active]) .line, :host([data-active]) .dot { visibility: visible; }
        .field {
          position: relative; box-sizing: border-box; display: flex; align-items: center;
          justify-content: center; font-weight: 800; white-space: nowrap; user-select: none;
          -webkit-user-select: none; cursor: grab; font-variant-numeric: tabular-nums;
        }
        :host([data-dragging]) .field { cursor: grabbing; }
        :host(:focus-visible) .field { outline: 3px solid var(--convey-scrub-ring, currentColor); outline-offset: 2px; }
        input {
          all: unset; box-sizing: border-box; text-align: center; width: 100%; min-width: 1ch;
          font: inherit; color: inherit; caret-color: currentColor; display: none;
        }
        :host([data-editing]) input { display: block; }
        :host([data-editing]) .text { display: none; }
      </style>
      <span class="tether" aria-hidden="true"><span class="line" part="line"></span><span class="dot" part="dot"></span></span>
      <span class="field" part="field"><span class="text" part="text" aria-hidden="true"></span><input part="input" inputmode="decimal" enterkeyhint="done" autocomplete="off" spellcheck="false"></span>
    `
    this.#field = shadow.querySelector('.field')!
    this.#text = shadow.querySelector('.text')!
    this.#input = shadow.querySelector('input')!
    this.#line = shadow.querySelector('.line')!
    this.#dot = shadow.querySelector('.dot')!

    this.#field.addEventListener('pointerdown', (e) => this.#onDown(e))
    this.#field.addEventListener('pointermove', (e) => this.#onMove(e))
    this.#field.addEventListener('pointerup', (e) => this.#onUp(e))
    this.#field.addEventListener('pointercancel', (e) => this.#onUp(e, true))
    this.addEventListener('keydown', (e) => this.#onKey(e))
    this.#input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        this.#finishEditing(true)
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.#finishEditing(false)
      } else {
        e.stopPropagation()
      }
    })
    // A blur commits but leaves focus where it went (Tab, a click elsewhere, a script's focus()).
    this.#input.addEventListener('blur', () => this.#finishEditing(true, false))
    // A click with no pointer sequence behind it (`el.click()`, assistive technology: `detail`
    // is 0) opens the editor as a tap does. A pointer's own click (`detail` >= 1) is ignored:
    // its pointerup has already opened the editor, or ended a drag.
    this.addEventListener('click', (e) => {
      if (e.detail === 0 && !this.#editing && this.#drag === null) this.#startEditing()
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['value', 'format', 'parse'])
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0
    this.setAttribute('role', 'spinbutton')
    this.#employment = nearestEmploymentRegistry(this)
    this.#employment?.register(this, new Set(ConveyScrubFieldJobs))
    this.#render()
  }

  disconnectedCallback(): void {
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#cancelFlight()
    this.#home()
    // A drag cut off by the disconnect never gets its pointerup here; forget it, or a
    // reconnected field would refuse every new pointer.
    this.#drag = null
    this.removeAttribute('data-dragging')
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render()
  }

  /** The current value, clamped into `min`..`max`. Setting it writes the `value` attribute. */
  get value(): number {
    const { min, max } = this.#range()
    return Math.min(max, Math.max(min, readNumber(this, 'value', min)))
  }

  set value(v: number) {
    this.setAttribute('value', String(v))
  }

  /** Writes a value for display and the screen reader. Default: `scrubFormat` at the grid's decimals (`scrubGridDecimals`). */
  get format(): (value: number) => string {
    return this.#format ?? ((v: number) => scrubFormat(v, scrubGridDecimals(this.#range().min, this.#step())))
  }

  set format(fn: ((value: number) => string) | null) {
    this.#format = typeof fn === 'function' ? fn : null
    if (this.isConnected) this.#render()
  }

  /** Reads typed text; null means "not a number". Default: `scrubParse`. */
  get parse(): (text: string) => number | null {
    return this.#parse
  }

  set parse(fn: ((text: string) => number | null) | null) {
    this.#parse = typeof fn === 'function' ? fn : scrubParse
  }

  /** Whether the number is open for typing. */
  get editing(): boolean {
    return this.#editing
  }

  /** Opens the number for typing, as a tap does. */
  edit(): void {
    this.#startEditing()
  }

  // ── reading attributes ──

  #range(): { min: number; max: number } {
    const a = readNumber(this, 'min', 0)
    const b = readNumber(this, 'max', 100)
    return { min: Math.min(a, b), max: Math.max(a, b) }
  }

  #step(): number {
    return Math.max(0, readNumber(this, 'step', 1))
  }

  #axis(): ConveyScrubAxis {
    return readEnum(this, 'axis', AXES, 'horizontal')
  }

  #direction(): ConveyScrubDirection {
    return readEnum(this, 'direction', DIRECTIONS, 'bidirectional')
  }

  #metrics(): ConveyScrubMetrics {
    if (this.hasAttribute('font-size')) {
      return scrubMetrics({ fontSize: readNumber(this, 'font-size', 16), padding: readNumber(this, 'padding', 8) })
    }
    return scrubMetrics({ diameter: readNumber(this, 'diameter', 56) })
  }

  // ── drawing ──

  #render(): void {
    const axis = this.#axis()
    const direction = this.#direction()
    if (!scrubCompatible(axis, direction)) {
      throw new RangeError(`<convey-scrub-field>: direction "${direction}" cannot restrict a field that only moves ${axis}`)
    }
    const m = this.#metrics()
    const shape = readEnum(this, 'shape', SHAPES, 'circle')
    const fill = this.getAttribute('fill-color') ?? ConveyColorVar.OnSurface
    const outline = this.getAttribute('outline-color') ?? ConveyColorVar.OnSurface
    const text = this.getAttribute('text-color') ?? ConveyColorVar.Surface
    const showFill = !this.hasAttribute('no-fill')
    const showOutline = this.hasAttribute('outline')
    const tether = scrubTetherColor(fill, outline, showOutline)

    const f = this.#field.style
    f.height = `${m.diameter}px`
    f.minWidth = `${m.diameter}px`
    f.padding = `0 ${m.padding}px`
    f.fontSize = `${m.fontSize}px`
    f.lineHeight = `${m.fontSize * SCRUB_LINE_HEIGHT}px`
    f.color = text
    f.background = showFill ? fill : 'transparent'
    f.boxShadow = showOutline ? `inset 0 0 0 ${m.line}px ${outline}` : 'none'
    f.borderRadius = shape === 'circle' ? `${m.diameter / 2}px` : shape === 'rounded' ? `${m.diameter * 0.25}px` : '0'
    f.touchAction = axis === 'horizontal' ? 'pan-y' : axis === 'vertical' ? 'pan-x' : 'none'
    this.style.setProperty('--convey-scrub-ring', text)

    this.#line.style.height = `${m.line}px`
    this.#line.style.marginTop = `${-m.line / 2}px`
    this.#line.style.background = tether
    this.#dot.style.width = `${m.dot}px`
    this.#dot.style.height = `${m.dot}px`
    this.#dot.style.margin = `${-m.dot / 2}px 0 0 ${-m.dot / 2}px`
    this.#dot.style.background = tether

    const { min, max } = this.#range()
    const value = this.value
    const shown = this.format(value)
    this.#text.textContent = shown
    this.setAttribute('aria-valuenow', String(value))
    this.setAttribute('aria-valuemin', String(min))
    this.setAttribute('aria-valuemax', String(max))
    this.setAttribute('aria-valuetext', shown)
    const label = this.getAttribute('label')
    if (label !== null && this.getAttribute('aria-label') !== label) this.setAttribute('aria-label', label)
    const name = this.getAttribute('aria-label')
    if (name !== null) this.#input.setAttribute('aria-label', name)
  }

  #placeDot(p: ConveyScrubPoint): void {
    this.#dotAt = p
    const length = Math.hypot(p.x, p.y)
    const angle = Math.atan2(p.y, p.x)
    this.#dot.style.transform = `translate(${p.x}px, ${p.y}px)`
    this.#line.style.transform = `rotate(${angle}rad) scaleX(${length})`
  }

  #home(): void {
    this.#placeDot({ x: 0, y: 0 })
    this.removeAttribute('data-active')
  }

  #cancelFlight(): void {
    clearTimeout(this.#linger)
    clearTimeout(this.#gulpTimer)
    this.#linger = undefined
    this.#gulpTimer = undefined
    for (const a of this.#flight) a.cancel()
    this.#flight = []
  }

  // ── value ──

  #change(to: number, end = false): void {
    const changed = to !== this.value
    if (changed) {
      if (this.hasAttribute('auto')) this.value = to
      this.dispatchEvent(new CustomEvent<ConveyScrubChangeDetail>('convey-change', { detail: { value: to }, bubbles: true }))
    }
    if (end) this.#end(to)
  }

  #end(value: number): void {
    this.dispatchEvent(new CustomEvent<ConveyScrubChangeDetail>('convey-change-end', { detail: { value }, bubbles: true }))
  }

  // ── pointer ──

  #centre(): ConveyScrubPoint {
    const r = this.#field.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }

  #onDown(e: PointerEvent): void {
    if (this.#editing || this.#drag !== null || e.button > 0) return
    this.#drag = { id: e.pointerId, down: { x: e.clientX, y: e.clientY }, start: this.value, dragging: false }
    try {
      this.#field.setPointerCapture(e.pointerId)
    } catch {
      // jsdom and some engines have no pointer capture; moves still arrive while over the field.
    }
  }

  #onMove(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === null || e.pointerId !== drag.id) return
    const delta = { x: e.clientX - drag.down.x, y: e.clientY - drag.down.y }
    if (!drag.dragging) {
      if (Math.hypot(delta.x, delta.y) <= SCRUB_SLOP_PX) return
      drag.dragging = true
      drag.start = this.value
      this.#cancelFlight()
      this.setAttribute('data-active', '')
      this.setAttribute('data-dragging', '')
      this.focus({ preventScroll: true })
    }
    e.preventDefault()
    const axis = this.#axis()
    const constrained = scrubConstrain(delta, axis, this.#direction())
    const { min, max } = this.#range()
    this.#change(scrubValueFor(drag.start, constrained, readNumber(this, 'value-per-px', 0.5), min, max, this.#step()))
    // Measured after the change: a longer number widens the field and moves its centre, and
    // the dot stays under the finger, so it is placed from where the centre is now.
    const centre = this.#centre()
    const base = scrubProject({ x: drag.down.x - centre.x, y: drag.down.y - centre.y }, axis)
    this.#placeDot({ x: base.x + constrained.x, y: base.y + constrained.y })
  }

  #onUp(e: PointerEvent, cancelled = false): void {
    const drag = this.#drag
    if (drag === null || e.pointerId !== drag.id) return
    this.#drag = null
    if (drag.dragging) {
      this.removeAttribute('data-dragging')
      this.#release()
      this.#end(this.value)
    } else if (!cancelled) {
      this.#startEditing()
    }
  }

  /** The dot lingers, then springs home on `delight`; the field gulps it as it arrives. */
  #release(): void {
    this.#cancelFlight()
    this.#linger = setTimeout(() => {
      this.#linger = undefined
      if (!this.isConnected) return
      const grammar = grammarOf(this)
      const spec = grammar.get('delight')
      const { durationMs, easing } = toCss(spec)
      const from = this.#dotAt
      const length = Math.hypot(from.x, from.y)
      const angle = Math.atan2(from.y, from.x)
      this.#placeDot({ x: 0, y: 0 })
      const dot = safeAnimate(
        this.#dot,
        [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: 'translate(0px, 0px)' }],
        { duration: durationMs, easing },
      )
      const line = safeAnimate(
        this.#line,
        [{ transform: `rotate(${angle}rad) scaleX(${length})` }, { transform: `rotate(${angle}rad) scaleX(0)` }],
        { duration: durationMs, easing },
      )
      this.#flight = [dot, line].filter((a): a is Animation => a !== undefined)
      if (dot === undefined) {
        this.#home()
        return
      }
      const played = Number(dot.effect?.getTiming().duration ?? durationMs)
      const arrival = scrubArrivalFraction(spec, length, this.#metrics().diameter / 2) * played
      this.#gulpTimer = setTimeout(() => this.#gulp(), arrival)
      void dot.finished
        .then(() => {
          if (this.#flight.includes(dot)) this.#home()
        })
        .catch(() => undefined)
    }, SCRUB_LINGER_MS)
  }

  #gulp(): void {
    this.#gulpTimer = undefined
    const grammar = grammarOf(this)
    const out = toCss(grammar.get('confirm'))
    const back = toCss(grammar.get('delight'))
    const first = safeAnimate(this.#field, [{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }], {
      duration: out.durationMs,
      easing: out.easing,
    })
    if (first === undefined) return
    this.#flight.push(first)
    void first.finished
      .then(() => {
        const second = safeAnimate(this.#field, [{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], {
          duration: back.durationMs,
          easing: back.easing,
        })
        if (second) this.#flight.push(second)
      })
      .catch(() => undefined)
  }

  // ── keys and typing ──

  #onKey(e: KeyboardEvent): void {
    if (this.#editing || e.defaultPrevented) return
    if (e.key === 'Enter') {
      e.preventDefault()
      this.#startEditing()
      return
    }
    if (!KEYS.has(e.key)) return
    const steps = scrubKeySteps(e.key as ConveyScrubKey, this.#axis(), this.#direction())
    if (steps === 0) return
    e.preventDefault()
    const { min, max } = this.#range()
    const step = this.#step()
    const unit = step > 0 ? step : (max - min) / 100
    this.#change(scrubResolve(this.value + steps * unit, min, max, step))
  }

  #startEditing(): void {
    if (this.#editing) return
    this.#cancelFlight()
    this.#home()
    this.#editing = true
    this.setAttribute('data-editing', '')
    this.#input.value = this.format(this.value)
    this.#input.style.width = `${Math.max(this.#input.value.length + 1, 2)}ch`
    this.#input.focus()
    this.#input.select()
  }

  #finishEditing(commit: boolean, refocus = true): void {
    if (!this.#editing) return
    this.#editing = false
    this.removeAttribute('data-editing')
    const text = this.#input.value
    if (commit) {
      const { min, max } = this.#range()
      const result = scrubCommit(text, this.value, min, max, this.#step(), this.#direction(), this.#parse)
      if (result.kind === 'accept') {
        this.#change(result.value, true)
      } else {
        void playRefuseShake(this.#field, grammarOf(this))
      }
    }
    this.#render()
    if (refocus && this.isConnected) this.focus({ preventScroll: true })
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-scrub-field')) {
  customElements.define('convey-scrub-field', ConveyScrubFieldElement)
}
