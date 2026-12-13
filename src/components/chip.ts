import { ConveyStatefulElement } from '../stateful.js'
import { ConveyState, acceptsAct } from '../state.js'
import { applyStateMotion, type ConveyStateMotionHandle } from '../state-motion.js'
import { EVOLVED_CHECK_GLYPH, EVOLVED_GLYPH_SIZE, EVOLVED_LOCK_GLYPH, setInert } from '../evolved.js'
import { meaningTiming } from '../input-support.js'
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
 * - `state` / `labels` — the nine states (convey's chip). The chip renders the state it is handed and is
 *   never disabled. `selected` (the state) fills it with `OnSurface` (convey's default Mono tone) and grows a
 *   tick in; the `selected` attribute keeps its own look. `blocked` leans the pill and shows a lock; pressing the
 *   chip or its remove target then does not fire `convey-click`/`convey-remove`: it refuses (`convey-refuse`,
 *   one shake, `labels.blocked` said). `yielding` compresses it and fills it in place, and presses do nothing.
 *   `refused` shakes once. `residue` collapses the pill sideways and puts an Undo button in its place, labelled
 *   `labels.residue` (default `Undo`); it fires `convey-undo`. The lean, squeeze, shake and fill are on the
 *   pill, not the touch target, so the hit area stays put. The reason is `aria-description` on the chip.
 *
 * Corners follow the system's corner family (`<convey-system shape>`): the chip and its remove
 * target take the family's control shape.
 *
 * Slots: default (the label), `leading` (optional icon/avatar before the label).
 */
export class ConveyChipElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'selected', 'clickable', 'removable', 'outline-color', 'outline-width', 'min-touch-target']
  }

  #chip!: HTMLElement
  #target!: HTMLElement
  #labelSlot!: HTMLSlotElement
  #collapseBox!: HTMLElement
  #fill!: HTMLElement
  #check!: HTMLElement
  #lock!: HTMLElement
  #undo!: HTMLButtonElement
  #removeButton: HTMLElement | null = null
  #motion: ConveyStateMotionHandle | undefined
  #pressed = false

  /** The chip's own states are drawn on the pill (see `motion`), so the host plays none of them. */
  static get stylesheet(): string {
    return `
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
        /* The states (convey's chip): the pill is the thing that leans, squeezes, shakes and fills. */
        .collapse { display: inline-flex; }
        .chip { position: relative; }
        .pillbox { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; }
        .pillfill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; pointer-events: none; }
        .glyph {
          display: inline-flex; flex: none; overflow: hidden; width: 0; height: ${EVOLVED_GLYPH_SIZE};
          margin-inline-end: calc(-1 * ${ConveySize.XSmall});
        }
        .glyph svg { flex: none; width: ${EVOLVED_GLYPH_SIZE}; height: ${EVOLVED_GLYPH_SIZE}; }
        .undo {
          box-sizing: border-box; min-width: ${ConveySize.Component.MinTouchTarget}; min-height: ${ConveySize.Component.MinTouchTarget};
          padding: ${ConveySize.Small}; border: none; background: transparent; cursor: pointer;
          font: inherit; font-weight: 500; text-decoration: underline; color: ${ConveyColorVar.OnSurface};
        }
        .undo:active { transform: scale(0.94); }
        .undo[hidden] { display: none; }
      .body { display: contents; }
      .fillbox, .ring { display: none; }
    `
  }

  static get bodyTemplate(): string {
    return `
      <div class="target" part="target">
        <div class="collapse" part="collapse">
          <div class="chip" part="chip" tabindex="-1">
            <span class="pillbox" aria-hidden="true"><span class="pillfill" part="pill-fill"></span></span>
            <span class="glyph" part="check" aria-hidden="true">${EVOLVED_CHECK_GLYPH}</span>
            <span class="glyph" part="lock" aria-hidden="true">${EVOLVED_LOCK_GLYPH}</span>
            <slot name="leading"></slot>
            <slot></slot>
          </div>
        </div>
        <button class="undo" part="undo" type="button" hidden></button>
      </div>
    `
  }

  constructor() {
    super()
    const shadow = this.shadowRoot!
    this.#chip = shadow.querySelector('.chip')!
    this.#collapseBox = shadow.querySelector('.collapse')!
    this.#fill = shadow.querySelector('.pillfill')!
    ;[this.#check, this.#lock] = Array.from(shadow.querySelectorAll<HTMLElement>('.glyph')) as [HTMLElement, HTMLElement]
    this.#undo = shadow.querySelector('.undo')!
    this.#undo.addEventListener('click', () => this.dispatchEvent(new CustomEvent('convey-undo')))
    this.#target = shadow.querySelector('.target')!
    this.#labelSlot = shadow.querySelector('slot:not([name])')!
    this.#labelSlot.addEventListener('slotchange', () => this.#labelRemoveButton())
    // On the touch-target box, so a tap on the room around the chip counts, as it does in convey.
    this.#target.addEventListener('click', (e) => {
      if (e.target === this.#undo) return
      if (e.target === this.#chip || e.target === this.#target || e.target === this.#collapseBox || !this.#isInsideControl(e)) this.#click()
    })
    this.#chip.addEventListener('keydown', (e) => {
      if (e.target !== this.#chip) return
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        this.#click()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.hasAttribute('removable')) {
        e.preventDefault()
        this.#remove()
      }
    })
  }

  connectedCallback(): void {
    this.#syncOutline()
    this.#applyColors(false)
    this.#syncClickable()
    this.#syncRemovable()
    this.#syncGlyphs(false)
    this.#syncResidue(false)
    this.#motion = applyStateMotion(this.#chip, this.#ownMotionState(), {
      lean: 8,
      fill: this.#fill,
      fillColor: 'color-mix(in srgb, currentColor 18%, transparent)',
      grammar: () => grammarOf(this),
    })
    super.connectedCallback()
  }

  disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#motion?.destroy()
    this.#motion = undefined
    this.#pressed = false
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#chip
  }

  /** The host stays put: the lean, squeeze, shake and fill are drawn on the pill (see `#motion`). */
  protected override motionStateFor(): ConveyState {
    return ConveyState.Rest
  }

  protected override setPressing(on: boolean): void {
    super.setPressing(on)
    this.#pressed = on && acceptsAct(this.state) && (this.hasAttribute('clickable') || this.hasAttribute('removable'))
    this.#motion?.update(this.#ownMotionState())
  }

  protected override stateChanged(state: ConveyState, previous: ConveyState): void {
    if (!this.isConnected || this.#motion === undefined) return
    if (!acceptsAct(state)) this.#pressed = false
    const animate = state !== previous
    this.#motion.update(this.#ownMotionState())
    this.#applyColors(animate)
    this.#syncClickable()
    this.#syncGlyphs(animate)
    this.#syncResidue(animate)
  }

  protected override labelsChanged(): void {
    if (this.#motion !== undefined) this.#syncResidue(false)
  }

  #ownMotionState(): ConveyState {
    const state = this.state
    return this.#pressed && state !== ConveyState.Pressed ? ConveyState.Pressed : state
  }

  attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.isConnected) return
    if (name === 'state' || name === 'labels') return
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
    // The state `selected` wears convey's default (Mono) tone: OnSurface with Surface on it. The flag keeps the older look.
    const toned = this.state === ConveyState.Selected
    const selected = this.hasAttribute('selected')
    const background = toned ? ConveyColorVar.OnSurface : selected ? ConveyColorVar.SecondaryContainer : ConveyColorVar.SurfaceContainerHigh
    const content = toned ? ConveyColorVar.Surface : selected ? ConveyColorVar.OnSecondaryContainer : ConveyColorVar.OnSurfaceVariant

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

  /** Whether a press does its act now: `blocked` refuses (and says why), anything that does not take the act is ignored. */
  #accepts(): boolean {
    if (this.state === ConveyState.Blocked) {
      this.handlePress()
      return false
    }
    return this.acceptsAct
  }

  #click(): void {
    if (this.hasAttribute('clickable') && this.#accepts()) this.dispatchEvent(new CustomEvent('convey-click'))
  }

  #remove(): void {
    if (this.#accepts()) this.dispatchEvent(new CustomEvent('convey-remove'))
  }

  #syncClickable(): void {
    if (!this.hasAttribute('clickable')) {
      for (const a of ['role', 'tabindex', 'aria-pressed']) this.#chip.removeAttribute(a)
      this.#chip.setAttribute('tabindex', '-1')
      return
    }
    this.#chip.setAttribute('role', 'button')
    this.#chip.setAttribute('tabindex', '0')
    this.#chip.setAttribute('aria-pressed', String(this.hasAttribute('selected') || this.state === ConveyState.Selected))
  }

  /** The tick grows in while `selected`, the lock while `blocked`, each on `morph` (convey's `tick` and `lock`). */
  #syncGlyphs(animate: boolean): void {
    const open = (el: HTMLElement, on: boolean): void => {
      animateChange(
        el,
        ['width', 'marginInlineEnd'],
        () => {
          el.style.width = on ? EVOLVED_GLYPH_SIZE : '0px'
          el.style.marginInlineEnd = on ? '0px' : `calc(-1 * ${ConveySize.XSmall})`
        },
        { ...meaningTiming(this, 'morph'), animate },
      )
    }
    open(this.#check, this.state === ConveyState.Selected)
    open(this.#lock, this.state === ConveyState.Blocked)
  }

  /**
   * `residue`: the pill collapses sideways to nothing (`dismiss`) and the Undo button takes its place,
   * labelled `labels.residue` (default `Undo`). The collapsed pill is `inert`: it leaves the tab order.
   */
  #syncResidue(animate: boolean): void {
    const residue = this.state === ConveyState.Residue
    const box = this.#collapseBox
    const wasResidue = this.#undo.hidden === false
    this.#undo.textContent = this.labels.residue?.trim() ? this.labels.residue : 'Undo'
    const anim = animateChange(
      box,
      ['width', 'opacity'],
      () => {
        box.style.overflow = 'hidden'
        box.style.width = residue ? '0px' : ''
        box.style.opacity = residue ? '0' : ''
        setInert(box, residue)
      },
      { ...meaningTiming(this, 'dismiss'), animate },
    )
    const release = (): void => {
      if (this.state !== ConveyState.Residue) box.style.overflow = ''
    }
    if (anim === undefined) release()
    else void anim.finished.then(release, release)
    this.#undo.hidden = !residue
    if (residue && !wasResidue && animate) {
      const { duration, easing } = meaningTiming(this, 'reveal')
      this.#undo.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration, easing })
    }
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
      this.#remove()
    })
    this.#chip.appendChild(button)
    this.#removeButton = button
    this.#labelRemoveButton()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-chip')) {
  customElements.define('convey-chip', ConveyChipElement)
}
