import { ConveyElementBase } from '../base.js'
import { ConveyColorVar } from '../tokens/color.js'
import { followShape } from '../tokens/shape.js'
import { ConveySize } from '../tokens/size.js'

/**
 * A circular identity representation — the web port of convey's `ConveyAvatar`. Shows
 * slotted content if provided (typically an `<img>`); falls back to `name`'s initials
 * otherwise — the same "one element, honest about what it has" spirit as the rest of
 * convey, rather than a broken-image icon when a picture hasn't loaded yet.
 *
 * ```html
 * <convey-avatar name="Ada Lovelace"></convey-avatar> <!-- renders "AL" -->
 *
 * <convey-avatar name="Ada Lovelace">
 *   <img src="ada.jpg" alt="" />
 * </convey-avatar>
 * ```
 *
 * Attributes:
 * - `name` — used for the initials fallback (up to two initials) when no slotted content
 *   is present.
 * - `size` — diameter, a CSS length. Defaults to `ConveySize.Component.IconXLarge` (2.5rem).
 * - `background-color` / `content-color` — CSS color values.
 */
export class ConveyAvatarElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['name', 'size', 'background-color', 'content-color']
  }

  #circle!: HTMLElement
  #initials!: HTMLElement
  #slot!: HTMLSlotElement

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        .circle {
          ${followShape('control', '50%')}
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          box-sizing: border-box;
        }
        ::slotted(*) { width: 100%; height: 100%; object-fit: cover; }
        .initials { font-weight: 500; }
      </style>
      <div class="circle" part="circle">
        <slot></slot>
        <span class="initials" part="initials" aria-hidden="true"></span>
      </div>
    `
    this.#circle = shadow.querySelector('.circle')!
    this.#initials = shadow.querySelector('.initials')!
    this.#slot = shadow.querySelector('slot')!
    this.#slot.addEventListener('slotchange', () => this.#syncFallback())
  }

  connectedCallback(): void {
    this.#render()
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render()
  }

  #render(): void {
    const size = this.getAttribute('size') ?? ConveySize.Component.IconXLarge
    const background = this.getAttribute('background-color') ?? ConveyColorVar.SecondaryContainer
    const content = this.getAttribute('content-color') ?? ConveyColorVar.OnSecondaryContainer

    this.#circle.style.width = size
    this.#circle.style.height = size
    this.#circle.style.backgroundColor = background
    this.#initials.style.color = content
    // Compose scales font size to 40% of the diameter; calc() does that in any unit, laid out or not.
    this.#initials.style.fontSize = `calc(${size} * 0.4)`
    const name = this.getAttribute('name')
    if (name) {
      this.setAttribute('role', 'img')
      this.setAttribute('aria-label', name)
    }

    this.#initials.textContent = this.#initialsOf(this.getAttribute('name'))
    this.#syncFallback()
  }

  #syncFallback(): void {
    const hasSlotted = this.#slot.assignedNodes({ flatten: true }).length > 0
    this.#initials.style.display = hasSlotted ? 'none' : ''
  }

  #initialsOf(name: string | null): string {
    if (!name) return ''
    return name
      .trim()
      .split(/\s+/)
      .filter((s) => s.length > 0)
      .slice(0, 2)
      .map((s) => s[0]!.toUpperCase())
      .join('')
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-avatar')) {
  customElements.define('convey-avatar', ConveyAvatarElement)
}
