import { ConveyElementBase } from './base.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyMorphController } from './morph.js'
import { attachFocusRing } from './state-motion.js'
import { animateChange, safeAnimate, toCss, type SpringSpec } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, parseShape, type ConveyShapeToken } from './tokens/shape.js'
import { ConveySize } from './tokens/size.js'
import { meaningTiming, focusRingCss } from './input-support.js'
import { conveyLength, conveyShortSideShape } from './nav-support.js'

/**
 * A single action inside an expanded `<convey-fab>` (convey's `ConveyFabAction`). `label` is what the
 * action does (a verb phrase, short); `icon` an optional glyph (text) or a node that is cloned; `onClick`
 * is called when the person selects it. The FAB closes afterwards.
 */
export interface ConveyFabAction {
  readonly label: string
  readonly icon?: string | Node | null
  readonly onClick?: (() => void) | undefined
}

/**
 * An action written in markup inside a `<convey-fab>`:
 * `<convey-fab-action label="New note" icon="✎"></convey-fab-action>`. It draws nothing itself: the FAB reads
 * it. `label` is required; `icon` is text (a glyph or a short word), never markup.
 */
export class ConveyFabActionElement extends ConveyElementBase {
  connectedCallback(): void {
    this.style.display = 'none'
  }

  get label(): string {
    return this.getAttribute('label') ?? (this.textContent ?? '').trim()
  }

  get icon(): string | null {
    return this.getAttribute('icon')
  }
}

/** The spring the FAB's colour moves on (convey's `spring(stiffness = 380f, dampingRatio = 0.82f)`). */
export const FAB_COLOR_SPRING: SpringSpec = Object.freeze({ kind: 'spring', stiffness: 380, dampingRatio: 0.82 })

/** The actions fade in after the surface has started to grow: 200 ms, after 150 ms (convey's tween). */
export const FAB_ACTIONS_IN = Object.freeze({ duration: 200, delay: 150, easing: 'cubic-bezier(0, 0, 0.2, 1)' })

const PLUS =
  '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M12 5V19M5 12H19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'

/**
 * The morphing FAB: the web port of convey's `ConveyFab`, the Manifesto's canonical example of one element
 * across states. "A FAB expanding into a menu doesn't just look alive: it shows you what just happened and
 * where to go next." It is not a FAB that spawns a bottom sheet. It IS the bottom sheet: when expanded, its
 * own bounds grow to contain the actions, so the person never loses track of where they were.
 *
 * ```html
 * <convey-fab label="Create" auto>
 *   <convey-fab-action label="New note" icon="✎"></convey-fab-action>
 *   <convey-fab-action label="New folder" icon="▤"></convey-fab-action>
 *   <convey-fab-action label="Import file" icon="↥"></convey-fab-action>
 * </convey-fab>
 * ```
 *
 * - Collapsed: a circle of `collapsed-size` (56px) showing the collapsed icon (the `icon` slot, default a plus).
 * - Expanded: `expanded-shape` (extra-large corners), `expanded-width` (240px) wide and, by default, as tall as
 *   the actions need and never under the collapsed size (no action is clipped; that height is not animated);
 *   with `expanded-height` it grows to that height instead. The surface, its shape and the icon move on `morph`;
 *   the actions fade in after the surface has started to grow (200 ms after 150 ms) and are gone at once on
 *   collapse. The icon turns a quarter-eighth (45 degrees) as it gives way, so the plus reads as a cross.
 * - Shapes go through `ConveyMorphController`: radii interpolate, a radius against a clip-path cuts. Like convey's
 *   FAB the shapes are the ones you give (`Circle` and `ExtraLarge`), not the page's corner family.
 *
 * It is controlled, like `<convey-stepper>`: pressing the surface (or choosing an action) fires `convey-toggle`
 * (`detail: { expanded }`, the value it is asking for) and the page sets `expanded`; with `auto` the element does
 * that itself. Choosing an action fires `convey-action` (`detail: { index, label }`), calls its `onClick` if it has
 * one, then asks to close.
 *
 * Attributes: `expanded`, `label` (the button's accessible name and the menu's, default "Actions"), `auto`,
 * `color` and `content-color` (any CSS colour; default `primary` and `onPrimary`), `collapsed-size`, `expanded-width`,
 * `expanded-height` (a number is px, or any CSS length), `collapsed-shape`, `expanded-shape` (a shape name or radius,
 * `parseShape`). Properties: `expanded`, `actions` (a list of `ConveyFabAction`, which replaces the markup ones).
 * Slot: `icon`, the collapsed icon.
 *
 * Semantics: the surface is a `<button>` with `aria-haspopup="menu"` and `aria-expanded`; expanded, the actions are a
 * `role="menu"` of `role="menuitem"` buttons (named by their labels). ArrowDown and ArrowUp move between them (and
 * wrap), Home and End go to the ends, Enter and Space choose, and Escape closes and returns focus to the surface.
 * Opening from the keyboard puts focus on the first action. Never `disabled`. Reduced motion lands every change at once.
 */
