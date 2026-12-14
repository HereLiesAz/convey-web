import { ConveyStatefulElement } from '../stateful.js'
import { grammarOf, whenContextReady } from '../context.js'
import { upgradeProperties } from '../upgrade.js'
import type { ConveyJob } from '../employment.js'
import { ConveyGate, nearestEscortRegistry, type ConveyEscortRegistry } from '../escort.js'
import { ConveyGrammar, librarySpec } from '../grammar.js'
import { ConveyPracticeRegistry, conveyPracticeDecay, decayed, nearestPracticeRegistry } from '../practice.js'
import { ConveyState, conveyInPlaceReason, type ConveyLabels } from '../state.js'
import { applyInputYieldPulse, applyStateMotion, attachFocusRing, type ConveyStateMotionHandle } from '../state-motion.js'
import { ConveyColorVar } from '../tokens/color.js'
import { ConveyMotionPolicy, animateChange, safeAnimate, toCss, type AnimationSpec } from '../tokens/motion.js'
import { followShape } from '../tokens/shape.js'
import {
  conveyWiggleWaitMillis,
  nearestWiggleRegistry,
  sharedWiggleRegistry,
  type ConveyWiggleRegistry,
} from '../wiggle.js'
import {
  SCRUB_LINE_HEIGHT,
  SCRUB_SLOP_PX,
  scrubMetrics,
  type ConveyScrubMetrics,
  type ConveyScrubShape,
  type ConveyScrubSize,
} from './scrub-field.js'

// ── Pure logic (the same rules and numbers as convey's ConveySlider.kt) ──────────────────

/** A closed range of values, `[start, end]` (convey's `ClosedFloatingPointRange<Float>`). */
export type ConveySliderRange = readonly [start: number, end: number]

/** What a slider does with a requested value. */
export interface ConveySliderResolution {
  /** The value the slider takes: the request, clamped to the range, snapped to the step, and stopped at the edge of a locked range if it reached into one. */
  readonly value: number
  /** The locked range the request reached into, or null if it reached none. This is what makes the slider refuse. */
  readonly locked: ConveySliderRange | null
  /** How far past `value` the request wanted to go, in value units and signed (positive: it wanted to go higher). Zero when nothing was refused. The handle uses it to resist. */
  readonly overshoot: number
}

/** A point in px, in the area's own coordinates (+y is down). */
export interface ConveySliderPoint {
  readonly x: number
  readonly y: number
}

/**
 * `locks` clipped to `range`, sorted, with overlapping or touching ones merged, and with any that
 * fall wholly outside `range` dropped. `conveySliderResolve` expects its locks in this form.
 */
export function conveySliderNormalizeLocks(locks: readonly ConveySliderRange[], range: ConveySliderRange): ConveySliderRange[] {
  const clipped: ConveySliderRange[] = []
  for (const [a, b] of locks) {
    const start = Math.max(a, range[0])
    const end = Math.min(b, range[1])
    if (start <= end) clipped.push([start, end])
  }
  clipped.sort((p, q) => p[0] - q[0])
  const merged: ConveySliderRange[] = []
  for (const lock of clipped) {
    const last = merged[merged.length - 1]
    if (last !== undefined && lock[0] <= last[1]) merged[merged.length - 1] = [last[0], Math.max(last[1], lock[1])]
    else merged.push(lock)
  }
  return merged
}

/** `raw` clamped into `range` and, when `step` is positive, snapped to the nearest multiple of `step` from the range's start. */
export function conveySliderSnap(raw: number, range: ConveySliderRange, step: number): number {
  if (Number.isNaN(raw)) return range[0]
  const clamped = Math.min(range[1], Math.max(range[0], raw))
  if (!(step > 0)) return clamped
  const n = Math.round((clamped - range[0]) / step)
  return Math.min(range[1], Math.max(range[0], range[0] + n * step))
}

/**
 * Resolves a request for `raw`, coming from `previous`, into the value the slider takes.
 *
 * A locked range is a wall, not a stretch the handle can be dragged across: a request that reaches
 * into one, or jumps past one, stops at the edge it approached from, and `locked` names the range so
 * the slider can refuse. The edges themselves are open: a handle resting exactly on an edge has not
 * pushed on the lock, so reaching an edge exactly is not a refusal. If `previous` sits strictly
 * inside a lock (the caller put it there) it is first moved to the nearer edge. `locks` must come
 * from `conveySliderNormalizeLocks`.
 */
export function conveySliderResolve(
  raw: number,
  previous: number,
  range: ConveySliderRange,
  locks: readonly ConveySliderRange[],
  step: number,
): ConveySliderResolution {
  const target = conveySliderSnap(raw, range, step)
  let from = Math.min(range[1], Math.max(range[0], previous))
  const inside = locks.find((l) => from > l[0] && from < l[1])
  if (inside !== undefined) from = from - inside[0] <= inside[1] - from ? inside[0] : inside[1]
  let result = target
  let hit: ConveySliderRange | null = null
  if (target > from) {
    const lock = locks.find((l) => from <= l[0] && target > l[0])
    if (lock !== undefined) {
      result = lock[0]
      hit = lock
    }
  } else if (target < from) {
    const lock = [...locks].reverse().find((l) => from >= l[1] && target < l[1])
    if (lock !== undefined) {
      result = lock[1]
      hit = lock
    }
  }
  return { value: result, locked: hit, overshoot: target - result }
}

/** Where `value` sits in `range`, 0 to 1. A zero-width range reads as 0. */
export function conveySliderFraction(value: number, range: ConveySliderRange): number {
  const span = range[1] - range[0]
  return span <= 0 ? 0 : Math.min(1, Math.max(0, (value - range[0]) / span))
}

/**
 * The value under a pointer at `x` on a track `widthPx` wide whose handle centre travels from
 * `insetPx` to `widthPx - insetPx` (the handle's radius at each end). Positions past either end
 * read as the end.
 */
export function conveySliderValueAt(x: number, widthPx: number, insetPx: number, range: ConveySliderRange): number {
  const usable = widthPx - 2 * insetPx
  if (usable <= 0) return range[0]
  const fraction = Math.min(1, Math.max(0, (x - insetPx) / usable))
  return range[0] + fraction * (range[1] - range[0])
}

/** How far an arrow key (or, with `large`, Page Up/Down) moves the value: one `step`, or a hundredth of the range with no step. */
export function conveySliderKeyDelta(step: number, range: ConveySliderRange, large: boolean): number {
  const base = step > 0 ? step : (range[1] - range[0]) / 100
  return large ? base * 10 : base
}

/**
 * How far the handle strains past a locked edge, in px: a quarter of what the pointer asked for,
 * never more than `maxPx`, with the sign of `overshoot`. This is the resistance; the value itself
 * never leaves the edge.
 */
export function conveySliderElasticPx(overshoot: number, range: ConveySliderRange, usablePx: number, maxPx: number): number {
  const span = range[1] - range[0]
  if (overshoot === 0 || span <= 0 || usablePx <= 0) return 0
  const px = (overshoot / span) * usablePx * 0.25
  const cap = Math.abs(maxPx)
  return Math.min(cap, Math.max(-cap, px))
}

