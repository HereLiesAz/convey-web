import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, SR_ONLY, alpha, employ } from './invention-support.js'

/**
 * ConveyStrata: local in-place revision depth for authoring and composition UIs. The web port of
 * convey's `ConveyStrata`.
 *
 * It replaces blind Ctrl+Z and the disconnected Version History drawer: every editable block carries
 * its own revision stack right behind it. Scrubbing through the strata morphs that one block live,
 * without touching the rest of the document; promoting an older stratum holds the discarded newer
 * ones as a recoverable Ghost.
 *
 * ```html
 * <convey-strata id="s"></convey-strata>
 * <script>
 *   const s = document.getElementById('s')
 *   s.state = new ConveyStrataState({ id: 'r1', label: 'Initial', value: 'Hello' })
 *   s.render = (stratum) => stratum.value            // a string or a Node
 *   s.state.commitRevision({ id: 'r2', label: 'Expanded', value: 'Hello world' })
 * </script>
 * ```
 *
 * The header is a button "Strata (2/3)" that fans the stack (name "Fan revision strata", "Fold
 * strata" while fanned, `aria-expanded`); fanned, each stratum is a button ("● Final" for the
 * current one, `aria-current`, "○ Initial") that promotes it. After promoting an older stratum
 * "Restore newer (2)" brings the newer ones back. A polite live region says "Revision Final, 3
 * strata". The block scales to 0.985 while fanned (grammar `reveal` in, `morph` out) and the
 * content cross-fades when the current stratum changes; neither moves under reduced motion.
 *
 * `render(stratum)` returns the block's content (a string, or a Node), default `String(value)`.
 * Property `state` (a `ConveyStrataState`). Event: `convey-strata-change` (`detail.current`,
 * `detail.activeIndex`, `detail.fanned`).
 */

/** Everything a strata block does (`employment.jobs`). */
export const ConveyStrataJobs: readonly ConveyJob[] = ['report', 'navigate', 'confirm', 'invite', 'identify']

/** The scale of a fanned block (convey's `0.985f`). */
export const STRATA_FANNED_SCALE = 0.985

/** The block's scale: pure form of `ConveyStrata`'s `scale` target (1 under the `rest` policy). */
export function strataScale(fanned: boolean, policy: 'full' | 'economy' | 'rest'): number {
  return fanned && policy !== 'rest' ? STRATA_FANNED_SCALE : 1
}

/** What the live region says (convey's `contentDescription`). */
export function strataDescription(currentLabel: string, layerCount: number): string {
  return `Revision ${currentLabel}, ${layerCount} strata`
}

/** One revision layer of an editable block. */
export interface ConveyStratum<T = unknown> {
  readonly id: string
  readonly label: string
  readonly value: T
}

/** State holder for `<convey-strata>`. */
export class ConveyStrataState<T = unknown> extends Emitter {
  #layers: ConveyStratum<T>[]
  #activeIndex = 0
  #fanned = false
  #ghostNewer: ConveyStratum<T>[] = []

  constructor(initial: ConveyStratum<T>) {
    super()
    this.#layers = [initial]
  }

  /** All strata from oldest (`0`) to newest (`length - 1`). */
  get layers(): readonly ConveyStratum<T>[] {
    return this.#layers
  }
  get activeIndex(): number {
    return this.#activeIndex
  }
  get fanned(): boolean {
    return this.#fanned
  }
  /** Newer strata held as a recoverable Ghost after promoting an older stratum. */
  get ghostNewer(): readonly ConveyStratum<T>[] {
    return this.#ghostNewer
  }
  get current(): ConveyStratum<T> {
    return this.#layers[Math.min(Math.max(this.#activeIndex, 0), this.#layers.length - 1)]!
  }

  /** Adds a new newest stratum and makes it current; drops any held Ghost. */
  commitRevision(stratum: ConveyStratum<T>): void {
    this.#ghostNewer = []
    this.#layers = [...this.#layers, stratum]
    this.#activeIndex = this.#layers.length - 1
    this.notify()
  }

  toggleFan(): void {
    this.#fanned = !this.#fanned
    this.notify()
  }

  /**
   * Scrubs to `index` (clamped into the stack) and makes it current, folding the fan. Strata newer
   * than it are held as a Ghost; promoting the newest keeps whatever Ghost was already held, as
   * convey does.
   */
  promote(index: number): void {
    const last = this.#layers.length - 1
    const target = Math.min(Math.max(Math.trunc(index), 0), last)
    if (target < last) this.#ghostNewer = this.#layers.slice(target + 1)
    this.#activeIndex = target
    this.#fanned = false
    this.notify()
  }

