import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { safeAnimate, toCss } from './tokens/motion.js'
import { upgradeProperties } from './upgrade.js'

/**
 * The Triage <-> Deep work posture shift for master-detail surfaces: the web port of convey's
 * `ConveySweep` (`ConveyPosture`, `conveySweepRowPadding`, `ConveySweepState`).
 *
 * One surface serves both high-throughput triage (compact rows, direct sweeping actions, no editing
 * chrome) and focused deep work (generous spacing, full inline editing, no triage chrome), with a
 * visible phase transition between them, so a person is never unsure which mode they are in.
 *
 * ```html
 * <convey-sweep posture="deep">
 *   <div class="row" style="padding-block: var(--convey-sweep-row-padding)">...</div>
 * </convey-sweep>
 * <script>
 *   button.addEventListener('click', (e) => sweep.toggle(e)) // the front starts where it was pressed
 * </script>
 * ```
 *
 * The host publishes `--convey-sweep-row-padding` (6px in triage, 16px in deep: the numbers of
 * `conveySweepRowPadding`) to its content, reflects `posture` on itself, and fires
 * `convey-sweep-change` with `{ posture }`. Content adapts by reading either; Kotlin's `content`
 * lambda gets the posture as an argument, which a custom element cannot.
 *
 * Entering triage nucleates a front (Kotlin's `ConveyNucleationHost`): a circle grows from the seed
 * (the press, in client coordinates; the host's top-left corner when none is given) until it covers
 * the farthest corner of the host, ringed while it grows (`reveal`), tinted at 8% of the primary
 * colour once it has landed, and the host is outlined inside with 2px of primary. Returning to deep
 * melts at once: no front, no outline. Under `rest` the front is simply there.
 *
 * Attributes: `posture` (`triage` or `deep`, default `deep`). Properties: `state` (a
 * `ConveySweepState`), `posture`. Methods: `shiftTo(posture, seed?)`, `toggle(seedOrEvent?)`.
 *
 * Accessibility, as Kotlin's: a polite live region says "Entered Triage mode" while triage is on and
 * nothing for deep, which is what `ConveyNucleationHost` announces for the mode it holds.
 *
 * `ConveyNucleation` is another element's port and not in this module: the nucleation this needs
 * (phase, seed, `nucleate`, `meltImmediately`, and the radius) is kept private here, as only that
 * much of it is used. When `<convey-nucleation>` lands this can host on it.
 *
 * Jobs (`employment.jobs`): the five of the nucleation host it is built on, declared: Report,
 * Separate, Confirm, Interrupt, Locate.
 */

/** The jobs a sweep surface does, those of its nucleation host (`employment.jobs`). */
export const ConveySweepJobs: readonly ConveyJob[] = Object.freeze(['report', 'separate', 'confirm', 'interrupt', 'locate'])

/** The two operational postures of a sweep surface. */
export type ConveyPosture = 'triage' | 'deep'

/** Derived row spacing for `posture`, in px: 6 in triage, 16 in deep. */
export function conveySweepRowPadding(posture: ConveyPosture): number {
  return posture === 'triage' ? 6 : 16
}

/**
 * Pure geometry (`conveyNucleationRadius`): the radius of a front that starts at `origin` inside
 * `bounds` (a box at 0,0) at progress `t` (clamped to 0..1), reaching the farthest corner at 1.
 */
export function conveySweepFrontRadius(
  origin: { readonly x: number; readonly y: number },
  bounds: { readonly width: number; readonly height: number },
  t: number,
): number {
  const p = Math.min(1, Math.max(0, t))
  if (p <= 0) return 0
  const d1 = Math.hypot(origin.x, origin.y)
  const d2 = Math.hypot(bounds.width - origin.x, origin.y)
  const d3 = Math.hypot(origin.x, bounds.height - origin.y)
  const d4 = Math.hypot(bounds.width - origin.x, bounds.height - origin.y)
  return Math.max(d1, d2, d3, d4) * p
}

/** The phase of the front: `liquid` (none), `crystallizing` (growing), `solid` (landed). */
export type ConveySweepFrontPhase = 'liquid' | 'crystallizing' | 'solid'

/** A point in client coordinates. */
export interface ConveySweepSeed {
  readonly x: number
  readonly y: number
}

