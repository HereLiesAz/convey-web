import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate } from './tokens/motion.js'
import type { ConveyJob } from './employment.js'
import { registerJobs, meaningTiming, visuallyHiddenCss } from './c4-support.js'

/**
 * `ConveyNucleation` — solves mode blindness and accidental mode switches using supercooling
 * nucleation (`hysteresis | phase_transition`); the web port of convey's `ConveyNucleation`
 * (`conveyNucleationRadius`, `ConveyNucleationPhase`, `ConveyNucleationState`,
 * `ConveyNucleationHost`).
 *
 * Entering a mode needs a deliberate nucleation point (the exact subject touched), from which a
 * visible phase-transition front sweeps outward across every pixel of the participating surface
 * (the `reveal` meaning). Leaving the mode obeys hysteresis: a partial melt below
 * `meltThreshold` snaps back into the mode, so an accidental graze never drops you out.
 *
 * ```ts
 * const state = new ConveyNucleationState<string>()          // meltThreshold 0.65
 * host.state = state
 * button.onclick = (e) => state.nucleate('Select', { x: e.clientX, y: e.clientY })
 * // a drag out: if (state.pullMelt(fraction)) { exited }  else on release: state.cancelMelt()
 * ```
 * ```html
 * <convey-nucleation> …the surface… </convey-nucleation>
 * ```
 *
 * The seed is in viewport coordinates (convey's "root"): the element subtracts its own box. The
 * host draws a 2 px ring in the primary role while the mode is solid or melting (fading with the
 * melt), a tint of `0.08` strength inside the front, and, only while it is moving outward, a
 * `0.6` ring along the front. Under `rest` motion the front is simply there. The host does not
 * listen for a pointer: the caller decides what a deliberate touch is.
 *
 * Properties: `state` (a `ConveyNucleationState`, private to the element until you set one) and
 * `modeLabel` (`(mode) => string`, default `String`). Method: `nucleate(mode, seed)`. Events:
 * `convey-nucleation-enter` and `convey-nucleation-exit` (`detail: { mode }`).
 *
 * Accessibility: a polite live region says "Entered <mode> mode" while a mode holds, as in convey.
 * One web addition, the platform's own way out: Escape inside the host while a mode holds calls
 * `meltImmediately()` (the comment on that method in convey names Escape as its use).
 *
 * Jobs (`employment.jobs`): Report, Separate, Confirm, Interrupt (declared), Locate (derived in
 * Kotlin).
 */

/** Everything a nucleation host does (`employment.jobs`). */
export const ConveyNucleationJobs: readonly ConveyJob[] = Object.freeze(['report', 'separate', 'confirm', 'interrupt', 'locate'])

/** Phase of a `ConveyNucleationState`. */
export type ConveyNucleationPhase = 'liquid' | 'crystallizing' | 'solid' | 'melting'

export interface ConveyNucleationPoint {
  readonly x: number
  readonly y: number
}

export interface ConveyNucleationBounds {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/**
 * Pure geometry: the radius of the phase-transition front starting at `origin` inside `bounds` at
 * progress `t` (clamped to 0..1); it reaches the farthest corner of `bounds` at `t = 1`.
 */
export function conveyNucleationRadius(origin: ConveyNucleationPoint, bounds: ConveyNucleationBounds, t: number): number {
  const p = Math.min(1, Math.max(0, t))
  if (!(p > 0)) return 0
  const d1 = Math.hypot(origin.x - bounds.left, origin.y - bounds.top)
  const d2 = Math.hypot(bounds.right - origin.x, origin.y - bounds.top)
  const d3 = Math.hypot(origin.x - bounds.left, bounds.bottom - origin.y)
  const d4 = Math.hypot(bounds.right - origin.x, bounds.bottom - origin.y)
  return Math.max(d1, d2, d3, d4) * p
}

type Listener = () => void

/** State holder with built-in hysteresis on exit. */
export class ConveyNucleationState<Mode> {
  /** Fraction (0.1..1) a melt gesture must cross before the mode actually exits. */
  readonly meltThreshold: number
  #mode: Mode | null = null
  #phase: ConveyNucleationPhase = 'liquid'
  #seed: ConveyNucleationPoint | null = null
  #meltProgress = 0
  #listeners = new Set<Listener>()

  constructor(meltThreshold = 0.65) {
    if (!(meltThreshold >= 0.1 && meltThreshold <= 1)) {
      throw new RangeError(`meltThreshold must be in 0.1..1, was ${meltThreshold}`)
    }
    this.meltThreshold = meltThreshold
  }

  get mode(): Mode | null {
    return this.#mode
  }

