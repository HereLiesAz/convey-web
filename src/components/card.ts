import { ConveyStatefulElement } from '../stateful.js'
import { ConveyState } from '../state.js'
import { evolvedGateText, evolvedStateLabel, setInert } from '../evolved.js'
import { meaningTiming } from '../input-support.js'
import { animateChange } from '../tokens/motion.js'
import { ConveyColorVar } from '../tokens/color.js'
import { ConveyShape, followShape } from '../tokens/shape.js'
import { ConveySize } from '../tokens/size.js'
import { ConveyWeightBinding } from '../weight.js'
import { fromNestedControl } from '../nested-control.js'

/**
 * A weight-aware container surface — the web port of convey's `ConveyCard`.
 *
 * Per the Conveyance clause `channels.elevation-reversibility` (reference-binding; see
 * `docs/SPEC-CLAUSES.md` in `HereLiesAz/Conveyance`), elevation is not a taste choice
 * here — it carries a specific meaning: "things that float can be dismissed; things that
 * are flush cannot." `elevation` should say something true about this card, not just look
 * nice: a card the person can swipe away or that sits above a modal-free flow floats; a
 * card that's a fixed, permanent part of the layout (a settings section, a form group)
 * sits flush at `ConveySize.Elevation.None`.
 *
 * ```html
 * <convey-card elevation="3px" clickable>
 *   <convey-list-item>...</convey-list-item>
 * </convey-card>
 * ```
 *
 * Attributes:
 * - `weight` — this card's position in the visual hierarchy, same as `<convey-list-item>`
 *   (default `secondary`; removing it returns to the default, and a value that is not a level
 *   throws `ConveyViolationError`).
 * - `resolved-weight` (reflected, read-only) — the level this card presents: its declaration, or
 *   one rung lower while two visible Heroics contest the slot. Style from this, not `weight`.
 * - `elevation` — a CSS length for the shadow's blur radius. Use `ConveySize.Elevation`'s
 *   tokens, not an arbitrary value — see the doc above for what it actually communicates.
 * - `min-height` — defaults to `ConveySize.Component.CardMinHeight`.
 * - `clickable` — presence makes the card a focusable `role="button"` that dispatches a
 *   `convey-click` event on click/Enter/Space. Only keys pressed on the card itself activate
 *   it: typing in a field inside a card, or pressing Enter on a button inside it, is left
 *   alone, so a card can wrap a form, and a click on a button, link, field or other control
 *   inside it belongs to that control and does not also activate the card. Added or removed live.
 * - `state` / `labels` — the nine states (convey's card). The card renders the state it is handed and is never
 *   disabled. `selected` fills it with `OnSurface` and the content `Surface` (convey's default Mono tone; an
 *   explicit `color` still wins the fill). `yielding` compresses it and fills it in place. `blocked` leans it and
 *   opens a line under the content, `labels.blocked` then ` ›` (12px, weight 800); a press of a `clickable` card
 *   then fires no `convey-click`, it refuses (`convey-refuse`, one shake) and the line stays while `refused`.
 *   `residue` flattens and collapses the card: the content is replaced by `labels.residue` struck through and
 *   an Undo button (`undo-label`, default `Undo`) that fires `convey-undo`. The lean, squeeze, shake and fill
 *   are on the card's own shape. The reason is `aria-description` on the surface.
 */