/**
 * Whether a state with these locks blocks the whole slider rather than a stretch of it. A `blocked`
 * slider with no locked range has nothing it can offer at all, so it refuses every attempt instead
 * of moving.
 */
export function conveySliderIsFullyBlocked(state: ConveyState, locks: readonly ConveySliderRange[]): boolean {
  return state === ConveyState.Blocked && locks.length === 0
}

/** The words for a screen reader: the value, then the reason while blocked or refused. */
export function conveySliderStateDescription(valueText: string, state: ConveyState, labels: ConveyLabels): string {
  const reason = conveyInPlaceReason(state, labels)
  return reason === null ? valueText : `${valueText}, ${reason}`
}

/** How many times the slider's Tell plays before practice has taught the gesture. */
export const CONVEY_SLIDER_TELL_LIMIT = 3

/** Whether the first-use Tell plays: it is wanted, and the gesture has not yet been used `CONVEY_SLIDER_TELL_LIMIT` times. */
export function conveySliderTellPlays(enabled: boolean, practiceCount: number): boolean {
  return enabled && practiceCount < CONVEY_SLIDER_TELL_LIMIT
}

/**
 * How many decimals the default value label shows: those of `step` when it has any (up to three),
 * otherwise as many as a continuous range needs to tell its values apart. A range of 2 or less
 * shows two, a range of 10 or less shows one, and a wider range shows none, so integer ranges read
 * as they always did and a 0..1 or -1..1 slider no longer reads 0 or 1.
 */
export function conveySliderDecimals(range: ConveySliderRange, step: number): number {
  if (step > 0) {
    let decimals = 0
    let scaled = step
    while (decimals < 3 && Math.abs(scaled - Math.round(scaled)) > 1e-4 * Math.max(scaled, 1)) {
      scaled *= 10
      decimals++
    }
    return decimals
  }
  const span = range[1] - range[0]
  if (span <= 2) return 2
  if (span <= 10) return 1
  return 0
}

/** `value` written with `conveySliderDecimals` decimals (no locale, no grouping, the sign kept unless the digits are all zero). */
export function conveySliderDefaultLabel(value: number, range: ConveySliderRange, step: number): string {
  const decimals = conveySliderDecimals(range, step)
  if (decimals === 0) return String(Math.round(value) + 0)
  const scale = 10 ** decimals
  const scaled = Math.round(Math.abs(value) * scale)
  const whole = Math.trunc(scaled / scale)
  const fraction = String(scaled % scale).padStart(decimals, '0')
  const sign = value < 0 && scaled !== 0 ? '-' : ''
  return `${sign}${whole}.${fraction}`
}

/** The accessibility step count for a slider: the stops strictly between the ends, or 0 for a continuous one. */
export function conveySliderSteps(step: number, range: ConveySliderRange): number {
  if (!(step > 0)) return 0
  const span = range[1] - range[0]
  return Math.max(0, Math.round(span / step) - 1)
}

/**
 * Whether the title belongs at the minimum end of the slider. The title stays on the side the handle
 * is not on: at the maximum end while the handle is in the lower half, and at the minimum end once it
 * is at or past the half-way mark.
 */
export function conveySliderTitleAtMinEnd(fraction: number): boolean {
  return fraction >= 0.5
}

/**
 * Which end the title is written at, `true` for the minimum end: `preferAtMin` (the side the handle
 * is not on) unless the title would sit on a hatched locked band, then the other end if that one is
 * clear of the bands and the handle. Spans are px along the slider from its minimum end; the title
 * keeps a few px from a band. With neither end clear the preferred one stands.
 */
export function conveySliderTitleEnd(
  preferAtMin: boolean,
  extent: number,
  length: number,
  bands: ReadonlyArray<readonly [number, number]>,
  handle: readonly [number, number],
): boolean {
  const gap = 4
  const span = (atMin: boolean): [number, number] => (atMin ? [0, extent] : [length - extent, length])
  const hits = (atMin: boolean, other: readonly [number, number]): boolean => {
    const [s, e] = span(atMin)
    return s < other[1] + gap && e > other[0] - gap
  }
  const clearOfBands = (atMin: boolean): boolean => !bands.some((b) => hits(atMin, b))
  if (clearOfBands(preferAtMin)) return preferAtMin
  const other = !preferAtMin
  return clearOfBands(other) && !hits(other, handle) ? other : preferAtMin
}

/**
 * Where the title starts, in px from the minimum end, for a title `extent` long. It is at an end as
 * `conveySliderTitleEnd` chooses; when that end is no better than the preferred one still lying on a
 * band (neither end is clear), the title goes in the widest free gap, clear of every band and the
 * handle by the same few px, centred in it. With no gap wide enough it keeps the preferred end.
 */
export function conveySliderTitleStart(
  preferAtMin: boolean,
  extent: number,
  length: number,
  bands: ReadonlyArray<readonly [number, number]>,
  handle: readonly [number, number],
): number {
  const gap = 4
  const endStart = (atMin: boolean): number => (atMin ? 0 : length - extent)
  const atMin = conveySliderTitleEnd(preferAtMin, extent, length, bands, handle)
  const lies = (start: number, other: readonly [number, number]): boolean => start < other[1] + gap && start + extent > other[0] - gap
  const start = endStart(atMin)
  if (!bands.some((b) => lies(start, b))) return start
  const blocked = [...bands, handle].map(([a, b]) => [a - gap, b + gap] as const).sort((x, y) => x[0] - y[0])
  let best: [number, number] | undefined
  let cursor = 0
  const consider = (a: number, b: number): void => {
    if (b - a >= extent && (!best || b - a > best[1] - best[0])) best = [a, b]
  }
  for (const [a, b] of blocked) {
    consider(cursor, Math.min(a, length))
    cursor = Math.max(cursor, b)
  }
  consider(cursor, length)
  return best ? (best[0] + best[1] - extent) / 2 : start
}

/** The centre of the handle, in px from the minimum end of an area `length` long, for a handle `diameter` wide. It travels from half a diameter in to half a diameter short of the far end. */
export function conveySliderHandleCentre(fraction: number, length: number, diameter: number): number {
  return diameter / 2 + Math.min(1, Math.max(0, fraction)) * Math.max(0, length - diameter)
}

/**
 * The centre of the title along the slider, in px from the minimum end, for a title `extent` long in
 * an area `length` long. `progress` is 0 with the title at the maximum end and 1 at the minimum end;
 * between them it is mid-slide.
 */
export function conveySliderTitleCentre(progress: number, extent: number, length: number): number {
  const atMax = length - extent / 2
  const atMin = extent / 2
  return atMax + (atMin - atMax) * Math.min(1, Math.max(0, progress))
}

/** How far along the slider, from its minimum end, a pointer at `position` is, for an area `total` px long. Vertical sliders have their minimum at the bottom; a right-to-left horizontal one at the right. */
export function conveySliderAlong(position: ConveySliderPoint, total: number, vertical: boolean, rtl: boolean): number {
  if (vertical) return total - position.y
  return rtl ? total - position.x : position.x
}

/** The jobs a slider does (`employment.jobs`): report, warn (declared), invite, locate (derived in convey, declared here). */
export const ConveySliderJobs: readonly ConveyJob[] = Object.freeze(['report', 'warn', 'invite', 'locate'])