  get phase(): ConveyNucleationPhase {
    return this.#phase
  }

  /** The nucleation point, in viewport coordinates, or `null` with no mode. */
  get seedInRoot(): ConveyNucleationPoint | null {
    return this.#seed
  }

  get meltProgress(): number {
    return this.#meltProgress
  }

  /** True while the surface is crystallized in a mode. */
  get isActive(): boolean {
    return this.#mode !== null && this.#phase !== 'liquid'
  }

  /** Nucleates `newMode` from `seed` (viewport coordinates). */
  nucleate(newMode: Mode, seed: ConveyNucleationPoint): void {
    this.#mode = newMode
    this.#seed = { x: seed.x, y: seed.y }
    this.#meltProgress = 0
    this.#phase = 'crystallizing'
    this.#notify()
  }

  /** Marks the outward phase front complete. */
  finishCrystallizing(): void {
    if (this.#phase === 'crystallizing') {
      this.#phase = 'solid'
      this.#notify()
    }
  }

  /**
   * Advances a melt gesture (0..1). Returns `true` only once `fraction` reaches `meltThreshold`,
   * committing the exit back to liquid; below it the surface is merely melting.
   */
  pullMelt(fraction: number): boolean {
    if (this.#phase === 'liquid') return false
    const clamped = Math.min(1, Math.max(0, Number.isNaN(fraction) ? 0 : fraction))
    this.#meltProgress = clamped
    if (clamped >= this.meltThreshold) {
      this.#reset()
      this.#notify()
      return true
    }
    this.#phase = 'melting'
    this.#notify()
    return false
  }

  /** Releases a partial melt below `meltThreshold`, snapping back to solid. */
  cancelMelt(): void {
    if (this.#phase === 'melting') {
      this.#meltProgress = 0
      this.#phase = 'solid'
      this.#notify()
    }
  }

  /** Explicit immediate exit (for example the Escape key). */
  meltImmediately(): void {
    this.#reset()
    this.#notify()
  }

  onChange(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #reset(): void {
    this.#mode = null
    this.#seed = null
    this.#meltProgress = 0
    this.#phase = 'liquid'
  }

  #notify(): void {
    for (const l of [...this.#listeners]) l()
  }
}

/** The ring's alpha while solid or melting: `1 - melt * 0.6`. */
export function nucleationRingAlpha(meltProgress: number): number {
  return 1 - meltProgress * 0.6
}

/** The tint inside the front: `0.08 * (1 - melt)`, within 0..0.08. */
export function nucleationTintAlpha(meltProgress: number): number {
  return Math.min(0.08, Math.max(0, 0.08 * (1 - meltProgress)))
}

/** What the live region says while a mode holds. */
export function nucleationAnnouncement(label: string): string {
  return `Entered ${label} mode`
}

const SVG_NS = 'http://www.w3.org/2000/svg'

export class ConveyNucleationElement extends ConveyElementBase {
  #shadow: ShadowRoot
  #svg: SVGSVGElement
  #fill: SVGCircleElement
  #front: SVGCircleElement
  #ring: HTMLElement
  #status: HTMLElement
  #state = new ConveyNucleationState<unknown>()
  #modeLabel: (mode: unknown) => string = (mode) => String(mode)
  #unsub: (() => void) | undefined
  #undoJobs: (() => void) | undefined
  #resize: ResizeObserver | undefined
  #lastPhase: ConveyNucleationPhase = 'liquid'
  #lastMode: unknown = null
  #anims: Animation[] = []
  #sweep = 0

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .overlay { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; pointer-events: none; }
        circle { transform-box: fill-box; transform-origin: center; }
        .front { fill: none; stroke: ${ConveyColorVar.Primary}; stroke-opacity: 0.6; stroke-width: 2px; vector-effect: non-scaling-stroke; }
        .ring { position: absolute; inset: 0; box-sizing: border-box; border: 2px solid ${ConveyColorVar.Primary}; pointer-events: none; }
        .ring[hidden] { display: none; }
        .status { ${visuallyHiddenCss} }
      </style>
      <slot></slot>
      <svg class="overlay" part="front" aria-hidden="true" focusable="false" style="display:none">
        <circle class="fill" fill="${ConveyColorVar.Primary}" fill-opacity="0"></circle>
        <circle class="front" style="display:none"></circle>
      </svg>
      <div class="ring" part="ring" hidden></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#svg = this.#shadow.querySelector('svg')!
    this.#fill = this.#shadow.querySelector('.fill')!
    this.#front = this.#shadow.querySelector('.front')!
    this.#ring = this.#shadow.querySelector('.ring')!
    this.#status = this.#shadow.querySelector('.status')!
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.#state.isActive) {
        e.stopPropagation()
        this.#state.meltImmediately()
      }
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'modeLabel'])
    this.#undoJobs = registerJobs(this, ConveyNucleationJobs)
    this.#subscribe()
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => {
        if (this.#state.phase !== 'liquid') this.#place()
      })
      this.#resize.observe(this)
    }
    this.#lastPhase = 'liquid'
    this.#sync()
  }

  disconnectedCallback(): void {
    this.#undoJobs?.()
    this.#undoJobs = undefined
    this.#unsub?.()
    this.#unsub = undefined
    this.#resize?.disconnect()
    this.#resize = undefined
    this.#cancel()
  }

  get state(): ConveyNucleationState<unknown> {
    return this.#state
  }

  set state(value: ConveyNucleationState<unknown>) {
    if (!(value instanceof ConveyNucleationState)) throw new TypeError('<convey-nucleation>.state must be a ConveyNucleationState.')
    this.#state = value
    if (this.isConnected) {
      this.#subscribe()
      this.#lastPhase = 'liquid'
      this.#sync()
    }
  }

  get modeLabel(): (mode: unknown) => string {
    return this.#modeLabel
  }

  set modeLabel(fn: (mode: unknown) => string) {
    this.#modeLabel = typeof fn === 'function' ? fn : (mode) => String(mode)
    if (this.isConnected) this.#announce()
  }

  /** `state.nucleate(mode, seed)`, with the seed in viewport coordinates. */
  nucleate(mode: unknown, seed: ConveyNucleationPoint): void {
    this.#state.nucleate(mode, seed)
  }

  #subscribe(): void {
    this.#unsub?.()
    this.#unsub = this.#state.onChange(() => this.#sync())
  }

  #cancel(): void {
    this.#sweep++
    for (const a of this.#anims) a.cancel()
    this.#anims = []
  }

  #announce(): void {
    const mode = this.#state.mode
    this.#status.textContent = mode === null ? '' : nucleationAnnouncement(this.#modeLabel(mode))
  }

  /** Puts the circles at the seed, sized to reach the farthest corner of the host. */
  #place(): number {
    const seed = this.#state.seedInRoot
    if (seed === null) return 0
    const box = this.getBoundingClientRect()
    const local = { x: seed.x - box.left, y: seed.y - box.top }
    const r = conveyNucleationRadius(local, { left: 0, top: 0, right: box.width, bottom: box.height }, 1)
    for (const c of [this.#fill, this.#front]) {
      c.setAttribute('cx', String(local.x))
      c.setAttribute('cy', String(local.y))
      c.setAttribute('r', String(r))
    }
    return r
  }

  #sync(): void {
    const { phase, mode, meltProgress } = this.#state
    const entering = phase === 'crystallizing' && (this.#lastPhase !== 'crystallizing' || this.#lastMode !== mode)
    const wasActive = this.#lastPhase !== 'liquid'
    const previousMode = this.#lastMode
    this.#lastPhase = phase
    this.#lastMode = mode
    this.#announce()

    if (phase === 'liquid') {
      this.#cancel()
      this.#svg.style.display = 'none'
      this.#ring.hidden = true
      if (wasActive) this.dispatchEvent(new CustomEvent('convey-nucleation-exit', { detail: { mode: previousMode } }))
      return
    }

    this.#svg.style.display = ''
    this.#fill.setAttribute('fill-opacity', String(nucleationTintAlpha(meltProgress)))
    const solid = phase === 'solid' || phase === 'melting'
    this.#ring.hidden = !solid
    this.#ring.style.opacity = String(nucleationRingAlpha(meltProgress))
    this.#front.style.display = phase === 'crystallizing' ? '' : 'none'

    if (entering) {
      this.#cancel()
      const sweep = this.#sweep
      this.#place()
      this.dispatchEvent(new CustomEvent('convey-nucleation-enter', { detail: { mode } }))
      const timing = meaningTiming(this, 'reveal')
      const frames = [{ transform: 'scale(0)' }, { transform: 'scale(1)' }]
      const a = safeAnimate(this.#fill, frames, timing)
      const b = safeAnimate(this.#front, frames, timing)
      this.#anims = [a, b].filter((x): x is Animation => x !== undefined)
      const finish = () => {
        if (sweep === this.#sweep) this.#state.finishCrystallizing()
      }
      if (this.#anims.length === 0) finish()
      else Promise.all(this.#anims.map((x) => x.finished)).then(finish, () => {})
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-nucleation')) {
  customElements.define('convey-nucleation', ConveyNucleationElement)
}
