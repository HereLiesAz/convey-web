import { ConveyElementBase } from '../base.js'
import { whenContextReady } from '../context.js'
import { ConveyColor } from '../tokens/color.js'
import { ConveyShape, applyShape } from '../tokens/shape.js'
import { ConveySize } from '../tokens/size.js'
import { ConveyWeightRegistry, nearestWeightRegistry, syncWeightRegistration } from '../weight.js'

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
 * - `elevation` — a CSS length for the shadow's blur radius. Use `ConveySize.Elevation`'s
 *   tokens, not an arbitrary value — see the doc above for what it actually communicates.
 * - `min-height` — defaults to `ConveySize.Component.CardMinHeight`.
 * - `clickable` — presence makes the card a focusable `role="button"` that dispatches a
 *   `convey-click` event on click/Enter/Space. Only keys pressed on the card itself activate
 *   it: typing in a field inside a card, or pressing Enter on a button inside it, is left
 *   alone, so a card can wrap a form. Added or removed live.
 */
export class ConveyCardElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['weight', 'elevation', 'min-height', 'color', 'clickable']
  }

  #surface!: HTMLElement
  #registry: ConveyWeightRegistry | undefined
  #cancelPending: (() => void) | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        .surface {
          box-sizing: border-box;
          padding: ${ConveySize.Medium};
        }
        :host([clickable]) .surface { cursor: pointer; }
      </style>
      <div class="surface" part="surface" tabindex="-1">
        <slot></slot>
      </div>
    `
    this.#surface = shadow.querySelector('.surface')!
    applyShape(this.#surface, ConveyShape.Medium)
    this.#surface.addEventListener('click', () => this.#handleActivate())
    this.#surface.addEventListener('keydown', (e) => {
      if (e.target !== this.#surface || !this.hasAttribute('clickable')) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#handleActivate()
      }
    })
  }

  connectedCallback(): void {
    this.#applyStyle()
    this.#syncClickable()
    this.#cancelPending = whenContextReady(this, () => {
      this.#registry = nearestWeightRegistry(this)
      this.#registerWeight()
    })
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#registry?.unregister(this)
    this.#registry = undefined
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'weight') {
      if (this.#registry !== undefined) this.#registerWeight()
    } else if (name === 'clickable') this.#syncClickable()
    else this.#applyStyle()
  }

  #registerWeight(): void {
    syncWeightRegistration(this.#registry, this, this.getAttribute('weight'), 'secondary')
  }

  #applyStyle(): void {
    const elevation = this.getAttribute('elevation') ?? ConveySize.Elevation.XSmall
    const color = this.getAttribute('color') ?? ConveyColor.SurfaceContainer
    const minHeight = this.getAttribute('min-height') ?? ConveySize.Component.CardMinHeight
    this.#surface.style.backgroundColor = color
    this.#surface.style.minHeight = minHeight
    this.#surface.style.boxShadow = elevation === '0px' || elevation === '0' ? 'none' : `0 ${elevation} ${elevation} rgba(0, 0, 0, 0.3)`
  }

  #syncClickable(): void {
    if (!this.hasAttribute('clickable')) {
      this.#surface.removeAttribute('role')
      this.#surface.setAttribute('tabindex', '-1')
      return
    }
    this.#surface.setAttribute('role', 'button')
    this.#surface.setAttribute('tabindex', '0')
  }

  #handleActivate(): void {
    if (!this.hasAttribute('clickable')) return
    this.dispatchEvent(new CustomEvent('convey-click'))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-card')) {
  customElements.define('convey-card', ConveyCardElement)
}