/** How far the handle may strain past a locked edge, in CSS px (convey's `SliderElasticMax`). */
export const CONVEY_SLIDER_ELASTIC_MAX_PX = 8
/** How far the first-use Tell nudges the handle, in CSS px (`SliderTellTravel`). */
export const CONVEY_SLIDER_TELL_TRAVEL_PX = 14
/** How far the idle wiggle moves the handle, in CSS px (`SliderWiggleTravel`). */
export const CONVEY_SLIDER_WIGGLE_TRAVEL_PX = 6
/** The thickness of a locked stretch's hatched band, in CSS px (`SliderLockBand`). */
export const CONVEY_SLIDER_LOCK_BAND_PX = 10
/** The area's length when no `length` is given on a vertical slider, in CSS px (`SliderDefaultLength`). */
export const CONVEY_SLIDER_DEFAULT_LENGTH_PX = 240
/** How long the Tell waits before its first nudge, in milliseconds. */
export const CONVEY_SLIDER_TELL_DELAY_MS = 500
/** How much larger the handle is while it is held. */
export const CONVEY_SLIDER_HELD_SCALE = 1.25
/** How far a gesture may travel before it is a drag, and a tap may not travel past, in CSS px. */
export const CONVEY_SLIDER_TOUCH_SLOP_PX = SCRUB_SLOP_PX

/** Which way a slider runs. */
export type ConveySliderOrientation = 'horizontal' | 'vertical'

/** How a vertical slider's title is written: `horizontal` across it, or `vertical` along it, reading bottom to top. */
export type ConveySliderTitle = 'horizontal' | 'vertical'

/** `convey-change`, `convey-change-end` detail. */
export interface ConveySliderChangeDetail {
  readonly value: number
}

/** `convey-locked-attempt` detail: the locked range the attempt reached into (the whole range when the slider is blocked as a whole). */
export interface ConveySliderLockedDetail {
  readonly range: ConveySliderRange
}

/** `convey-wiggle` detail. */
export interface ConveySliderWiggleDetail {
  readonly phase: 'begin' | 'end'
}

// ── The element ─────────────────────────────────────────────────────────────────────────

