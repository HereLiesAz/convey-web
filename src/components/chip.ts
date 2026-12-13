import { ConveyElementBase } from '../base.js'
import { animateChange, toCss } from '../tokens/motion.js'
import { ConveyColorVar } from '../tokens/color.js'
import { ConveyShape, followShape } from '../tokens/shape.js'
import { ConveySize } from '../tokens/size.js'
import { grammarOf } from '../system.js'

/**
 * A compact, selectable tag — the web port of convey's `ConveyChip`. Selected/unselected is
 * a morph (background and content color), the same "the element IS its state" principle
 * rather than a swapped background image.
 *
 * ```html
 * <convey-chip selected>
 *   <span slot="leading">🏷️</span>
 *   Draft
 * </convey-chip>
 * ```
 *
 * Attributes:
 * - `selected` — presence toggles the morph between selected/unselected colors.
 * - `clickable` — presence makes the chip body a focusable `role="button"` that dispatches a
 *   `convey-click` event on click/Enter/Space, exposing `selected` as `aria-pressed`. Only keys
 *   pressed on the chip itself count: typing in, or pressing Enter on, anything nested inside
 *   it (the remove button, a slotted control) is left alone. Added or removed live.
 * - `removable` — presence shows a trailing "×" that dispatches a `convey-remove` event, not
 *   wired to any particular removal mechanism itself — a single chip doesn't know whether its
 *   removal should be reversible; listen for `convey-remove` and decide that yourself. Delete
 *   or Backspace on a focused clickable chip does the same. Added or removed live.
 *
 * - `outline-color` / `outline-width` — an outline (default width `1px`) drawn on the VISIBLE chip,
 *   inside its corners, taking no room; convey's `ConveyChip(outline = BorderStroke(...))`. A border
 *   you put on the element itself rings the touch-target box instead. Unset draws none. Also the
 *   custom properties `--convey-chip-outline-color` and `--convey-chip-outline-width`.
 * - `min-touch-target` — the least width and height of an interactive (`clickable` or `removable`)
 *   chip, centring the visible chip in it: a CSS length, default `3rem` (48dp, convey's
 *   `MinTouchTarget`); `none` sizes it by its content alone.
 *
 * Corners follow the system's corner family (`<convey-system shape>`): the chip and its remove
 * target take the family's control shape.
 *
 * Slots: default (the label), `leading` (optional icon/avatar before the label).
 */