  /** Brings the Ghost newer strata back to the top of the stack. False when none is held. */
  restoreGhostNewer(): boolean {
    if (this.#ghostNewer.length === 0) return false
    this.#activeIndex = this.#layers.length - 1
    this.#ghostNewer = []
    this.notify()
    return true
  }
}

export interface ConveyStrataChangeDetail<T = unknown> {
  current: ConveyStratum<T>
  activeIndex: number
  fanned: boolean
}

export class ConveyStrataElement<T = unknown> extends ConveyElementBase {
  #root!: HTMLElement
  #head!: HTMLElement
  #content!: HTMLElement
  #fan!: HTMLElement
  #status!: HTMLElement
  #state: ConveyStrataState<T> | undefined
  #unsubscribe: (() => void) | undefined
  #release: (() => void) | undefined
  #render: (stratum: ConveyStratum<T>) => Node | string = (s) => String(s.value)
  #shownId: string | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .root {
          box-sizing: border-box; padding: 0.75rem; display: flex; flex-direction: column; gap: 0.5rem;
          border: 1px solid ${alpha('currentColor', 25)};
          ${followShape('surface', '0.75rem')}
        }
        .head { display: flex; justify-content: space-between; align-items: center; }
        .head button { font: inherit; font-size: 0.6875rem; color: ${ConveyColorVar.Primary}; background: none; border: 0; padding: 0.25rem; cursor: pointer; }
        .fan { display: flex; flex-direction: column; gap: 0.25rem; }
        .fan[hidden] { display: none; }
        .fan button {
          font: inherit; font-size: 0.75rem; color: inherit; text-align: start; cursor: pointer; border: 0;
          padding: 0.25rem 0.5rem; background: ${ConveyColorVar.SurfaceContainerLow}; border-radius: 0.375rem;
        }
        .fan button[aria-current] { background: ${alpha(ConveyColorVar.Primary, 14)}; }
        .status { ${SR_ONLY} }
      </style>
      <div class="root" part="root" role="group" aria-label="Revisions">
        <div class="head"><button type="button" class="toggle"></button><button type="button" class="restore" hidden></button></div>
        <div class="content" part="content"></div>
        <div class="fan" part="fan" hidden></div>
        <div class="status" role="status" aria-live="polite"></div>
      </div>
    `
    this.#root = shadow.querySelector('.root')!
    this.#head = shadow.querySelector('.head')!
    this.#content = shadow.querySelector('.content')!
    this.#fan = shadow.querySelector('.fan')!
    this.#status = shadow.querySelector('.status')!
    this.#head.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button') as HTMLElement | null
      if (!button || !this.#state) return
      if (button.classList.contains('toggle')) this.#state.toggleFan()
      else if (button.classList.contains('restore')) this.#state.restoreGhostNewer()
    })
    this.#fan.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button[data-index]') as HTMLElement | null
      if (button && this.#state) this.#state.promote(Number(button.dataset.index))
    })
  }

  get state(): ConveyStrataState<T> | undefined {
    return this.#state
  }
  set state(value: ConveyStrataState<T> | undefined) {
    this.#unsubscribe?.()
    this.#state = value
    this.#shownId = undefined
    this.#unsubscribe = value?.onChange(() => this.#changed())
    this.#paint(false)
  }

  get render(): (stratum: ConveyStratum<T>) => Node | string {
    return this.#render
  }
  set render(value: (stratum: ConveyStratum<T>) => Node | string) {
    this.#render = value
    this.#shownId = undefined
    this.#paint(false)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['state', 'render'])
    this.#release = employ(this, ConveyStrataJobs)
    this.#paint(false)
  }
  disconnectedCallback(): void {
    this.#release?.()
  }

  #changed(): void {
    const state = this.#state!
    this.#paint(true)
    this.dispatchEvent(
      new CustomEvent<ConveyStrataChangeDetail<T>>('convey-strata-change', {
        detail: { current: state.current, activeIndex: state.activeIndex, fanned: state.fanned },
        bubbles: true,
      }),
    )
  }

  #paint(animate: boolean): void {
    const state = this.#state
    if (!state) {
      this.#root.hidden = true
      return
    }
    this.#root.hidden = false
    const grammar = grammarOf(this)
    const { layers, activeIndex, fanned, ghostNewer, current } = state

    const toggle = this.#head.querySelector<HTMLElement>('.toggle')!
    toggle.textContent = `Strata (${activeIndex + 1}/${layers.length})`
    toggle.setAttribute('aria-label', fanned ? 'Fold strata' : 'Fan revision strata')
    toggle.setAttribute('aria-expanded', String(fanned))
    const restore = this.#head.querySelector<HTMLElement>('.restore')!
    restore.hidden = ghostNewer.length === 0
    restore.textContent = `Restore newer (${ghostNewer.length})`

    // The block's own scale: in on fan (reveal), out on fold (morph).
    const { durationMs, easing } = toCss(grammar.get(fanned ? 'reveal' : 'morph'))
    const scale = strataScale(fanned, ConveyMotionPolicy.current)
    animateChange(
      this.#root,
      ['transform'],
      () => {
        this.#root.style.transform = scale === 1 ? '' : `scale(${scale})`
      },
      { duration: durationMs, easing, animate },
    )

    // The current stratum's content, cross-faded when it changes.
    if (this.#shownId !== current.id || !animate) {
      const fresh = this.#shownId !== undefined
      const rendered = this.#render(current)
      this.#content.replaceChildren(typeof rendered === 'string' ? document.createTextNode(rendered) : rendered)
      this.#shownId = current.id
      const morph = toCss(grammar.get('morph'))
      if (animate && fresh) safeAnimate(this.#content, [{ opacity: 0 }, { opacity: 1 }], { duration: morph.durationMs, easing: morph.easing })
    }

    // Folding by promoting removes the button that held focus: hand it back to the header.
    const shadow = this.#root.getRootNode() as ShadowRoot
    const focusWasInFan = shadow.activeElement !== null && this.#fan.contains(shadow.activeElement)
    this.#fan.hidden = !fanned
    this.#fan.replaceChildren(
      ...(fanned
        ? layers.map((layer, idx) => {
            const button = document.createElement('button')
            button.type = 'button'
            button.dataset.index = String(idx)
            const isCurrent = idx === activeIndex
            button.textContent = isCurrent ? `● ${layer.label}` : `○ ${layer.label}`
            if (isCurrent) button.setAttribute('aria-current', 'true')
            return button
          })
        : []),
    )
    if (focusWasInFan && !fanned) toggle.focus()
    this.#status.textContent = strataDescription(current.label, layers.length)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-strata')) {
  customElements.define('convey-strata', ConveyStrataElement)
}