export class ConveyCardElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'weight', 'elevation', 'min-height', 'color', 'clickable', 'undo-label']
  }

  static get stylesheet(): string {
    // The yield fill follows the card's corners, not the host's (which has none), and washes at convey's 14%.
    return `
        :host { display: block; }
        :host([hidden]) { display: none; }
        .surface {
          box-sizing: border-box;
          padding: ${ConveySize.Medium};
          ${followShape('surface', ConveyShape.Medium.borderRadius!)}
        }
        :host([clickable]) .surface { cursor: pointer; }
        /* The parts that come and go with the state close to nothing and are inert while closed. */
        .gate, .residue { height: 0; overflow: hidden; }
        .gate-text { padding-top: ${ConveySize.Small}; font-size: 12px; font-weight: 800; letter-spacing: 0.09px; }
        .residue { display: flex; justify-content: space-between; align-items: center; font-weight: 500; }
        .residue-inner { display: flex; flex: 1; justify-content: space-between; align-items: center; padding-top: ${ConveySize.Small}; }
        .trace { text-decoration: line-through; }
        .undo {
          box-sizing: border-box; min-width: ${ConveySize.Component.MinTouchTarget}; min-height: ${ConveySize.Component.MinTouchTarget};
          padding: ${ConveySize.Medium} ${ConveySize.Small}; border: none; background: transparent; cursor: pointer;
          font: inherit; font-weight: 500; text-decoration: underline; color: inherit;
        }
        .undo:active { transform: scale(0.97); }
      .body { display: contents; }
      .ring { display: none; }
      .fillbox { ${followShape('surface', ConveyShape.Medium.borderRadius!)} }
      .fill { background-color: color-mix(in srgb, currentColor 14%, transparent) !important; }
    `
  }

  static get bodyTemplate(): string {
    return `
      <div class="surface" part="surface" tabindex="-1">
        <div class="content"><slot></slot></div>
        <div class="gate" part="gate" aria-hidden="true" inert><div class="gate-text"></div></div>
        <div class="residue" part="residue" inert>
          <div class="residue-inner"><span class="trace"></span><button class="undo" part="undo" type="button"></button></div>
        </div>
      </div>
    `
  }

  protected override get defaultLean(): number {
    return 10
  }

  #surface!: HTMLElement
  #content!: HTMLElement
  #gate!: HTMLElement
  #gateText!: HTMLElement
  #residue!: HTMLElement
  #trace!: HTMLElement
  #undo!: HTMLButtonElement
  #gateShown = ''
  readonly #weight = new ConveyWeightBinding(this, { fallback: 'secondary' })

  constructor() {
    super()
    const shadow = this.shadowRoot!
    this.#surface = shadow.querySelector('.surface')!
    this.#content = shadow.querySelector('.content')!
    this.#gate = shadow.querySelector('.gate')!
    this.#gateText = shadow.querySelector('.gate-text')!
    this.#residue = shadow.querySelector('.residue')!
    this.#trace = shadow.querySelector('.trace')!
    this.#undo = shadow.querySelector('.undo')!
    this.#undo.addEventListener('click', () => this.dispatchEvent(new CustomEvent('convey-undo')))
    this.#surface.addEventListener('click', (e) => {
      if (e.target === this.#undo) return
      if (!fromNestedControl(e, this.#surface)) this.#handleActivate()
    })
    this.#surface.addEventListener('keydown', (e) => {
      if (e.target !== this.#surface || !this.hasAttribute('clickable')) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#handleActivate()
      }
    })
  }

  connectedCallback(): void {
    this.#applyStyle(false)
    this.#syncClickable()
    this.#syncParts(false)
    this.#weight.connect()
    super.connectedCallback()
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#weight.disconnect()
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#surface
  }

  /** Only a `clickable` card that takes the act squeezes: a press on its slotted controls is theirs. */
  protected override setPressing(on: boolean): void {
    super.setPressing(on && this.hasAttribute('clickable'))
  }

  protected override stateChanged(state: ConveyState, previous: ConveyState): void {
    if (!this.isConnected) return
    const animate = state !== previous
    this.#applyStyle(animate)
    this.#syncClickable()
    this.#syncParts(animate)
  }

  protected override labelsChanged(): void {
    if (this.isConnected) this.#syncParts(false)
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.isConnected) return
    if (name === 'state' || name === 'labels' || name === 'lean') return
    if (name === 'weight') this.#weight.sync()
    else if (name === 'clickable') this.#syncClickable()
    else if (name === 'undo-label') this.#syncParts(false)
    else this.#applyStyle(false)
  }

  #applyStyle(animate: boolean): void {
    const state = this.state
    const selected = state === ConveyState.Selected
    const residue = state === ConveyState.Residue
    const elevation = this.getAttribute('elevation') ?? ConveySize.Elevation.XSmall
    const color = this.getAttribute('color') ?? (selected ? ConveyColorVar.OnSurface : ConveyColorVar.SurfaceContainer)
    const minHeight = this.getAttribute('min-height') ?? ConveySize.Component.CardMinHeight
    const flat = elevation === '0px' || elevation === '0'
    const surface = this.#surface
    animateChange(
      surface,
      ['backgroundColor', 'color', 'minHeight', 'boxShadow', 'paddingBlock'],
      () => {
        // Residue is flat and low: the card gives up its room, its shadow and 10px of its padding (convey's `collapse`).
        surface.style.backgroundColor = residue ? ConveyColorVar.SurfaceContainerLow : color
        surface.style.color = selected ? ConveyColorVar.Surface : residue ? ConveyColorVar.OnSurfaceVariant : ''
        surface.style.minHeight = residue ? '0px' : minHeight
        surface.style.boxShadow = flat || residue ? 'none' : `0 ${elevation} ${elevation} rgba(0, 0, 0, 0.3)`
        surface.style.paddingBlock = residue ? `calc(${ConveySize.Medium} - 10px)` : ''
      },
      { ...meaningTiming(this, 'morph'), animate },
    )
  }

  /** Opens or closes the parts the state brings: the content, the reason line and the residue row. */
  #syncParts(animate: boolean): void {
    const state = this.state
    const labels = this.labels
    const residue = state === ConveyState.Residue
    const gateText = evolvedGateText(state, labels)
    // The reason stays on screen while its line closes.
    this.#gateShown = gateText ?? evolvedStateLabel(ConveyState.Blocked, labels) ?? this.#gateShown
    this.#gateText.textContent = this.#gateShown === '' ? '' : `${this.#gateShown} ›`
    this.#trace.textContent = labels.residue ?? ''
    this.#undo.textContent = this.getAttribute('undo-label') ?? 'Undo'
    this.#open(this.#content, !residue, 'dismiss', animate)
    this.#open(this.#gate, gateText !== null, 'reveal', animate)
    this.#open(this.#residue, residue, 'dismiss', animate)
  }

  #open(el: HTMLElement, open: boolean, meaning: string, animate: boolean): void {
    const anim = animateChange(
      el,
      ['height', 'opacity'],
      () => {
        el.style.overflow = 'hidden'
        el.style.height = open ? 'auto' : '0px'
        el.style.opacity = open ? '' : '0'
        setInert(el, !open)
      },
      { ...meaningTiming(this, meaning), animate },
    )
    const release = (): void => {
      if (el.hasAttribute('inert')) return
      el.style.overflow = ''
    }
    if (anim === undefined) release()
    else void anim.finished.then(release, release)
  }

  #syncClickable(): void {
    const interactive = this.hasAttribute('clickable') && this.state !== ConveyState.Residue
    if (!interactive) {
      this.#surface.removeAttribute('role')
      this.#surface.removeAttribute('aria-pressed')
      this.#surface.setAttribute('tabindex', '-1')
      return
    }
    this.#surface.setAttribute('role', 'button')
    this.#surface.setAttribute('tabindex', '0')
    if (this.state === ConveyState.Selected) this.#surface.setAttribute('aria-pressed', 'true')
    else this.#surface.removeAttribute('aria-pressed')
  }

  #handleActivate(): void {
    if (!this.hasAttribute('clickable')) return
    if (this.state === ConveyState.Blocked) {
      this.handlePress()
      return
    }
    if (!this.acceptsAct) return
    this.dispatchEvent(new CustomEvent('convey-click'))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-card')) {
  customElements.define('convey-card', ConveyCardElement)
}
