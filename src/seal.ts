import { ConveyElementBase } from './base.js'
import { ConveyAct, type ConveyActWeight } from './act.js'
import { grammarOf, whenContextReady } from './context.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyViolationError } from './weight.js'

/**
 * The inertia-derived commitment gesture: the web port of convey's `ConveySeal`
 * (`conveySealDurationMillis`, `ConveySealState`).
 *
 * It replaces "Are you sure?" and the accidental one-tap submit. The resistance is not chosen: it is
 * derived from the act's own weight and reversibility (`weight.inertia`), so a heavier act takes a
 * longer press, and an act that cannot be taken back takes the longest.
 *
 * | Act | Press |
 * | --- | --- |
 * | `light` | 0 ms: a crisp tap |
 * | `medium` | 450 ms |
 * | `heavy`, reversible | 900 ms |
 * | `heavy`, irreversible | 1600 ms |
 *
 * ```html
 * <convey-seal label="Send payment"></convey-seal>
 * <script>
 *   seal.act = ConveyAct.send({ id: 'pay', subject: 'wire.7', to: 'bank' })
 *   seal.addEventListener('convey-seal', (e) => pay(e.detail.act))
 * </script>
 * ```
 *
 * While the press is held a fill grows across the control; letting go early drops it back and seals
 * nothing; when it completes the control reads "Send payment · Sealed", fires `convey-seal` and
 * (under motion) pulses the device for 20 ms (`haptics.voices`, commit). The fill follows the
 * `confirm` meaning and, under `rest`, does not animate; the press still takes its time, because the
 * inertia is the point and not the motion.
 *
 * Attributes: `label` (default "Seal"). Properties: `act` (a `ConveyAct`; with none the control is a
 * plain tap, since there is no weight to derive a press from) and `state` (a `ConveySealState`, to
 * share or read; the element makes its own). Method: `reset()` returns it to unsealed. Event:
 * `convey-seal`, with `{ act }`, once.
 *
 * Input, equivalent to Kotlin's tap and press, and wider: a pointer press holds for the duration;
 * Enter or Space held on the focused control hold it the same way (Kotlin has no keyboard path to a
 * held press); a light act is a native click. Where a click arrives with no press before it (a
 * screen reader's activation) the hold runs by itself for the same duration, so assistive technology
 * pays the same inertia; Escape, or leaving the control, cancels it.
 *
 * Accessibility: a `button` named the label, or "label, hold to seal" for an act with a press;
 * described by Kotlin's `stateDescription` ("ready", "sealed"); `aria-disabled` once sealed; and a
 * polite live region that says "Send payment sealed".
 *
 * Jobs (`employment.jobs`): all five of Kotlin's, declared: Confirm, Warn, Progress, Interrupt,
 * Invite.
 */

/** The jobs a commitment seal does (`employment.jobs`). */
export const ConveySealJobs: readonly ConveyJob[] = Object.freeze(['confirm', 'warn', 'progress', 'interrupt', 'invite'])

/** What `conveySealDurationMillis` reads: a `ConveyAct`, or anything with its `weight` and `reversible`. */
export interface ConveySealInertia {
  readonly weight: ConveyActWeight
  readonly reversible: boolean
}

/**
 * The hold, in milliseconds, that sealing `act` takes, derived from its inertia weight and its
 * reversibility (`weight.inertia`, `reversibility.irreversible-opt-out`): light 0, medium 450,
 * heavy 900 when reversible and 1600 when not.
 */
export function conveySealDurationMillis(act: ConveySealInertia): number {
  switch (act.weight) {
    case 'light':
      return 0
    case 'medium':
      return 450
    case 'heavy':
      return act.reversible ? 900 : 1600
  }
}

/** The fraction `0..1` of a `holdMs` press that `elapsedMs` has covered. A press of 0 ms is complete. */
export function conveySealProgress(elapsedMs: number, holdMs: number): number {
  if (!(holdMs > 0)) return 1
  return Math.min(1, Math.max(0, elapsedMs / holdMs))
}

/** The step, in ms, at which a held press is measured (Kotlin's `stepMs`). */
export const SEAL_STEP_MS = 30
/** The commit voice (`haptics.voices`): one short pulse. */
const COMMIT_PULSE_MS = 20

/** State holder for `<convey-seal>`. Subscribe with `onChange`. */
export class ConveySealState {
  #progress = 0
  #sealed = false
  #listeners = new Set<() => void>()

  get progress(): number {
    return this.#progress
  }