/** State holder for `<convey-sweep>`. Subscribe with `onChange`. */
export class ConveySweepState {
  #posture: ConveyPosture
  #phase: ConveySweepFrontPhase = 'liquid'
  #seed: ConveySweepSeed | null = null
  #listeners = new Set<() => void>()

  constructor(initialPosture: ConveyPosture = 'deep') {
    this.#posture = initialPosture
  }

  get posture(): ConveyPosture {
    return this.#posture
  }

  /** Where the front is: `liquid` when there is none. */
  get frontPhase(): ConveySweepFrontPhase {
    return this.#phase
  }

  get seed(): ConveySweepSeed | null {
    return this.#seed
  }

  /** True while the front is growing or has landed (Kotlin's `nucleation.isActive`). */
  get isActive(): boolean {
    return this.#phase !== 'liquid'
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Shifts the surface to `target`, nucleating a front from `seed` when it is triage. */
  shiftTo(target: ConveyPosture, seed: ConveySweepSeed = { x: 0, y: 0 }): void {
    if (this.#posture === target) return
    this.#posture = target
    if (target === 'triage') {
      this.#seed = seed
      this.#phase = 'crystallizing'
    } else {
      this.#seed = null
      this.#phase = 'liquid'
    }
    this.#emit()
  }

  /** Toggles between triage and deep. */
  toggle(seed?: ConveySweepSeed): void {
    this.shiftTo(this.#posture === 'triage' ? 'deep' : 'triage', seed)
  }

  /** The front has grown across the surface. */
  finishCrystallizing(): void {
    if (this.#phase !== 'crystallizing') return
    this.#phase = 'solid'
    this.#emit()
  }

  #emit(): void {
    for (const listener of [...this.#listeners]) listener()
  }
}

/** `detail` of `convey-sweep-change`. */
export interface ConveySweepChangeDetail {
  readonly posture: ConveyPosture
}

function parsePosture(raw: string | null): ConveyPosture | undefined {
  return raw === 'triage' || raw === 'deep' ? raw : undefined
}

export class ConveySweepElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['posture']
  }

  #shadow: ShadowRoot
  #surface: HTMLElement
  #front: SVGSVGElement
  #seedGroup: SVGGElement
  #circle: SVGCircleElement
  #status: HTMLElement
  #state: ConveySweepState | undefined
  #unsubscribe: (() => void) | undefined
  #lastPosture: ConveyPosture | undefined
  #token = 0
  #anim: Animation | undefined
  #resize: ResizeObserver | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .surface { position: relative; --convey-sweep-row-padding: 16px; }
        :host([posture="triage"]) .surface { --convey-sweep-row-padding: 6px; }
        :host([data-front="solid"]) .surface, :host([data-front="crystallizing"]) .surface {
          box-shadow: inset 0 0 0 2px ${ConveyColorVar.Primary};
        }
        .front { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: hidden; }
        .front[hidden] { display: none; }
        .front circle { fill: color-mix(in srgb, ${ConveyColorVar.Primary} 8%, transparent); stroke: none; transform-origin: 0 0; }
        :host([data-front="crystallizing"]) .front circle {
          stroke: color-mix(in srgb, ${ConveyColorVar.Primary} 60%, transparent); stroke-width: 2px; vector-effect: non-scaling-stroke;
        }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="surface" part="surface"><slot></slot></div>
      <svg class="front" part="front" aria-hidden="true" hidden><g><circle cx="0" cy="0" r="0"></circle></g></svg>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#surface = this.#shadow.querySelector('.surface')!
    this.#front = this.#shadow.querySelector('svg') as unknown as SVGSVGElement
    this.#seedGroup = this.#front.querySelector('g') as SVGGElement
    this.#circle = this.#front.querySelector('circle') as SVGCircleElement
    this.#status = this.#shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'posture'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveySweepJobs))
    })
    this.#state ??= new ConveySweepState(parsePosture(this.getAttribute('posture')) ?? 'deep')
    this.#bind(this.#state)
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#draw())
      this.#resize.observe(this)
    }
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#resize?.disconnect()
    this.#resize = undefined
    this.#token++
    this.#anim?.cancel()
    this.#anim = undefined
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (name !== 'posture' || !this.isConnected || this.#state === undefined) return
    const next = parsePosture(value)
    if (next !== undefined && next !== this.#state.posture) this.#state.shiftTo(next, this.#defaultSeed())
  }

  get state(): ConveySweepState {
    this.#state ??= new ConveySweepState(parsePosture(this.getAttribute('posture')) ?? 'deep')
    return this.#state
  }

  set state(value: ConveySweepState) {
    if (!(value instanceof ConveySweepState)) throw new TypeError('<convey-sweep>.state must be a ConveySweepState.')
    this.#state = value
    if (this.isConnected) this.#bind(value)
  }

  get posture(): ConveyPosture {
    return this.state.posture
  }

  set posture(value: ConveyPosture) {
    this.shiftTo(value)
  }

  /** Shifts to `target`; the front grows from `seed` (client coordinates), by default the top-left corner. */
  shiftTo(target: ConveyPosture, seed?: ConveySweepSeed): void {
    if (target !== 'triage' && target !== 'deep') throw new TypeError(`"${String(target)}" is not a posture: triage or deep.`)
    this.state.shiftTo(target, seed ?? this.#defaultSeed())
  }

  /** Toggles between triage and deep. Pass the press (`click` or `pointerdown`) and the front grows from it. */
  toggle(from?: ConveySweepSeed | Event): void {
    this.shiftTo(this.state.posture === 'triage' ? 'deep' : 'triage', this.#seedOf(from))
  }

  #defaultSeed(): ConveySweepSeed {
    const box = this.getBoundingClientRect()
    return { x: box.left, y: box.top }
  }

  #seedOf(from: ConveySweepSeed | Event | undefined): ConveySweepSeed {
    if (from === undefined) return this.#defaultSeed()
    if ('x' in from && 'y' in from) return { x: from.x, y: from.y }
    const pointer = from as Partial<MouseEvent>
    const target = from.target
    // A keyboard-made click has no position: the front grows from the control that was pressed.
    if (typeof pointer.clientX === 'number' && (pointer.detail !== 0 || pointer.clientX !== 0 || pointer.clientY !== 0)) {
      return { x: pointer.clientX, y: pointer.clientY ?? 0 }
    }
    if (target instanceof Element) {
      const box = target.getBoundingClientRect()
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    }
    return this.#defaultSeed()
  }

  #bind(state: ConveySweepState): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#render())
    this.#lastPosture = undefined
    this.#render()
  }

