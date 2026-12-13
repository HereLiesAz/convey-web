import { ConveyStatefulElement } from '../stateful.js'
import { ConveyState } from '../state.js'
import { meaningTiming } from '../input-support.js'
import { animateChange } from '../tokens/motion.js'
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
 * - `state` / `labels` — the nine states, drawn on the avatar (convey's avatar): `selected` inverts it to `OnSurface`
 *   with `Surface` initials (convey's default Mono tone; an explicit `background-color`/`content-color` still wins),
 *   `yielding` compresses it, `refused` shakes it, `blocked` leans it, `settled` overshoots once. The avatar is not
 *   pressable. The state's words are `aria-description`; `aria-label` stays the name.
 */
export class ConveyAvatarElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'name', 'size', 'background-color', 'content-color']
  }

  #circle!: HTMLElement
  #initials!: HTMLElement
  #slot!: HTMLSlotElement

  static get stylesheet(): string {
    // The avatar has no yield fill (convey's is transparent) and is not focusable.
    return `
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
      .body { display: contents; }
      .fillbox, .ring { display: none; }
    `
  }

  static get bodyTemplate(): string {
    return `
      <div class="circle" part="circle">
        <slot></slot>
        <span class="initials" part="initials" aria-hidden="true"></span>
      </div>
    `
  }

  constructor() {
    super()
    const shadow = this.shadowRoot!
    this.#circle = shadow.querySelector('.circle')!
    this.#initials = shadow.querySelector('.initials')!
    this.#slot = shadow.querySelector('slot')!
    this.#slot.addEventListener('slotchange', () => this.#syncFallback())
  }

  connectedCallback(): void {
    this.#render(false)
    super.connectedCallback()
  }

  /** An avatar is not pressable. */
  protected override setPressing(): void {}

  protected override stateChanged(state: ConveyState, previous: ConveyState): void {
    if (this.isConnected && state !== previous) this.#render(true)
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (this.isConnected && name !== 'state' && name !== 'labels' && name !== 'lean') this.#render(false)
  }

  #render(animate: boolean): void {
    const size = this.getAttribute('size') ?? ConveySize.Component.IconXLarge
    // `selected` inverts the avatar to the Mono tone; a colour you pass still wins, as convey's explicit colour does.
    const toned = this.state === ConveyState.Selected
    const background = this.getAttribute('background-color') ?? (toned ? ConveyColorVar.OnSurface : ConveyColorVar.SecondaryContainer)
    const content = this.getAttribute('content-color') ?? (toned ? ConveyColorVar.Surface : ConveyColorVar.OnSecondaryContainer)

    this.#circle.style.width = size
    this.#circle.style.height = size
    animateChange(
      this.#circle,
      ['backgroundColor'],
      () => (this.#circle.style.backgroundColor = background),
      { ...meaningTiming(this, 'morph'), animate },
    )
    animateChange(this.#initials, ['color'], () => (this.#initials.style.color = content), { ...meaningTiming(this, 'morph'), animate })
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