export class ConveyChipElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['selected', 'clickable', 'removable', 'outline-color', 'outline-width', 'min-touch-target']
  }

  #chip!: HTMLElement
  #target!: HTMLElement
  #labelSlot!: HTMLSlotElement
  #removeButton: HTMLElement | null = null

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        .chip {
          display: inline-flex;
          align-items: center;
          gap: ${ConveySize.XSmall};
          box-sizing: border-box;
          height: ${ConveySize.Component.ButtonSmall}; /* 32dp, convey's: 8dp padding around a 16dp line */
          padding: 0 ${ConveySize.Medium};
          ${followShape('control', ConveyShape.Pill.borderRadius!)}
          cursor: default;
          user-select: none;
          /* The outline is drawn on the visible chip, inside its own corners, and takes no room. */
          box-shadow: inset 0 0 0 var(--convey-chip-outline-width, 1px) var(--convey-chip-outline-color, transparent);
        }
        /* An interactive chip is at least 48dp (3rem) tall and wide, the visible chip centred in it. */
        :host([clickable]) .target, :host([removable]) .target {
          display: flex;
          align-items: center;
          justify-content: center;
          min-width: var(--convey-chip-min-touch-target, ${ConveySize.Component.MinTouchTarget});
          min-height: var(--convey-chip-min-touch-target, ${ConveySize.Component.MinTouchTarget});
        }
        :host([clickable]) .chip { cursor: pointer; }
        .remove {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: ${ConveySize.Component.IconSmall};
          height: ${ConveySize.Component.IconSmall};
          ${followShape('control', '50%')}
          border: none;
          background: transparent;
          font: inherit;
          cursor: pointer;
          padding: 0;
        }
        .remove:active { transform: scale(0.85); }
      </style>
      <div class="target" part="target">
        <div class="chip" part="chip" tabindex="-1">
          <slot name="leading"></slot>
          <slot></slot>
        </div>
      </div>
    `
    this.#chip = shadow.querySelector('.chip')!
    this.#target = shadow.querySelector('.target')!
    this.#labelSlot = shadow.querySelector('slot:not([name])')!
    this.#labelSlot.addEventListener('slotchange', () => this.#labelRemoveButton())
    // On the touch-target box, so a tap on the room around the chip counts, as it does in convey.
    this.#target.addEventListener('click', (e) => {
      if (e.target === this.#chip || e.target === this.#target || !this.#isInsideControl(e)) this.#click()
    })
    this.#chip.addEventListener('keydown', (e) => {
      if (e.target !== this.#chip) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#click()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.hasAttribute('removable')) {
        e.preventDefault()
        this.dispatchEvent(new CustomEvent('convey-remove'))
      }
    })
  }

  connectedCallback(): void {
    this.#syncOutline()
    this.#applyColors(false)
    this.#syncClickable()
    this.#syncRemovable()
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'selected') {
      this.#applyColors(true)
      this.#syncClickable()
    } else if (name === 'clickable') this.#syncClickable()
    else if (name === 'removable') this.#syncRemovable()
    else this.#syncOutline()
  }

  /**
   * The outline and the touch target are CSS custom properties on the visible chip and the
   * touch-target box, so a stylesheet can set them too (`--convey-chip-outline-color`,
   * `--convey-chip-outline-width`, `--convey-chip-min-touch-target`).
   */
  #syncOutline(): void {
    const put = (el: HTMLElement, name: string, value: string | null) =>
      value === null || value.trim() === '' ? el.style.removeProperty(name) : el.style.setProperty(name, value.trim())
    put(this.#chip, '--convey-chip-outline-color', this.getAttribute('outline-color'))
    put(this.#chip, '--convey-chip-outline-width', this.getAttribute('outline-width'))
    const target = this.getAttribute('min-touch-target')
    put(this.#target, '--convey-chip-min-touch-target', target?.trim() === 'none' ? '0px' : target)
  }

  #applyColors(animate: boolean): void {
    const selected = this.hasAttribute('selected')
    const background = selected ? ConveyColorVar.SecondaryContainer : ConveyColorVar.SurfaceContainerHigh
    const content = selected ? ConveyColorVar.OnSecondaryContainer : ConveyColorVar.OnSurfaceVariant

    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    animateChange(
      this.#chip,
      ['backgroundColor', 'color'],
      () => {
        this.#chip.style.backgroundColor = background
        this.#chip.style.color = content
      },
      { duration: durationMs, easing, animate },
    )
  }

  /** True when the click began inside the remove button, which owns its own event. */
  #isInsideControl(e: Event): boolean {
    return this.#removeButton !== null && e.composedPath().includes(this.#removeButton)
  }

  #click(): void {
    if (this.hasAttribute('clickable')) this.dispatchEvent(new CustomEvent('convey-click'))
  }

  #syncClickable(): void {
    if (!this.hasAttribute('clickable')) {
      for (const a of ['role', 'tabindex', 'aria-pressed']) this.#chip.removeAttribute(a)
      this.#chip.setAttribute('tabindex', '-1')
      return
    }
    this.#chip.setAttribute('role', 'button')
    this.#chip.setAttribute('tabindex', '0')
    this.#chip.setAttribute('aria-pressed', String(this.hasAttribute('selected')))
  }

  #labelRemoveButton(): void {
    const text = this.textContent?.trim()
    this.#removeButton?.setAttribute('aria-label', text ? `Remove ${text}` : 'Remove')
  }

  #syncRemovable(): void {
    if (!this.hasAttribute('removable')) {
      this.#removeButton?.remove()
      this.#removeButton = null
      return
    }
    if (this.#removeButton) return
    const button = document.createElement('button')
    button.className = 'remove'
    button.type = 'button'
    button.textContent = '×'
    button.addEventListener('click', (e) => {
      e.stopPropagation()
      this.dispatchEvent(new CustomEvent('convey-remove'))
    })
    this.#chip.appendChild(button)
    this.#removeButton = button
    this.#labelRemoveButton()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-chip')) {
  customElements.define('convey-chip', ConveyChipElement)
}
