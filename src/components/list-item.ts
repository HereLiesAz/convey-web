import { ConveyElementBase } from '../base.js'
import { ConveyColorVar } from '../tokens/color.js'
import { followShape } from '../tokens/shape.js'
import { ConveySize } from '../tokens/size.js'
import { ConveyWeightBinding } from '../weight.js'
import { fromNestedControl } from '../nested-control.js'

/**
 * A single row: the most common visual object in any product — the web port of convey's
 * `ConveyListItem`. One element carrying a leading slot (icon/avatar), a title, an optional
 * subtitle, and a trailing slot (icon/action/value) — weight-aware, rather than a bare flex
 * row a product has to re-assemble by hand on every screen.
 *
 * ```html
 * <convey-list-item weight="secondary" clickable>
 *   <convey-avatar slot="leading" name="Acme Co"></convey-avatar>
 *   <span slot="title">Invoice #4021</span>
 *   <span slot="subtitle">Due in 3 days</span>
 *   <span slot="trailing">$412.00</span>
 * </convey-list-item>
 * ```
 *
 * Attributes:
 * - `weight` — this row's position in the visual hierarchy (`heroic`/`primary`/`secondary`/
 *   `tertiary`/`supporting`, default `secondary`; removing the attribute returns to the default,
 *   a value that is not a level throws `ConveyViolationError`). Registers itself into the nearest ancestor
 *   `ConveyWeightRegistry` on connect, the same enforcement `<convey-weight>` provides,
 *   because this component IS the weighted element rather than wrapping one.
 * - `resolved-weight` (reflected, read-only) — the level this row presents: its declaration, or
 *   one rung lower while two visible Heroics contest the slot. Style from this, not `weight`.
 * - `clickable` — presence makes the row a focusable `role="button"` that dispatches a
 *   `convey-click` event on click/Enter/Space. Only keys pressed on the row itself activate it,
 *   and a click on a slotted button, link, field or other control (a trailing action, an inline
 *   input) belongs to that control and does not also activate the row.
 *   Added or removed live.
 * - `min-height` — CSS length, defaults to `ConveySize.Component.ListItem`.
 *
 * Slots: `leading`, `title` (required), `subtitle`, `trailing`.
 */
export class ConveyListItemElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['weight', 'min-height', 'clickable']
  }

  #row!: HTMLElement
  readonly #weight = new ConveyWeightBinding(this, { fallback: 'secondary' })

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .row {
          display: flex;
          align-items: center;
          gap: ${ConveySize.Medium};
          width: 100%;
          box-sizing: border-box;
          padding: ${ConveySize.Small} ${ConveySize.Medium};
          ${followShape('surface', '0')}
        }
        :host([clickable]) .row { cursor: pointer; }
        .text { flex: 1; display: flex; flex-direction: column; gap: ${ConveySize.XSmall}; min-width: 0; }
        ::slotted([slot="title"]) { color: ${ConveyColorVar.OnSurface}; }
        ::slotted([slot="subtitle"]) { color: ${ConveyColorVar.OnSurfaceVariant}; }
      </style>
      <div class="row" part="row" tabindex="-1">
        <slot name="leading"></slot>
        <div class="text">
          <slot name="title"></slot>
          <slot name="subtitle"></slot>
        </div>
        <slot name="trailing"></slot>
      </div>
    `
    this.#row = shadow.querySelector('.row')!
    this.#row.addEventListener('click', (e) => {
      if (!fromNestedControl(e, this.#row)) this.#handleActivate()
    })
    this.#row.addEventListener('keydown', (e) => {
      if (e.target !== this.#row || !this.hasAttribute('clickable')) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#handleActivate()
      }
    })
  }

  connectedCallback(): void {
    this.#row.style.minHeight = this.getAttribute('min-height') ?? ConveySize.Component.ListItem
    this.#syncClickable()
    this.#weight.connect()
  }

  disconnectedCallback(): void {
    this.#weight.disconnect()
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'weight') this.#weight.sync()
    else if (name === 'clickable') this.#syncClickable()
    else this.#row.style.minHeight = this.getAttribute('min-height') ?? ConveySize.Component.ListItem
  }

  #syncClickable(): void {
    if (!this.hasAttribute('clickable')) {
      this.#row.removeAttribute('role')
      this.#row.setAttribute('tabindex', '-1')
      return
    }
    this.#row.setAttribute('role', 'button')
    this.#row.setAttribute('tabindex', '0')
  }

  #handleActivate(): void {
    if (!this.hasAttribute('clickable')) return
    this.dispatchEvent(new CustomEvent('convey-click'))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-list-item')) {
  customElements.define('convey-list-item', ConveyListItemElement)
}
