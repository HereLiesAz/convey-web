import { ConveyStatefulElement } from '../stateful.js'
import { ConveyState } from '../state.js'
import { applyStateMotion, type ConveyStateMotionHandle } from '../state-motion.js'
import { animateChange, safeAnimate, toCss } from '../tokens/motion.js'
import { ConveyColorVar } from '../tokens/color.js'
import { followShape } from '../tokens/shape.js'
import { grammarOf } from '../system.js'

/**
 * A small status indicator anchored to its slotted content's top-end corner — the web port
 * of convey's `ConveyBadge`. A bare dot when `count` is unset, a count pill otherwise.
 * Appearing/disappearing scales in and out (the "morph" meaning); a genuine count change
 * gets a brief confirm bounce, so a new notification reads as an event, not a silent
 * number swap.
 *
 * ```html
 * <convey-badge count="3">
 *   <button>🔔</button>
 * </convey-badge>
 * ```
 *
 * Attributes:
 * - `count` — omit for a bare dot. `0` hides the badge entirely. A positive count renders as
 *   text, capped at `max-count` (shown as `"${maxCount}+"`).
 * - `color` / `content-color` — CSS color values. Default to `ConveyColor.Error`/`OnError` (the palette's `--convey-error`).
 * - `max-count` — defaults to `99`.
 * - `label` — what is being counted, for assistive technology (default `notifications`; a dot
 *   reads as `New`). Without it, `labels.rest` is the noun (convey's `badgeDescription`).
 * - `state` / `labels` — the nine states, drawn on the badge itself, never on what it is anchored to (convey's
 *   badge): `yielding` compresses it while a count syncs, `refused` shakes it once, `settled` overshoots once,
 *   `blocked` leans it. The badge is not pressable, so it has no `pressed` look. The state's words, if any, are
 *   `aria-description` on its status text.
 *
 * The drawn badge is hidden from assistive technology; a visually hidden polite live region
 * says the same thing in words ("3 notifications") and speaks again when the count genuinely
 * changes. The bounce plays only for a real change of a visible count, never for re-setting the
 * same value, and is cancelled if the badge hides meanwhile.
 */
export class ConveyBadgeElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'count', 'color', 'content-color', 'max-count', 'label']
  }

  #badge!: HTMLElement
  #label!: HTMLElement
  #status!: HTMLElement
  #visible = false
  #lastCount: number | null | undefined = undefined
  #bounce: Animation | undefined
  #motion: ConveyStateMotionHandle | undefined

  static get stylesheet(): string {
    // The state is drawn on the badge (see `#motion`), and convey's badge has no yield fill.
    return `
        :host { position: relative; display: inline-block; }
        ::slotted(*) { display: block; }
        .badge {
          position: absolute;
          top: 0;
          right: 0;
          transform: translate(50%, -50%) scale(0);
          transform-origin: center;
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: 16px;
          min-height: 16px;
          padding: 0 4px;
          ${followShape('control', '50%')}
          font-size: 10px;
          font-weight: 500;
          line-height: 1;
          box-sizing: border-box;
        }
        .badge.dot { min-width: 8px; min-height: 8px; padding: 0; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      .body { display: contents; }
      .fillbox, .ring { display: none; }
    `
  }

  static get bodyTemplate(): string {
    return `
      <slot></slot>
      <div class="badge" part="badge" aria-hidden="true"><span class="label"></span></div>
      <span class="status" role="status" aria-live="polite"></span>
    `
  }

  constructor() {
    super()
    const shadow = this.shadowRoot!
    this.#badge = shadow.querySelector('.badge')!
    this.#label = shadow.querySelector('.label')!
    this.#status = shadow.querySelector('.status')!
  }

  connectedCallback(): void {
    this.#render()
    this.#motion = applyStateMotion(this.#badge, this.state, { grammar: () => grammarOf(this) })
    super.connectedCallback()
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#motion?.destroy()
    this.#motion = undefined
    this.#bounce?.cancel()
    this.#bounce = undefined
  }

  /** The state's words go on the status text, which is what a screen reader reads of the badge. */
  protected override get semanticsTarget(): HTMLElement {
    return this.#status
  }

  /** The host, with its anchor, never moves: the badge does. */
  protected override motionStateFor(): ConveyState {
    return ConveyState.Rest
  }

  /** A badge is not pressable. */
  protected override setPressing(): void {}

  protected override stateChanged(state: ConveyState): void {
    this.#motion?.update(state)
  }

  protected override labelsChanged(): void {
    if (this.isConnected) this.#render()
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.isConnected || name === 'state' || name === 'labels' || name === 'lean') return
    this.#render()
  }

  #count(): number | null {
    const raw = this.getAttribute('count')
    if (raw === null) return null
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : null
  }

  #maxCount(): number {
    const raw = this.getAttribute('max-count')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : 99
  }

  #render(): void {
    this.#badge.style.backgroundColor = this.getAttribute('color') ?? ConveyColorVar.Error
    this.#label.style.color = this.getAttribute('content-color') ?? ConveyColorVar.OnError

    const count = this.#count()
    const visible = count === null || count > 0
    this.#badge.classList.toggle('dot', count === null)

    const shown = count === null ? '' : count > this.#maxCount() ? `${this.#maxCount()}+` : String(count)
    this.#label.textContent = shown
    const noun = this.getAttribute('label') ?? this.labels.rest ?? null
    const spoken = !visible ? '' : count === null ? (noun ?? 'New') : `${shown} ${noun ?? 'notifications'}`
    if (this.#status.textContent !== spoken) this.#status.textContent = spoken

    const first = this.#lastCount === undefined
    const countChanged = !first && count !== this.#lastCount
    this.#lastCount = count

    if (visible !== this.#visible) {
      this.#bounce?.cancel()
      this.#bounce = undefined
      this.#visible = visible
      const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
      animateChange(
        this.#badge,
        ['transform'],
        () => {
          this.#badge.style.transform = `translate(50%, -50%) scale(${visible ? 1 : 0})`
        },
        { duration: durationMs, easing },
      )
    } else if (visible && countChanged && count !== null) {
      // A genuine count change while already visible: one confirm bounce, out and back.
      const { durationMs, easing } = toCss(grammarOf(this).get('confirm'))
      this.#bounce?.cancel()
      this.#bounce = safeAnimate(
        this.#badge,
        [
          { transform: 'translate(50%, -50%) scale(1)' },
          { transform: 'translate(50%, -50%) scale(1.25)' },
          { transform: 'translate(50%, -50%) scale(1)' },
        ],
        { duration: Math.max(1, durationMs) * 2, easing },
      )
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-badge')) {
  customElements.define('convey-badge', ConveyBadgeElement)
}