export class ConveyFabElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return [
      'expanded', 'label', 'color', 'content-color', 'collapsed-size', 'expanded-width', 'expanded-height',
      'collapsed-shape', 'expanded-shape',
    ]
  }

  #surface: HTMLElement
  #toggle: HTMLButtonElement
  #iconWrap: HTMLElement
  #menu: HTMLElement
  #actions: readonly ConveyFabAction[] | undefined
  #morph: ConveyMorphController | undefined
  #morphGrammar: unknown
  #shape: ConveyShapeToken | undefined
  #drawn: boolean | undefined
  #started = false
  #detachRing: (() => void) | undefined
  #observer: MutationObserver | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; position: relative; vertical-align: top; }
        :host([hidden]) { display: none; }
        .surface {
          position: relative; box-sizing: border-box; overflow: hidden;
          background-color: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary};
          width: ${ConveySize.Component.Fab}; height: ${ConveySize.Component.Fab};
        }
        .toggle {
          position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; border-radius: inherit;
          background: none; color: inherit; font: inherit; cursor: pointer; display: grid; place-items: center;
          -webkit-tap-highlight-color: transparent;
        }
        .toggle:focus { outline: none; }
        .icon { display: grid; place-items: center; width: 24px; height: 24px; pointer-events: none; }
        .menu {
          position: relative; display: flex; flex-direction: column; justify-content: center; width: 100%; min-height: inherit;
          pointer-events: none;
        }
        .menu[hidden] { display: none; }
        .item {
          pointer-events: auto; box-sizing: border-box; display: flex; align-items: center; gap: ${ConveySize.Medium};
          width: 100%; margin: 0; padding: ${ConveySize.Small} ${ConveySize.Medium}; border: 0; background: none;
          color: inherit; font: inherit; text-align: start; cursor: pointer; -webkit-tap-highlight-color: transparent;
        }
        .item + .item { border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent); }
        .item:focus { outline: none; }
        .item:focus-visible { outline: 3px solid currentColor; outline-offset: -3px; }
        .glyph { flex: none; display: grid; place-items: center; width: ${ConveySize.Component.IconMedium}; height: ${ConveySize.Component.IconMedium}; }
        ${focusRingCss('currentColor')}
        .focusring { z-index: 1; }
      </style>
      <div class="surface" part="surface">
        <button class="toggle" part="toggle" type="button" aria-haspopup="menu" aria-expanded="false">
          <span class="icon" part="icon" aria-hidden="true"><slot name="icon">${PLUS}</slot></span>
        </button>
        <div class="menu" part="menu" role="menu" hidden></div>
        <span class="focusring" part="ring" aria-hidden="true"></span>
      </div>`
    this.#surface = shadow.querySelector('.surface')!
    this.#toggle = shadow.querySelector('.toggle')!
    this.#iconWrap = shadow.querySelector('.icon')!
    this.#menu = shadow.querySelector('.menu')!
    this.#toggle.addEventListener('click', () => this.#request())
    this.#toggle.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.expanded) {
        e.preventDefault()
        this.#request()
      }
    })
    this.#menu.addEventListener('keydown', (e) => this.#onMenuKey(e))
  }

  // -- Public surface -----------------------------------------------------------------------------

  /** Whether the FAB is its expanded form (the `expanded` attribute). */
  get expanded(): boolean {
    return this.hasAttribute('expanded')
  }

  set expanded(on: boolean) {
    this.toggleAttribute('expanded', on)
  }

  /** The actions: the `actions` property if set, else the `<convey-fab-action>` children. */
  get actions(): readonly ConveyFabAction[] {
    if (this.#actions) return this.#actions
    return Array.from(this.children)
      .filter((c) => c.localName === 'convey-fab-action')
      .map((a) => ({ label: a.getAttribute('label') ?? (a.textContent ?? '').trim(), icon: a.getAttribute('icon') }))
  }

  set actions(next: readonly ConveyFabAction[] | undefined) {
    this.#actions = next
    if (this.#started) this.#renderActions()
  }

  // -- Lifecycle ----------------------------------------------------------------------------------

  connectedCallback(): void {
    upgradeProperties(this, ['expanded', 'actions'])
    this.#detachRing = attachFocusRing(this.#toggle, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#started = true
    this.#drawn = undefined
    this.#renderActions()
    this.#apply(false)
    this.#observer = new MutationObserver(() => {
      if (this.#started) this.#renderActions()
    })
    this.#observer.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['label', 'icon'] })
  }

  disconnectedCallback(): void {
    this.#observer?.disconnect()
    this.#observer = undefined
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#started = false
  }

  attributeChangedCallback(name: string): void {
    if (!this.#started) return
    this.#apply(true, name)
  }

  // -- Internals ----------------------------------------------------------------------------------

  get #label(): string {
    return this.getAttribute('label') ?? 'Actions'
  }

  #items(): HTMLButtonElement[] {
    return Array.from(this.#menu.querySelectorAll<HTMLButtonElement>('.item'))
  }

  /** Builds one `menuitem` button per action. */
  #renderActions(): void {
    const actions = this.actions
    const items = this.#items()
    while (items.length > actions.length) items.pop()!.remove()
    while (items.length < actions.length) {
      const i = items.length
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'item'
      button.setAttribute('part', 'item')
      button.setAttribute('role', 'menuitem')
      button.tabIndex = -1
      button.innerHTML = '<span class="glyph" aria-hidden="true"></span><span class="text"></span>'
      button.addEventListener('click', () => this.#choose(i))
      this.#menu.appendChild(button)
      items.push(button)
    }
    actions.forEach((action, i) => {
      const button = items[i]!
      const glyph = button.querySelector<HTMLElement>('.glyph')!
      glyph.replaceChildren()
      if (action.icon instanceof Node) glyph.appendChild(action.icon.cloneNode(true))
      else if (typeof action.icon === 'string') glyph.textContent = action.icon
      glyph.hidden = action.icon === undefined || action.icon === null || action.icon === ''
      button.querySelector('.text')!.textContent = action.label
    })
    this.#menu.setAttribute('aria-label', this.#label)
  }

  /** Asks the page to toggle (or does, with `auto`). */
  #request(): void {
    const next = !this.expanded
    this.dispatchEvent(new CustomEvent('convey-toggle', { detail: { expanded: next }, bubbles: true, composed: true }))
    if (this.hasAttribute('auto')) this.expanded = next
  }

  #choose(index: number): void {
    const action = this.actions[index]
    if (!action) return
    this.dispatchEvent(
      new CustomEvent('convey-action', { detail: { index, label: action.label }, bubbles: true, composed: true }),
    )
    action.onClick?.()
    // The FAB closes automatically: choosing an action is the end of the menu.
    this.#request()
  }

  #onMenuKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const items = this.#items()
    const at = items.findIndex((b) => b === e.target || b.contains(e.target as Node))
    let next: number
    switch (e.key) {
      case 'ArrowDown':
        next = at < 0 ? 0 : (at + 1) % items.length
        break
      case 'ArrowUp':
        next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      case 'Escape':
        e.preventDefault()
        this.#request()
        return
      default:
        return
    }
    e.preventDefault()
    items[next]?.focus()
  }

  /** The shape controller, made again when the grammar it was made with has been replaced. */
  #shapeController(): ConveyMorphController {
    const grammar = grammarOf(this)
    if (this.#morph === undefined || this.#morphGrammar !== grammar) {
      this.#morph = new ConveyMorphController(this.#surface, grammar)
      this.#morphGrammar = grammar
      // A new controller knows no shape yet: its first morph cuts to it, which re-seeds without a visible move.
      if (this.#shape) this.#morph.morphTo({ shape: this.#shape })
    }
    return this.#morph
  }

  /** Brings the size, the shape, the colour, the icon and the actions in line with the attributes. */
  #apply(animate: boolean, changed?: string): void {
    const expanded = this.expanded
    const surface = this.#surface
    const flipped = this.#drawn !== undefined && this.#drawn !== expanded
    const collapsedSize = conveyLength(this.getAttribute('collapsed-size'), ConveySize.Component.Fab)
    const expandedWidth = conveyLength(this.getAttribute('expanded-width'), '15rem')
    const heightRaw = this.getAttribute('expanded-height')
    const expandedHeight = heightRaw === null ? undefined : conveyLength(heightRaw, '')
    const hasHeight = expandedHeight !== undefined && expandedHeight !== ''
    const morph = meaningTiming(this, 'morph')
    const color = this.getAttribute('color') ?? ConveyColorVar.Primary
    const contentColor = this.getAttribute('content-color') ?? ConveyColorVar.OnPrimary

    this.#toggle.setAttribute('aria-expanded', String(expanded))
    this.#toggle.setAttribute('aria-label', this.#label)
    this.#menu.setAttribute('aria-label', this.#label)

    // Size: width always moves on `morph`; an unspecified expanded height sizes to the actions and is not animated.
    const props = hasHeight ? ['width', 'height'] : ['width']
    animateChange(
      surface,
      props,
      () => {
        surface.style.width = expanded ? expandedWidth : collapsedSize
        if (expanded && !hasHeight) {
          surface.style.height = 'auto'
          surface.style.minHeight = collapsedSize
        } else {
          surface.style.height = expanded && hasHeight ? expandedHeight! : collapsedSize
          surface.style.minHeight = ''
        }
      },
      { ...morph, animate: animate && (flipped || changed !== undefined) },
    )

    // Shape: the collapsed and the expanded one, morphed.
    // A percent radius is a share of the short side, as Compose's rounded shapes are (a circle is a stadium on a wide box).
    const wanted =
      (expanded ? parseShape(this.getAttribute('expanded-shape') ?? '') : parseShape(this.getAttribute('collapsed-shape') ?? '')) ??
      (expanded ? ConveyShape.ExtraLarge : ConveyShape.Circle)
    const shape = conveyShortSideShape(wanted, expanded && !hasHeight ? collapsedSize : expanded ? expandedHeight! : collapsedSize)
    if (this.#shape?.name !== wanted.name || this.#shape?.borderRadius !== shape.borderRadius) {
      this.#shape = shape
      this.#shapeController().morphTo({ shape })
    }

    // Colour: its own spring, as convey's, so a change of colour is not a morph's ceremony.
    const { durationMs, easing } = toCss(FAB_COLOR_SPRING)
    animateChange(
      surface,
      ['backgroundColor', 'color'],
      () => {
        surface.style.backgroundColor = color
        surface.style.color = contentColor
      },
      { duration: durationMs, easing, animate: animate && (changed === 'color' || changed === 'content-color') },
    )

    // The icon turns and gives way; the menu appears (after the surface has started to grow) or goes at once.
    animateChange(
      this.#iconWrap,
      ['rotate', 'opacity'],
      () => {
        this.#iconWrap.style.rotate = expanded ? '45deg' : '0deg'
        this.#iconWrap.style.opacity = expanded ? '0' : '1'
      },
      { ...morph, animate: animate && flipped },
    )

    if (flipped || this.#drawn === undefined) {
      const focusInMenu = this.shadowRoot!.activeElement !== null && this.#menu.contains(this.shadowRoot!.activeElement)
      const focusOnToggle = this.shadowRoot!.activeElement === this.#toggle
      if (!expanded && focusInMenu) this.#toggle.focus()
      this.#menu.hidden = !expanded
      if (expanded && animate && flipped) {
        safeAnimate(this.#menu, [{ opacity: 0 }, { opacity: 1 }], { ...FAB_ACTIONS_IN, fill: 'backwards' })
        if (focusOnToggle) this.#items()[0]?.focus()
      }
    }
    this.#drawn = expanded
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-fab-action')) customElements.define('convey-fab-action', ConveyFabActionElement)
  if (!customElements.get('convey-fab')) customElements.define('convey-fab', ConveyFabElement)
}
