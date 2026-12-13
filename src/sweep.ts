import { ConveyElementBase } from './base.js'
import type { ConveyJob } from './employment.js'
import { Emitter, employ } from './invention-support.js'
import {
  ConveyNucleationState,
  conveyNucleationRadius,
  type ConveyNucleationElement,
  type ConveyNucleationPhase,
} from './nucleation.js'
import './nucleation.js'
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
 * Like Kotlin's `ConveySweep`, it hosts on the real nucleation: its shadow root holds a
 * `<convey-nucleation>` around the slotted content, driven by `state.nucleation` (a
 * `ConveyNucleationState<ConveyPosture>`). Entering triage nucleates a front from the seed (the
 * press, in client coordinates; the host's top-left corner when none is given): a circle grows until
 * it covers the farthest corner of the host, ringed while it grows (`reveal`), tinted once it has
 * landed, with the host outlined by 2px of primary while the mode is solid. Returning to deep melts
 * at once: no front, no outline. Under `rest` the front is simply there. Escape inside the surface
 * melts the front (the nucleation host's own key), which also leaves triage.
 *
 * Attributes: `posture` (`triage` or `deep`, default `deep`). Properties: `state` (a
 * `ConveySweepState`), `posture`. Methods: `shiftTo(posture, seed?)`, `toggle(seedOrEvent?)`.
 *
 * Accessibility, as Kotlin's: the nucleation host's polite live region says "Entered Triage mode"
 * while triage is on and nothing for deep.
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
 * The radius of a front that starts at `origin` inside `bounds` (a box at 0,0) at progress `t`
 * (clamped to 0..1), reaching the farthest corner at 1: `conveyNucleationRadius` for a box at 0,0.
 */
export function conveySweepFrontRadius(
  origin: { readonly x: number; readonly y: number },
  bounds: { readonly width: number; readonly height: number },
  t: number,
): number {
  return conveyNucleationRadius(origin, { left: 0, top: 0, right: bounds.width, bottom: bounds.height }, t)
}

/** The phase of the front, the nucleation's: `liquid` (none), `crystallizing` (growing), `solid` (landed). */
export type ConveySweepFrontPhase = ConveyNucleationPhase

/** A point in client coordinates. */
export interface ConveySweepSeed {
  readonly x: number
  readonly y: number
}

/**
 * State holder for `<convey-sweep>`. Subscribe with `onChange`. The front is the real
 * `nucleation` (Kotlin's `ConveySweepState.nucleation`); `onChange` fires for a posture or a front change.
 */
export class ConveySweepState extends Emitter {
  /** The nucleation the surface is hosted on: mode `triage` while the front is held. */
  readonly nucleation: ConveyNucleationState<ConveyPosture> = new ConveyNucleationState<ConveyPosture>()
  #posture: ConveyPosture

  constructor(initialPosture: ConveyPosture = 'deep') {
    super()
    this.#posture = initialPosture
    this.nucleation.onChange(() => {
      // The front melted by itself (Escape, a melt gesture past its threshold): triage is over.
      if (this.#posture === 'triage' && this.nucleation.phase === 'liquid') this.#posture = 'deep'
      this.notify()
    })
  }

  get posture(): ConveyPosture {
    return this.#posture
  }

  /** Where the front is: `liquid` when there is none. */
  get frontPhase(): ConveySweepFrontPhase {
    return this.nucleation.phase
  }

  get seed(): ConveySweepSeed | null {
    return this.nucleation.seedInRoot
  }

  /** True while the front is growing or has landed (Kotlin's `nucleation.isActive`). */
  get isActive(): boolean {
    return this.nucleation.isActive
  }

  /** Shifts the surface to `target`, nucleating a front from `seed` when it is triage. */
  shiftTo(target: ConveyPosture, seed: ConveySweepSeed = { x: 0, y: 0 }): void {
    if (this.#posture === target) return
    this.#posture = target
    if (target === 'triage') this.nucleation.nucleate('triage', seed)
    else this.nucleation.meltImmediately()
  }

  /** Toggles between triage and deep. */
  toggle(seed?: ConveySweepSeed): void {
    this.shiftTo(this.#posture === 'triage' ? 'deep' : 'triage', seed)
  }

  /** The front has grown across the surface. */
  finishCrystallizing(): void {
    this.nucleation.finishCrystallizing()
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
  #host: ConveyNucleationElement
  #state: ConveySweepState | undefined
  #unsubscribe: (() => void) | undefined
  #lastPosture: ConveyPosture | undefined
  #releaseEmployment: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .surface { display: block; height: 100%; --convey-sweep-row-padding: 16px; }
        :host([posture="triage"]) .surface { --convey-sweep-row-padding: 6px; }
      </style>
      <convey-nucleation class="surface" part="surface"><slot></slot></convey-nucleation>
    `
    this.#host = this.#shadow.querySelector('convey-nucleation') as ConveyNucleationElement
    this.#host.modeLabel = (mode) => (mode === 'triage' ? 'Triage' : 'Deep')
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'posture'])
    this.#releaseEmployment = employ(this, ConveySweepJobs)
    this.#state ??= new ConveySweepState(parsePosture(this.getAttribute('posture')) ?? 'deep')
    this.#bind(this.#state)
  }

  disconnectedCallback(): void {
    this.#releaseEmployment?.()
    this.#releaseEmployment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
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
    this.#host.state = state.nucleation as ConveyNucleationState<unknown>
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
    if (this.#lastPosture !== undefined && this.#lastPosture !== posture) {
      this.dispatchEvent(new CustomEvent<ConveySweepChangeDetail>('convey-sweep-change', { bubbles: true, composed: true, detail: { posture } }))
    }
    this.#lastPosture = posture
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-sweep')) {
  customElements.define('convey-sweep', ConveySweepElement)
}