  get sealed(): boolean {
    return this.#sealed
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  updateProgress(fraction: number): void {
    const next = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0
    this.#set(next, this.#sealed)
  }

  markSealed(): void {
    this.#set(1, true)
  }

  /** Drops an unsealed press back to nothing. A sealed one stays sealed. */
  cancel(): void {
    if (!this.#sealed) this.#set(0, false)
  }

  reset(): void {
    this.#set(0, false)
  }

  #set(progress: number, sealed: boolean): void {
    if (progress === this.#progress && sealed === this.#sealed) return
    this.#progress = progress
    this.#sealed = sealed
    for (const listener of [...this.#listeners]) listener()
  }
}

/** `detail` of `convey-seal`. */
export interface ConveySealDetail {
  readonly act: ConveyAct | null
}

type HoldSource = 'pointer' | 'key' | 'assistive'

export class ConveySealElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label']
  }

  #shadow: ShadowRoot
  #button: HTMLButtonElement
  #fill: HTMLElement
  #text: HTMLElement
  #description: HTMLElement
  #live: HTMLElement
  #state = new ConveySealState()
  #unsubscribe: (() => void) | undefined
  #act: ConveyAct | null = null
  #timer: ReturnType<typeof setInterval> | undefined
  #holdSource: HoldSource | undefined
  /** A press of ours (pointer or key) is under way, so the click that ends it is not a new one. */
  #pressed = false
  #drawn = 0
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        :host([hidden]) { display: none; }
        .seal {
          all: unset; box-sizing: border-box; position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center;
          padding: 10px 16px; min-height: 44px; cursor: pointer; font-size: 14px; font-weight: 600; text-align: center;
          background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
          border: 1px solid ${ConveyColorVar.Primary}; ${followShape('control', '12px')}
          -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation;
          -webkit-tap-highlight-color: transparent;
        }
        .seal:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
        .seal[aria-disabled="true"] { cursor: default; }
        .fill {
          position: absolute; inset: 0; pointer-events: none; transform-origin: left center; transform: scaleX(0);
          background: color-mix(in srgb, ${ConveyColorVar.Primary} 28%, transparent);
        }
        .text { position: relative; }
        .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <button class="seal" part="seal" type="button" aria-describedby="sd">
        <span class="fill" part="fill" aria-hidden="true"></span>
        <span class="text" part="text"></span>
      </button>
      <span class="sr" id="sd"></span>
      <span class="sr" role="status" aria-live="polite"></span>
    `
    this.#button = this.#shadow.querySelector('.seal')!
    this.#fill = this.#shadow.querySelector('.fill')!
    this.#text = this.#shadow.querySelector('.text')!
    const srs = this.#shadow.querySelectorAll<HTMLElement>('.sr')
    this.#description = srs[0]!
    this.#live = srs[1]!
    this.#wire()
  }

  connectedCallback(): void {
    upgradeProperties(this, ['act', 'state'])
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveySealJobs))
    })
    this.#bind(this.#state)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#stop()
    this.#state.cancel()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#renderText()
  }

  /** The act this seal commits, or `null` (a plain tap). */
  get act(): ConveyAct | null {
    return this.#act
  }

  set act(value: ConveyAct | null) {
    if (value !== null && value !== undefined && !ConveyAct.isAct(value)) {
      throw new ConveyViolationError('<convey-seal>.act must be a ConveyAct made by one of its factories, or null.')
    }
    this.#act = value ?? null
    this.#renderText()
  }

  get state(): ConveySealState {
    return this.#state
  }

  set state(value: ConveySealState) {
    if (!(value instanceof ConveySealState)) throw new TypeError('<convey-seal>.state must be a ConveySealState.')
    this.#state = value
    if (this.isConnected) this.#bind(value)
  }

  get sealed(): boolean {
    return this.#state.sealed
  }

  /** The press this seal needs now, in milliseconds. */
  get holdMillis(): number {
    return this.#act === null ? 0 : conveySealDurationMillis(this.#act)
  }

  /** Returns the seal to unsealed and ready. */
  reset(): void {
    this.#stop()
    this.#pressed = false
    this.#state.reset()
  }

  #label(): string {
    return this.getAttribute('label') ?? 'Seal'
  }

  #bind(state: ConveySealState): void {
    this.#unsubscribe?.()
    this.#unsubscribe = state.onChange(() => this.#render(true))
    this.#renderText()
    this.#drawn = state.progress
    this.#fill.style.transform = `scaleX(${state.progress})`
  }

  #renderText(): void {
    const label = this.#label()
    const sealed = this.#state.sealed
    this.#text.textContent = sealed ? `${label} · Sealed` : label
    this.#button.setAttribute('aria-label', this.holdMillis === 0 ? label : `${label}, hold to seal`)
    this.#description.textContent = sealed ? 'sealed' : 'ready'
    this.#button.setAttribute('aria-disabled', String(sealed))
  }

  #render(animate: boolean): void {
    this.#renderText()
    const progress = this.#state.progress
    if (progress === this.#drawn) return
    const holding = this.#holdSource !== undefined && !this.#state.sealed && progress > this.#drawn
    this.#drawn = progress
    const fill = this.#fill
    if (holding) {
      // A press being measured moves the fill every step: following it with a spring each time would
      // always trail it. Smooth under motion (a short linear glide between steps), stepped under rest.
      fill.style.transition = ConveyMotionPolicy.current === 'rest' ? 'none' : `transform ${SEAL_STEP_MS + 10}ms linear`
      fill.style.transform = `scaleX(${progress})`
      return
    }
    // Letting go, sealing, resetting: the fill moves to its place with `confirm`.
    fill.style.transition = 'none'
    const { durationMs, easing } = toCss(grammarOf(this).get('confirm'))
    animateChange(fill, ['transform'], () => (fill.style.transform = `scaleX(${progress})`), { animate, duration: durationMs, easing })
  }

  #wire(): void {
    const button = this.#button
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.holdMillis === 0 || this.#state.sealed) return
      this.#pressed = true
      try {
        button.setPointerCapture(e.pointerId)
      } catch {
        // No capture for a synthetic pointer: the press still ends on pointerup elsewhere.
      }
      this.#hold('pointer')
    })
    const release = () => {
      if (this.#holdSource === 'pointer') this.#release()
      // The click a completed press makes follows at once; a press that ended elsewhere makes none.
      setTimeout(() => {
        if (this.#holdSource !== 'key') this.#pressed = false
      }, 50)
    }
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', release)
    button.addEventListener('lostpointercapture', release)
    button.addEventListener('contextmenu', (e) => {
      if (this.holdMillis > 0) e.preventDefault()
    })
    button.addEventListener('keydown', (e) => {
      if (this.holdMillis === 0) return
      if (e.key === 'Escape' && this.#holdSource !== undefined) {
        this.#release()
        return
      }
      if (e.key !== 'Enter' && e.key !== ' ') return
      // A held press replaces the click the key would make.
      e.preventDefault()
      if (e.repeat || this.#state.sealed || this.#holdSource !== undefined) return
      this.#pressed = true
      this.#hold('key')
    })
    button.addEventListener('keyup', (e) => {
      if (this.holdMillis === 0) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (this.#holdSource === 'key') this.#release()
        this.#pressed = false
      }
    })
    button.addEventListener('blur', () => {
      if (this.#holdSource !== undefined) this.#release()
    })
    button.addEventListener('click', () => {
      if (this.#state.sealed) return
      if (this.holdMillis === 0) {
        this.#seal()
        return
      }
      if (this.#pressed) {
        // The click that ends our own pointer press: nothing to start.
        this.#pressed = false
        return
      }
      // A click with no press before it: assistive technology. A second one cancels.
      if (this.#holdSource === 'assistive') this.#release()
      else this.#hold('assistive')
    })
  }

  /** Starts measuring a press; completes it when `holdMillis` has passed. */
  #hold(source: HoldSource): void {
    this.#stop()
    const holdMs = this.holdMillis
    this.#holdSource = source
    const startedAt = Date.now()
    if (source === 'assistive') this.#live.textContent = `Sealing ${this.#label().toLowerCase()}`
    this.#timer = setInterval(() => {
      const fraction = conveySealProgress(Date.now() - startedAt, holdMs)
      if (fraction >= 1) {
        this.#stop()
        this.#seal()
      } else {
        this.#state.updateProgress(fraction)
      }
    }, SEAL_STEP_MS)
  }

  /** The press ended before it completed: nothing is sealed. */
  #release(): void {
    this.#stop()
    this.#state.cancel()
    if (this.#live.textContent?.startsWith('Sealing')) this.#live.textContent = ''
  }

  #stop(): void {
    if (this.#timer !== undefined) clearInterval(this.#timer)
    this.#timer = undefined
    this.#holdSource = undefined
  }

  #seal(): void {
    this.#pressed = false
    this.#state.markSealed()
    this.#live.textContent = `${this.#label()} sealed`
    if (ConveyMotionPolicy.current !== 'rest' && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(COMMIT_PULSE_MS)
      } catch {
        // No hardware, or not allowed without a gesture: the seal stands without its voice.
      }
    }
    this.dispatchEvent(new CustomEvent<ConveySealDetail>('convey-seal', { bubbles: true, composed: true, detail: { act: this.#act } }))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-seal')) {
  customElements.define('convey-seal', ConveySealElement)
}