function readNumber(el: Element, name: string, fallback: number): number {
  const raw = el.getAttribute(name)
  if (raw === null || raw.trim() === '') return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

const SHAPES = ['circle', 'square', 'rounded'] as const

/** What the nearest `tell` meaning is, or the default grammar's. */
function tellSpec(el: Element): AnimationSpec {
  return librarySpec(grammarOf(el), 'tell')
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** A gesture in progress on the area. */
interface Gesture {
  readonly id: number
  readonly mode: 'handle' | 'pending' | 'drag' | 'refuse' | 'ignore'
  readonly downX: number
  readonly downY: number
  readonly first: number
  readonly grabbedAt: number
  last: number
  reaching: ConveySliderRange | null
  everLocked: boolean
}

/**
 * `<convey-slider>`: a value in a range, with stretches of the range that are locked. The web port
 * of convey's `ConveySlider`, at parity with it. It replaces the greyed-out slider and the "upgrade to
 * unlock" modal: the locked stretch is hatched where it lies, the handle resists it, and reaching for
 * it is refused in place with the reason.
 *
 * It has no track. The handle is a scrub field's field (its circle, square or rounded square, its
 * sizing, its colours) and carries the value inside it; only the locked stretches are drawn along the
 * area, as a hatched band. The `label`, the name of what the slider changes, is written on the far
 * side of the area from the handle, and when the handle crosses the half-way mark it slides across to
 * the other end (on the grammar's `navigate`; at once under reduced motion).
 *
 * ```html
 * <convey-slider label="Opacity" value="40" step="1" auto state="blocked"
 *   locked-ranges="[[80,100]]" labels='{"blocked":"Above 80 needs Pro"}'></convey-slider>
 * ```
 *
 * Attributes (besides `state`, `labels` and `lean` of `ConveyStatefulElement`):
 * - `value`, `min` (0), `max` (100), `step` (0 is continuous), `auto` (the slider writes its own
 *   `value`; without it, as with every control here, it only reports and the page sets `value`).
 * - `locked-ranges`: JSON, `[[80,100],[10,20]]`; also the `lockedRanges` property. They may overlap and
 *   run past the range; they are normalised first.
 * - `label`: the name, written on the slider and read by the screen reader. Required.
 * - `orientation`: `horizontal` (default, grows to the right, to the left in a right-to-left page) or
 *   `vertical` (grows upward, its minimum at the bottom). `title-orientation`: `horizontal` (across) or
 *   `vertical` (along, reading bottom to top); matters only for a vertical slider.
 * - `length`: the area's extent along the slider in CSS px. Absent, a horizontal slider fills the line
 *   and a vertical one is 240px.
 * - The handle: `diameter` (default 56) or `font-size` + `padding`, `shape` (`circle` follows the
 *   corner family, `square`, `rounded`), `text-color`, `fill-color`, `outline-color`, `no-fill`,
 *   `outline`, as `<convey-scrub-field>`; `title-color`.
 * - `gate` (an identity; also a `ConveyGate` property) and `escortRegistry`: a locked attempt escorts to
 *   where the gate lives, once the gesture ends.
 * - `tell` (`false` turns the first-use Tell off), `practice-key` (default `ConveySlider`, shared by
 *   every slider), `practiceRegistry`; `wiggle` (`false` turns the idle wiggle off), `wiggleRegistry`;
 *   `jump-to-touch` (`false`: a tap off the handle does not move it).
 * - The `valueLabel` property, `(value) => string`: the words on the handle and for the screen reader.
 *
 * Events: `convey-change` (`{ value }`) for each new value, `convey-change-end` (`{ value }`) when a
 * gesture ends, `convey-locked-attempt` (`{ range }`) once each time a drag or key reaches into a
 * locked range, `convey-wiggle` (`{ phase }`) as the idle wiggle begins and ends.
 *
 * Gestures: press the handle and it follows the finger from where it was held. Press elsewhere on the
 * area and nothing moves yet: drag along the slider (past the touch slop) and the handle goes to the
 * finger and follows; tap and it goes there on release; drag across the slider and the gesture is left
 * to whatever scrolls it (the area's `touch-action` is `pan-y`, `pan-x` for a vertical slider, and
 * nothing is `preventDefault`ed), so a slider in a scrollable column never throws its handle when the
 * column is scrolled from it. Keys: arrows one step (right and up count up), Page Up/Down ten, Home/End.
 *
 * States (the base class): `blocked` shows the locked spans in full and breathing and says why from
 * `labels.blocked`; with no locked range the whole slider is blocked: it takes no movement and refuses
 * every press (`convey-refuse`, a shake of the handle, the host leaning 8px toward its gate). `refused`
 * says `labels.refused` (falling back to `blocked`) and turns the handle the error colour. `yielding`
 * takes no movement while it works in place. Locks are enforced in every state.
 *
 * Semantics: the host is `role="slider"` with `aria-valuenow`/`min`/`max`/`orientation`, `aria-label`,
 * and `aria-valuetext` the value's words (`valueLabel`) followed by the reason while blocked or
 * refused. The reason is a polite live region. Never disabled.
 *
 * Jobs: report, warn, invite, locate (`ConveySliderJobs`).
 */
export class ConveySliderElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [
      ...ConveyStatefulElement.observedAttributes,
      'value', 'min', 'max', 'step', 'label', 'locked-ranges', 'orientation', 'title-orientation', 'length',
      'diameter', 'font-size', 'padding', 'shape', 'text-color', 'fill-color', 'outline-color', 'no-fill', 'outline',
      'title-color', 'gate', 'tell', 'practice-key', 'wiggle', 'jump-to-touch',
    ]
  }

  static get bodyTemplate(): string {
    return `
      <div class="area" part="area">
        <div class="locks" aria-hidden="true"></div>
        <div class="slot"><div class="handle" part="handle"><div class="face" part="face"><span class="value" part="value"></span><span class="hring" part="ring"></span></div></div></div>
        <div class="title" part="title" aria-hidden="true"></div>
      </div>
      <div class="reason" part="reason" aria-hidden="true"></div>
    `
  }

  static get stylesheet(): string {
    return `
      :host { display: block; }
      :host([orientation="vertical"]) { display: inline-block; vertical-align: top; }
      :host([hidden]) { display: none; }
      .ring { display: none; }
      .area { position: relative; box-sizing: border-box; user-select: none; -webkit-user-select: none; touch-action: pan-y; }
      :host([orientation="vertical"]) .area { touch-action: pan-x; }
      .locks { position: absolute; inset: 0; pointer-events: none; }
      .lock {
        position: absolute; pointer-events: none; box-sizing: border-box; border-radius: ${CONVEY_SLIDER_LOCK_BAND_PX / 2}px;
        background: repeating-linear-gradient(135deg, ${ConveyColorVar.OnSurfaceVariant} 0 2.12px, transparent 2.12px 4.95px);
      }
      .slot { position: absolute; z-index: 1; touch-action: none; }
      .face {
        position: relative; box-sizing: border-box; display: flex; align-items: center; justify-content: center;
        font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; cursor: grab;
        background: var(--sl-fill); color: var(--sl-text); box-shadow: var(--sl-outline-shadow, none);
        /* The corner family's control slot (the pill when none is provided) for the circle. */
        ${followShape('control', '999px')}
      }
      .face[data-shape="rounded"] { border-radius: var(--sl-rounded); clip-path: none; }
      .face[data-shape="square"] { border-radius: 0; clip-path: none; }
      :host([data-dragging]) .face { cursor: grabbing; }
      .face[data-refused] {
        --sl-fill: ${ConveyColorVar.Error}; --sl-text: ${ConveyColorVar.OnError};
        --sl-outline-shadow: inset 0 0 0 var(--sl-line, 1px) ${ConveyColorVar.Error};
      }
      .hring {
        position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; pointer-events: none;
        border: 3px solid var(--sl-text); opacity: 0;
      }
      .title { position: absolute; z-index: 2; white-space: nowrap; pointer-events: none; font-weight: 600; color: var(--sl-title); }
      .reason {
        padding-top: 6px; font-size: 14px; line-height: 20px; font-weight: 700; color: ${ConveyColorVar.OnSurfaceVariant};
      }
      .reason:empty { display: none; }
    `
  }

  protected get jobs(): readonly ConveyJob[] {
    return ConveySliderJobs
  }

  protected get defaultLean(): number {
    return 8
  }

  #area: HTMLElement
  #locksEl: HTMLElement
  #slot: HTMLElement
  #handle: HTMLElement
  #face: HTMLElement
  #valueEl: HTMLElement
  #ringEl: HTMLElement
  #title: HTMLElement
  #reasonEl: HTMLElement
  #started = false
  #valueLabel: ((value: number) => string) | null = null
  #lockedRanges: readonly ConveySliderRange[] | undefined
  #gate: ConveyGate | string | undefined
  #escortRegistry: ConveyEscortRegistry | undefined
  #practiceRegistry: ConveyPracticeRegistry | undefined
  #wiggleRegistry: ConveyWiggleRegistry | undefined
  #ownPractice = new ConveyPracticeRegistry()
  #gesture: Gesture | null = null
  #dragging = false
  #focused = false
  #interacted = false
  #elastic = 0
  #titleStart: number | undefined
  #held = false
  #danger: boolean | undefined
  #lockLook: boolean | undefined
  #handleMotion: ConveyStateMotionHandle | undefined
  #detachRing: (() => void) | undefined
  #resizeObserver: ResizeObserver | undefined
  #unsubscribePolicy: (() => void) | undefined
  #cancelPending: (() => void) | undefined
  #tellKey: { plays: boolean; count: number; grammar: unknown } | undefined
  #tellRun = 0
  #wiggleKey: { wanted: boolean; registry: ConveyWiggleRegistry; grammar: unknown } | undefined
  #wiggleRun = 0
  #wiggling = false
  #idleAnimations = new Set<Animation>()
  /** Where the next idle wait falls between 7 and 15 seconds; a test may replace it. */
  random: () => number = Math.random

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#area = root.querySelector('.area')!
    this.#locksEl = root.querySelector('.locks')!
    this.#slot = root.querySelector('.slot')!
    this.#handle = root.querySelector('.handle')!
    this.#face = root.querySelector('.face')!
    this.#valueEl = root.querySelector('.value')!
    this.#ringEl = root.querySelector('.hring')!
    this.#title = root.querySelector('.title')!
    this.#reasonEl = root.querySelector('.reason')!

    this.#area.addEventListener('pointerdown', (e) => this.#onDown(e))
    this.#area.addEventListener('pointermove', (e) => this.#onMove(e))
    this.#area.addEventListener('pointerup', (e) => this.#onUp(e, false))
    this.#area.addEventListener('pointercancel', (e) => this.#onUp(e, true))
    this.addEventListener('keydown', (e) => this.#onKey(e))
    this.addEventListener('focus', () => {
      this.#focused = true
      this.#refreshIdle()
    })
    this.addEventListener('blur', () => {
      this.#focused = false
      this.#refreshIdle()
    })
  }

  // ── Properties ────────────────────────────────────────────────────────────────────────

  /** The current value, clamped into `min`..`max`. Setting it writes the `value` attribute. */
  get value(): number {
    const [min, max] = this.range
    return Math.min(max, Math.max(min, readNumber(this, 'value', min)))
  }

  set value(v: number) {
    this.setAttribute('value', String(v))
  }

  /** The range of values, `[min, max]`. */
  get range(): ConveySliderRange {
    const a = readNumber(this, 'min', 0)
    const b = readNumber(this, 'max', 100)
    return [Math.min(a, b), Math.max(a, b)]
  }

  /** Distance between allowed values, from the start of the range; 0 means continuous. */
  get step(): number {
    return Math.max(0, readNumber(this, 'step', 0))
  }

  /** Stretches of the range the slider will not enter: the property if set, else the `locked-ranges` attribute (JSON). */
  get lockedRanges(): readonly ConveySliderRange[] {
    if (this.#lockedRanges !== undefined) return this.#lockedRanges
    const raw = this.getAttribute('locked-ranges')
    if (raw === null) return []
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap((r): ConveySliderRange[] =>
        Array.isArray(r) && r.length === 2 && typeof r[0] === 'number' && typeof r[1] === 'number' && !Number.isNaN(r[0]) && !Number.isNaN(r[1])
          ? [[Math.min(r[0], r[1]), Math.max(r[0], r[1])]]
          : [],
      )
    } catch {
      return []
    }
  }

  set lockedRanges(value: readonly ConveySliderRange[] | undefined) {
    this.#lockedRanges = value === undefined ? undefined : value.map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const)
    if (this.#started) {
      this.refreshMotion()
      this.#render()
    }
  }

  /** Writes a value for the handle and the screen reader. Default: `conveySliderDefaultLabel`. */
  get valueLabel(): (value: number) => string {
    return this.#valueLabel ?? ((v) => conveySliderDefaultLabel(v, this.range, this.step))
  }

  set valueLabel(fn: ((value: number) => string) | null) {
    this.#valueLabel = typeof fn === 'function' ? fn : null
    if (this.#started) this.#render()
  }

  /** Where a locked attempt is carried once the gesture ends: a gate or its identity, or none. */
  get gate(): ConveyGate | string | undefined {
    return this.#gate ?? this.getAttribute('gate') ?? undefined
  }

  set gate(value: ConveyGate | string | undefined) {
    this.#gate = value
  }

  /** Where the gate is resolved: the property, else the nearest `<convey-system>`'s. */
  get escortRegistry(): ConveyEscortRegistry | undefined {
    return this.#escortRegistry ?? nearestEscortRegistry(this)
  }

  set escortRegistry(value: ConveyEscortRegistry | undefined) {
    this.#escortRegistry = value
  }

  /** Where practice is counted: the property, else the nearest `<convey-system>`'s, else this element's own. */
  get practiceRegistry(): ConveyPracticeRegistry {
    return this.#practiceRegistry ?? nearestPracticeRegistry(this) ?? this.#ownPractice
  }

  set practiceRegistry(value: ConveyPracticeRegistry | undefined) {
    this.#practiceRegistry = value
    if (this.#started) this.#refreshIdle()
  }

  /** What counts as the same gesture for practice: `practice-key`, else `ConveySlider` (shared by every slider). */
  get practiceKey(): unknown {
    return this.getAttribute('practice-key') ?? 'ConveySlider'
  }

  /** Takes the idle-wiggle turns: the property, else the nearest `<convey-system>`'s, else the page's shared registry. */
  get wiggleRegistry(): ConveyWiggleRegistry {
    return this.#wiggleRegistry ?? nearestWiggleRegistry(this) ?? sharedWiggleRegistry()
  }

  set wiggleRegistry(value: ConveyWiggleRegistry | undefined) {
    this.#wiggleRegistry = value
    if (this.#started) this.#refreshIdle()
  }

  /** The accessibility step count: the stops strictly between the ends, or 0 when continuous. */
  get steps(): number {
    return conveySliderSteps(this.step, this.range)
  }

  /** Whether the handle is being dragged right now. */
  get dragging(): boolean {
    return this.#dragging
  }

  /** Whether the first-use Tell is due (and so playing) now. */
  get telling(): boolean {
    return this.#tellPlays()
  }

  /** Whether the idle wiggle is in progress now. */
  get wiggling(): boolean {
    return this.#wiggling
  }

  // ── Reading attributes ────────────────────────────────────────────────────────────────

  get #vertical(): boolean {
    return this.getAttribute('orientation') === 'vertical'
  }

  get #titleAlong(): boolean {
    return this.#vertical && this.getAttribute('title-orientation') === 'vertical'
  }

  get #rtl(): boolean {
    return typeof getComputedStyle === 'function' && getComputedStyle(this).direction === 'rtl'
  }

  #locks(): ConveySliderRange[] {
    return conveySliderNormalizeLocks(this.lockedRanges, this.range)
  }

  #fullyBlocked(): boolean {
    return conveySliderIsFullyBlocked(this.state, this.#locks())
  }

  #metrics(): ConveyScrubMetrics {
    const size: ConveyScrubSize = this.hasAttribute('font-size')
      ? { fontSize: readNumber(this, 'font-size', 16), padding: readNumber(this, 'padding', 8) }
      : { diameter: readNumber(this, 'diameter', 56) }
    return scrubMetrics(size)
  }

  #shape(): ConveyScrubShape {
    const raw = this.getAttribute('shape')
    return (SHAPES as readonly string[]).includes(raw ?? '') ? (raw as ConveyScrubShape) : 'circle'
  }

  #flag(name: string): boolean {
    return this.getAttribute(name) !== 'false'
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────────────────

  connectedCallback(): void {
    super.connectedCallback()
    upgradeProperties(this, ['value', 'lockedRanges', 'valueLabel', 'gate', 'escortRegistry', 'practiceRegistry', 'wiggleRegistry'])
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0
    this.setAttribute('role', 'slider')
    this.#started = true
    this.#handleMotion = applyStateMotion(this.#handle, this.state === ConveyState.Refused ? ConveyState.Refused : ConveyState.Rest, {
      grammar: () => grammarOf(this),
    })
    this.#detachRing = attachFocusRing(this, this.#ringEl, () => grammarOf(this))
    this.#render()
    if (typeof ResizeObserver === 'function') {
      this.#resizeObserver = new ResizeObserver(() => this.#layout(false))
      for (const el of [this.#area, this.#slot, this.#title]) this.#resizeObserver.observe(el)
    }
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => this.#refreshIdle())
    this.#cancelPending = whenContextReady(this, () => this.#refreshIdle())
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#started = false
    this.#handleMotion?.destroy()
    this.#handleMotion = undefined
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = undefined
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    this.#cancelPending?.()
    this.#cancelPending = undefined
    this.#stopTell()
    this.#stopWiggle()
    this.#tellKey = undefined
    this.#wiggleKey = undefined
    this.#gesture = null
    this.#dragging = false
    this.#focused = false
    this.removeAttribute('data-dragging')
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started || name === 'lean') return
    if (name === 'state' || name === 'labels') return // stateChanged / labelsChanged render
    this.refreshMotion() // the locks decide whether a blocked slider is blocked as a whole
    this.#render()
  }

  protected describe(): string | null {
    // The reason travels in `aria-valuetext` (convey's stateDescription) and the live region.
    return null
  }

  protected motionStateFor(state: ConveyState): ConveyState {
    if (this.#fullyBlocked()) return ConveyState.Blocked
    return state === ConveyState.Yielding || state === ConveyState.Settled ? state : ConveyState.Rest
  }

  protected stateChanged(state: ConveyState): void {
    if (!this.#started) return
    this.#handleMotion?.update(state === ConveyState.Refused ? ConveyState.Refused : ConveyState.Rest)
    this.refreshMotion()
    this.#render()
  }

  protected labelsChanged(): void {
    if (this.#started) this.#render()
  }

  // ── Drawing ───────────────────────────────────────────────────────────────────────────

  #render(): void {
    const m = this.#metrics()
    const shape = this.#shape()
    const vertical = this.#vertical
    const state = this.state
    const [min, max] = this.range
    const value = this.value
    const shown = this.valueLabel(value)
    const fill = this.getAttribute('fill-color') ?? ConveyColorVar.Primary
    const text = this.getAttribute('text-color') ?? ConveyColorVar.OnPrimary
    const outline = this.getAttribute('outline-color') ?? ConveyColorVar.Primary
    const showFill = !this.hasAttribute('no-fill')
    const showOutline = this.hasAttribute('outline')

    const f = this.#face.style
    f.setProperty('--sl-fill', showFill ? fill : 'transparent')
    f.setProperty('--sl-text', text)
    f.setProperty('--sl-line', `${m.line}px`)
    f.setProperty('--sl-outline-shadow', showOutline ? `inset 0 0 0 ${m.line}px ${outline}` : 'none')
    f.minWidth = `${m.diameter}px`
    f.height = `${m.diameter}px`
    f.padding = `0 ${m.padding}px`
    f.fontSize = `${m.fontSize}px`
    f.lineHeight = `${m.fontSize * SCRUB_LINE_HEIGHT}px`
    this.#face.dataset.shape = shape
    f.setProperty('--sl-rounded', `${m.diameter * 0.25}px`)
    this.#area.style.setProperty('--sl-title', this.getAttribute('title-color') ?? ConveyColorVar.OnSurfaceVariant)
    this.#title.style.fontSize = `${m.fontSize * 0.75}px`
    this.#title.style.rotate = this.#titleAlong ? '-90deg' : ''
    this.#title.textContent = this.getAttribute('label') ?? ''
    this.#valueEl.textContent = shown

    const refused = state === ConveyState.Refused
    if (this.#danger !== refused) {
      const first = this.#danger === undefined
      this.#danger = refused
      animateChange(
        this.#face,
        ['background-color', 'color'],
        () => (refused ? this.#face.setAttribute('data-refused', '') : this.#face.removeAttribute('data-refused')),
        { ...this.#timing('morph'), animate: !first },
      )
    }
    const blockedLook = state === ConveyState.Blocked || refused
    if (this.#lockLook !== blockedLook) {
      const first = this.#lockLook === undefined
      this.#lockLook = blockedLook
      for (const lock of this.#locksEl.children) {
        animateChange(lock as HTMLElement, ['opacity'], () => ((lock as HTMLElement).style.opacity = blockedLook ? '1' : '0.5'), {
          ...this.#timing('morph'),
          animate: !first,
        })
      }
    }
    applyInputYieldPulse(this.#locksEl, state === ConveyState.Blocked, grammarOf(this))
    this.#syncHeld()

    const reason = conveyInPlaceReason(state, this.labels)
    this.#reasonEl.textContent = reason ?? ''

    const name = this.getAttribute('label')
    if (name !== null) this.setAttribute('aria-label', name)
    this.setAttribute('aria-valuenow', String(value))
    this.setAttribute('aria-valuemin', String(min))
    this.setAttribute('aria-valuemax', String(max))
    this.setAttribute('aria-valuetext', conveySliderStateDescription(shown, state, this.labels))
    this.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal')

    this.#layout(true)
    this.#refreshIdle()
  }

  #timing(meaning: string): { duration: number; easing: string } {
    const grammar = grammarOf(this)
    const { durationMs, easing } = toCss(grammar.has(meaning) ? grammar.get(meaning) : ConveyGrammar.Default.get(meaning))
    return { duration: durationMs, easing }
  }

  #syncHeld(): void {
    const held = this.#dragging || this.state === ConveyState.Pressed
    if (held === this.#held) return
    const first = !this.#started
    this.#held = held
    animateChange(this.#face, ['scale'], () => (this.#face.style.scale = held ? String(CONVEY_SLIDER_HELD_SCALE) : ''), {
      ...this.#timing('confirm'),
      animate: !first,
    })
  }

  /** Where the handle's centre is along the area (px from the minimum end): the value's place, no offsets. */
  #handleCentre(): number {
    const along = this.#along()
    return conveySliderHandleCentre(conveySliderFraction(this.value, this.range), along, this.#metrics().diameter)
  }

  /** The area's extent along the slider, never less than the handle. */
  #along(): number {
    const d = this.#metrics().diameter
    const length = this.#vertical ? this.#area.offsetHeight : this.#area.offsetWidth
    return Math.max(length, d)
  }

  /** Puts the handle, the title, the locked bands and the area's thickness where the value says. */
  #layout(initial: boolean): void {
    if (!this.#started) return
    const vertical = this.#vertical
    const rtl = this.#rtl
    const m = this.#metrics()
    const d = m.diameter
    const area = this.#area.style

    // The area's length: given, else the line (horizontal) or the default (vertical).
    const lengthAttr = readNumber(this, 'length', NaN)
    if (vertical) {
      area.height = `${Number.isFinite(lengthAttr) && lengthAttr > 0 ? Math.max(lengthAttr, d) : CONVEY_SLIDER_DEFAULT_LENGTH_PX}px`
      area.width = ''
      area.maxWidth = ''
    } else {
      area.width = Number.isFinite(lengthAttr) && lengthAttr > 0 ? `${Math.max(lengthAttr, d)}px` : ''
      area.maxWidth = '100%'
      area.height = ''
    }

    const along = this.#along()
    const titleSideways = vertical && !this.#titleAlong
    const titleW = this.#title.offsetWidth
    const titleH = this.#title.offsetHeight
    const titleExtent = titleSideways ? titleH : titleW
    const titleThickness = titleSideways ? titleW : titleH
    const handleW = this.#slot.offsetWidth
    const handleH = this.#slot.offsetHeight
    const handleThickness = vertical ? handleW : handleH
    const across = Math.max(handleThickness, titleThickness, d)
    if (vertical) area.width = `${across}px`
    else area.height = `${across}px`
    const w = vertical ? across : along
    const h = vertical ? along : across

    const screen = (c: number): { x: number; y: number } =>
      vertical ? { x: w / 2, y: h - c } : { x: rtl ? w - c : c, y: h / 2 }

    const fraction = conveySliderFraction(this.value, this.range)
    const centre = screen(conveySliderHandleCentre(fraction, along, d))
    this.#slot.style.left = `${centre.x - handleW / 2}px`
    this.#slot.style.top = `${centre.y - handleH / 2}px`

    const usable = Math.max(0, along - d)
    const locks = this.#locks()
    const bands = locks
      .map((lock) => [d / 2 + usable * conveySliderFraction(lock[0], this.range), d / 2 + usable * conveySliderFraction(lock[1], this.range)] as const)
      .filter(([a0, a1]) => a1 > a0)
    const hc = conveySliderHandleCentre(fraction, along, d)
    // The title stays off the hatched bands: the other end when its own lies on one, else the widest free gap.
    const titleStart = conveySliderTitleStart(conveySliderTitleAtMinEnd(fraction), titleExtent, along, bands, [hc - d / 2, hc + d / 2])
    const place = (): void => {
      const c = screen(titleStart + titleExtent / 2)
      this.#title.style.left = `${c.x - titleW / 2}px`
      this.#title.style.top = `${c.y - titleH / 2}px`
    }
    if (this.#titleStart !== undefined && this.#titleStart !== titleStart && !initial) {
      animateChange(this.#title, ['left', 'top'], place, this.#timing('navigate'))
    } else {
      place()
    }
    this.#titleStart = titleStart

    // The locked stretches, a hatched band each.
    while (this.#locksEl.children.length > locks.length) this.#locksEl.lastElementChild!.remove()
    while (this.#locksEl.children.length < locks.length) {
      const band = document.createElement('div')
      band.className = 'lock'
      band.style.opacity = this.#lockLook ? '1' : '0.5'
      this.#locksEl.appendChild(band)
    }
    const band = CONVEY_SLIDER_LOCK_BAND_PX
    locks.forEach((lock, i) => {
      const el = this.#locksEl.children[i] as HTMLElement
      const a0 = d / 2 + usable * conveySliderFraction(lock[0], this.range)
      const a1 = d / 2 + usable * conveySliderFraction(lock[1], this.range)
      const s = el.style
      if (a1 <= a0) {
        s.display = 'none'
        return
      }
      s.display = ''
      if (vertical) {
        s.left = `${w / 2 - band / 2}px`
        s.width = `${band}px`
        s.top = `${h - a1}px`
        s.height = `${a1 - a0}px`
      } else {
        const x0 = rtl ? w - a1 : a0
        s.left = `${x0}px`
        s.width = `${a1 - a0}px`
        s.top = `${h / 2 - band / 2}px`
        s.height = `${band}px`
      }
    })
  }

  /** The handle's offset along the slider as a CSS `translate`, `px` toward the maximum. */
  #offset(px: number): string {
    if (px === 0) return ''
    if (this.#vertical) return `0px ${-px}px`
    return `${this.#rtl ? -px : px}px 0px`
  }

  // ── Values ────────────────────────────────────────────────────────────────────────────

  #commit(raw: number, previous: number): ConveySliderResolution {
    const r = conveySliderResolve(raw, previous, this.range, this.#locks(), this.step)
    if (r.value !== previous) {
      if (this.hasAttribute('auto')) this.value = r.value
      this.dispatchEvent(new CustomEvent<ConveySliderChangeDetail>('convey-change', { detail: { value: r.value }, bubbles: true, composed: true }))
    }
    return r
  }

  #lockedAttempt(range: ConveySliderRange): void {
    this.dispatchEvent(new CustomEvent<ConveySliderLockedDetail>('convey-locked-attempt', { detail: { range }, bubbles: true, composed: true }))
    // The reason is said in place and the handle shakes: a blocked slider refuses like any element.
    if (this.state === ConveyState.Blocked) this.handlePress()
  }

  #escort(): void {
    const gate = this.gate
    if (gate === undefined) return
    const identity = typeof gate === 'string' ? gate : gate.identity
    void this.escortRegistry?.escortTo(identity)
  }

  // ── Keys ──────────────────────────────────────────────────────────────────────────────

  #onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    const range = this.range
    const step = this.step
    const current = this.value
    let delta: number
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        delta = conveySliderKeyDelta(step, range, false)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        delta = -conveySliderKeyDelta(step, range, false)
        break
      case 'PageUp':
        delta = conveySliderKeyDelta(step, range, true)
        break
      case 'PageDown':
        delta = -conveySliderKeyDelta(step, range, true)
        break
      case 'Home':
        delta = range[0] - current
        break
      case 'End':
        delta = range[1] - current
        break
      default:
        return
    }
    e.preventDefault()
    this.#interacted = true
    this.#refreshIdle()
    if (this.state === ConveyState.Yielding) return
    if (this.#fullyBlocked()) {
      this.#lockedAttempt(range)
      this.#escort()
      return
    }
    const r = this.#commit(current + delta, current)
    if (r.locked !== null) {
      this.#lockedAttempt(r.locked)
      this.#escort()
    }
  }

  // ── Pointer ───────────────────────────────────────────────────────────────────────────

  /** The pointer's distance along the slider from its minimum end, in the area's own px. */
  #alongAt(e: PointerEvent): number {
    const rect = this.#area.getBoundingClientRect()
    const total = this.#vertical ? this.#area.offsetHeight : this.#area.offsetWidth
    const sx = this.#area.offsetWidth > 0 && rect.width > 0 ? rect.width / this.#area.offsetWidth : 1
    const sy = this.#area.offsetHeight > 0 && rect.height > 0 ? rect.height / this.#area.offsetHeight : 1
    const position = { x: (e.clientX - rect.left) / sx, y: (e.clientY - rect.top) / sy }
    return conveySliderAlong(position, total, this.#vertical, this.#rtl)
  }

  #total(): number {
    return this.#along()
  }

  /** Moves the value to where `at` (px along) asks, strains the handle against a lock, and reports a reach once. */
  #move(g: Gesture, at: number): void {
    const d = this.#metrics().diameter
    const total = this.#total()
    const raw = conveySliderValueAt(at, total, d / 2, this.range)
    const r = this.#commit(raw, g.last)
    g.last = r.value
    if (r.locked !== null) {
      g.everLocked = true
      if (g.reaching === null) this.#lockedAttempt(r.locked)
    }
    g.reaching = r.locked
    this.#strain(conveySliderElasticPx(r.overshoot, this.range, Math.max(0, total - d), CONVEY_SLIDER_ELASTIC_MAX_PX), true)
  }

  #strain(px: number, snap: boolean): void {
    this.#elastic = px
    animateChange(this.#slot, ['translate'], () => (this.#slot.style.translate = this.#offset(px)), {
      ...this.#timing('confirm'),
      animate: !snap,
    })
  }

  #begin(): void {
    this.#interacted = true
    this.practiceRegistry.recordOperation(this.practiceKey)
    this.#dragging = true
    this.setAttribute('data-dragging', '')
    this.#syncHeld()
    this.#refreshIdle()
  }

  #finish(g: Gesture): void {
    this.#dragging = false
    this.removeAttribute('data-dragging')
    this.#strain(0, false)
    this.#syncHeld()
    if (g.everLocked) this.#escort()
    this.dispatchEvent(new CustomEvent<ConveySliderChangeDetail>('convey-change-end', { detail: { value: this.value }, bubbles: true, composed: true }))
    this.#refreshIdle()
  }

  #capture(id: number): void {
    try {
      this.#area.setPointerCapture(id)
    } catch {
      // jsdom and some engines have no pointer capture; moves still arrive while over the area.
    }
  }

  #onDown(e: PointerEvent): void {
    if (this.#gesture !== null || (e.pointerType === 'mouse' && e.button !== 0)) return
    this.focus({ preventScroll: true })
    const state = this.state
    const base = { id: e.pointerId, downX: e.clientX, downY: e.clientY, first: 0, grabbedAt: 0, last: this.value, reaching: null, everLocked: false }
    if (state === ConveyState.Yielding) {
      this.#gesture = { ...base, mode: 'ignore' }
      return
    }
    if (this.#fullyBlocked()) {
      this.#gesture = { ...base, mode: 'refuse' }
      this.#lockedAttempt(this.range)
      return
    }
    const d = this.#metrics().diameter
    const total = this.#total()
    const handleCentre = conveySliderHandleCentre(conveySliderFraction(this.value, this.range), total, d)
    const first = this.#alongAt(e)
    if (Math.abs(first - handleCentre) <= d / 2) {
      // On the handle: it follows the finger from where it was held.
      const g: Gesture = { ...base, mode: 'handle', first, grabbedAt: handleCentre - first }
      this.#gesture = g
      this.#capture(e.pointerId)
      this.#begin()
      this.#move(g, first + g.grabbedAt)
      return
    }
    // Off the handle nothing moves on touch-down, so a scroll that starts on the slider scrolls its
    // column instead of throwing the handle.
    this.#gesture = { ...base, mode: 'pending', first }
  }

  #onMove(e: PointerEvent): void {
    let g = this.#gesture
    if (g === null || e.pointerId !== g.id) return
    if (g.mode === 'handle' || g.mode === 'drag') {
      this.#move(g, this.#alongAt(e) + g.grabbedAt)
      return
    }
    if (g.mode !== 'pending') return
    // Only a drag along the slider claims the gesture; one across it is left alone (the area's
    // touch-action lets the browser scroll that way, and cancels the pointer when it does).
    const at = this.#alongAt(e)
    if (Math.abs(at - g.first) <= CONVEY_SLIDER_TOUCH_SLOP_PX) return
    g = { ...g, mode: 'drag' }
    this.#gesture = g
    this.#capture(e.pointerId)
    this.#begin()
    this.#move(g, at)
  }

  #onUp(e: PointerEvent, cancelled: boolean): void {
    const g = this.#gesture
    if (g === null || e.pointerId !== g.id) return
    this.#gesture = null
    try {
      this.#area.releasePointerCapture(e.pointerId)
    } catch {
      // Nothing was captured.
    }
    switch (g.mode) {
      case 'refuse':
        if (!cancelled) this.#escort()
        return
      case 'handle':
      case 'drag':
        this.#finish(g)
        return
      case 'pending': {
        // A tap stays put: released, not cancelled, and never past the slop in any direction.
        const distance = Math.hypot(e.clientX - g.downX, e.clientY - g.downY)
        if (!cancelled && distance <= CONVEY_SLIDER_TOUCH_SLOP_PX && this.#flag('jump-to-touch')) {
          this.#begin()
          this.#move(g, g.first)
          this.#finish(g)
        }
        return
      }
      default:
    }
  }

  // ── Idle motion: the first-use Tell and the wiggle ────────────────────────────────────

  #snapped(spec: AnimationSpec): boolean {
    return ConveyMotionPolicy.current === 'rest' || spec.kind === 'snap'
  }

  #tellPlays(): boolean {
    return (
      conveySliderTellPlays(this.#flag('tell'), this.practiceRegistry.operationCount(this.practiceKey)) &&
      !this.#interacted &&
      this.state !== ConveyState.Yielding &&
      !this.#fullyBlocked()
    )
  }

  #wiggleWanted(): boolean {
    const state = this.state
    return (
      this.#flag('wiggle') &&
      !this.#dragging &&
      state !== ConveyState.Pressed &&
      !this.#focused &&
      state !== ConveyState.Yielding &&
      state !== ConveyState.Blocked &&
      state !== ConveyState.Refused &&
      !this.#fullyBlocked() &&
      !this.#tellPlays()
    )
  }

  /**
   * Decides again whether the first-use Tell and the idle wiggle should be running. Called for you on
   * every change this element can see; call it after changing the practice registry's count yourself
   * (`registry.seed(...)`).
   */
  refresh(): void {
    this.#refreshIdle()
  }

  #refreshIdle(): void {
    if (!this.#started) return
    const grammar = grammarOf(this)
    const plays = this.#tellPlays() && !this.#snapped(tellSpec(this))
    const count = this.practiceRegistry.operationCount(this.practiceKey)
    const tk = this.#tellKey
    if (tk === undefined || tk.plays !== plays || tk.count !== count || tk.grammar !== grammar) {
      this.#tellKey = { plays, count, grammar }
      this.#stopTell()
      if (plays) void this.#runTell(this.#tellRun, count)
    }
    const wanted = this.#wiggleWanted() && !this.#snapped(tellSpec(this))
    const registry = this.wiggleRegistry
    const wk = this.#wiggleKey
    if (wk === undefined || wk.wanted !== wanted || wk.registry !== registry || wk.grammar !== grammar) {
      this.#wiggleKey = { wanted, registry, grammar }
      this.#stopWiggle()
      if (wanted) void this.#runWiggle(this.#wiggleRun, registry)
    }
  }

  #stopTell(): void {
    this.#tellRun++
    this.#cancelIdleAnimations()
  }

  #stopWiggle(): void {
    this.#wiggleRun++
    this.#cancelIdleAnimations()
  }

  #cancelIdleAnimations(): void {
    for (const a of this.#idleAnimations) a.cancel()
    this.#idleAnimations.clear()
    if (this.#elastic === 0) this.#slot.style.translate = ''
  }

  /** Plays `offsets` (px toward the maximum) along the slider, one leg of the `tell` spec, shortened by `decay`, between each. */
  async #play(offsets: readonly number[], decay: number): Promise<void> {
    const leg = decayed(tellSpec(this), decay)
    const { durationMs, easing } = toCss(leg)
    const frames: Keyframe[] = offsets.map((px) => ({ translate: this.#offset(px) || '0px 0px', easing }))
    const anim = safeAnimate(this.#slot, frames, { duration: durationMs * (offsets.length - 1) })
    if (anim === undefined) return
    this.#idleAnimations.add(anim)
    try {
      await anim.finished
    } catch {
      // Cancelled: the element went busy, left the page or its motion changed.
    } finally {
      this.#idleAnimations.delete(anim)
    }
  }

  async #runTell(run: number, count: number): Promise<void> {
    const decay = conveyPracticeDecay(count) * 0.5
    await sleep(CONVEY_SLIDER_TELL_DELAY_MS)
    if (run !== this.#tellRun) return
    const direction = conveySliderFraction(this.value, this.range) <= 0.5 ? 1 : -1
    const travel = CONVEY_SLIDER_TELL_TRAVEL_PX * direction
    await this.#play([0, travel, 0, travel, 0], decay)
  }

  async #runWiggle(run: number, registry: ConveyWiggleRegistry): Promise<void> {
    while (run === this.#wiggleRun) {
      await sleep(conveyWiggleWaitMillis(this.random()))
      if (run !== this.#wiggleRun) return
      if (!registry.tryBegin()) continue
      this.#wiggling = true
      this.dispatchEvent(new CustomEvent<ConveySliderWiggleDetail>('convey-wiggle', { detail: { phase: 'begin' }, bubbles: true, composed: true }))
      try {
        const t = CONVEY_SLIDER_WIGGLE_TRAVEL_PX
        await this.#play([0, t, -t, t / 2, 0], 0.5)
      } finally {
        this.#slot.style.translate = this.#offset(this.#elastic)
        this.#wiggling = false
        registry.end()
        this.dispatchEvent(new CustomEvent<ConveySliderWiggleDetail>('convey-wiggle', { detail: { phase: 'end' }, bubbles: true, composed: true }))
      }
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-slider')) {
  customElements.define('convey-slider', ConveySliderElement)
}