  #render(): void {
    const state = this.#state
    if (state === undefined) return
    const posture = state.posture
    if (this.getAttribute('posture') !== posture) this.setAttribute('posture', posture)
    this.dataset.front = state.frontPhase
    this.#status.textContent = posture === 'triage' && state.isActive ? 'Entered Triage mode' : ''
    if (this.#lastPosture !== undefined && this.#lastPosture !== posture) {
      this.dispatchEvent(new CustomEvent<ConveySweepChangeDetail>('convey-sweep-change', { bubbles: true, composed: true, detail: { posture } }))
    }
    this.#lastPosture = posture
    this.#draw()
    if (state.frontPhase === 'crystallizing') this.#grow(state)
    else {
      this.#token++
      this.#anim?.cancel()
      this.#anim = undefined
      if (state.frontPhase === 'liquid') this.#circle.style.transform = ''
    }
  }

  /** Places the front's circle for the seed and the host's size now. */
  #draw(): void {
    const state = this.#state
    const seed = state?.seed ?? null
    if (state === undefined || seed === null || state.frontPhase === 'liquid') {
      this.#front.toggleAttribute('hidden', true)
      return
    }
    const box = this.getBoundingClientRect()
    const local = { x: seed.x - box.left, y: seed.y - box.top }
    const radius = conveySweepFrontRadius(local, { width: box.width, height: box.height }, 1)
    this.#front.toggleAttribute('hidden', false)
    this.#seedGroup.setAttribute('transform', `translate(${local.x} ${local.y})`)
    this.#circle.setAttribute('r', String(radius))
  }

  #grow(state: ConveySweepState): void {
    const token = ++this.#token
    this.#anim?.cancel()
    const { durationMs, easing } = toCss(grammarOf(this).get('reveal'))
    const done = () => {
      if (token !== this.#token) return
      this.#anim = undefined
      state.finishCrystallizing()
    }
    const anim = safeAnimate(this.#circle as unknown as HTMLElement, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], {
      duration: durationMs,
      easing,
      fill: 'forwards',
    })
    this.#anim = anim
    if (anim === undefined) done()
    else anim.addEventListener('finish', done)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-sweep')) {
  customElements.define('convey-sweep', ConveySweepElement)
}
