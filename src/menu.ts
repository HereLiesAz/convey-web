import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveySize } from './tokens/size.js'
import { ConveyState, acceptsAct, labelForState, type ConveyLabels } from './state.js'
import { attachFocusRing } from './state-motion.js'
import { animateChange } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import { focusRingCss, meaningTiming } from './input-support.js'
import {
  CONTROL_HEIGHT_CSS,
  MIN_TOUCH_TARGET_PX,
  animateProgress,
  conveyStaggerTerms,
  meaningSpec,
  registerProgress,
  staggerCss,
} from './overlay-support.js'
import type { ConveyJob } from './employment.js'

/** Which way a menu's items rise out of its trigger (convey's `ConveyMenuDirection`). */
export type ConveyMenuDirection = 'up' | 'down'

/**
 * One entry of a menu (convey's `ConveyMenuItem`). Every item carries its own state (and its own labels),
 * because an item is an element, not a row of text: it can be `settled` (just chosen), `blocked` (cannot
 * be chosen yet, and says why), `refused` (was pressed while blocked) or `yielding` (working).
 */
export interface ConveyMenuItem {
  readonly label: string
  readonly state?: ConveyState
  readonly labels?: ConveyLabels
  readonly key?: string
  /** Optional icon drawn before the label (text; the element also takes a `slot="icon"` child). */
  readonly icon?: string
  /** Nested items. An item with children never chooses: pressing it expands or drills. */
  readonly children?: readonly ConveyMenuItem[]
  /** How `children` show (default `expand`). */
  readonly nested?: ConveyMenuNested
}

/** How an item's children show (convey's `ConveyMenuNested`), chosen per item. */
export type ConveyMenuNested = 'expand' | 'drill'

/** A rail unfolds only icons in a column, each with a floating label pill (convey's `ConveyMenuUnfold`). */
export type ConveyMenuUnfold = 'up' | 'down'

/** The menu opens only from a trigger that would accept the act. */
export function conveyMenuCanOpen(state: ConveyState): boolean {
  return acceptsAct(state)
}

/** What a press on the trigger does (convey's `ConveyMenuTriggerAction`). */
export type ConveyMenuTriggerAction = 'toggle' | 'refuse' | 'none'

export function conveyMenuTriggerAction(state: ConveyState): ConveyMenuTriggerAction {
  if (state === ConveyState.Blocked) return 'refuse'
  return acceptsAct(state) ? 'toggle' : 'none'
}

/**
 * Whether a press on the trigger may toggle the menu. A press that is also the popup's outside press has
 * just asked to close it; toggling again would reopen it, so presses within `guardMillis` of an outside
 * dismissal are ignored (convey's `conveyMenuShouldToggle`).
 */
export function conveyMenuShouldToggle(millisSinceOutsideDismiss: number | null | undefined, guardMillis = 400): boolean {
  return millisSinceOutsideDismiss == null || millisSinceOutsideDismiss >= guardMillis
}

/** What a press on an item does (convey's `ConveyMenuItemAction`). */
export type ConveyMenuItemAction = 'choose' | 'refuse' | 'expand' | 'drill' | 'back' | 'none'

export function conveyMenuItemAction(state: ConveyState): ConveyMenuItemAction {
  if (state === ConveyState.Blocked) return 'refuse'
  return acceptsAct(state) ? 'choose' : 'none'
}

/**
 * What pressing a row does: a back row goes up a level; an item with children expands or drills (per
 * `nested`) when it accepts the act; anything else is `conveyMenuItemAction` (convey's `conveyMenuPressAction`).
 */
export function conveyMenuPressAction(item: ConveyMenuItem, back = false): ConveyMenuItemAction {
  if (back) return 'back'
  if ((item.children?.length ?? 0) > 0 && acceptsAct(item.state ?? ConveyState.Rest)) {
    return item.nested === 'drill' ? 'drill' : 'expand'
  }
  return conveyMenuItemAction(item.state ?? ConveyState.Rest)
}

/**
 * The items of the level a drill `stack` is in (each entry the keys down to the drilled item), and the part of
 * the stack that still exists. A chain that no longer matches an item with children ends the walk, so a menu
 * whose items change never shows a level that is not there (convey's `conveyMenuLevel`).
 */
export function conveyMenuLevel(
  items: readonly ConveyMenuItem[],
  stack: readonly (readonly string[])[],
): { level: readonly ConveyMenuItem[]; valid: string[][] } {
  let level = items
  const valid: string[][] = []
  for (const chain of stack) {
    let here = level
    let found: ConveyMenuItem | undefined
    for (const key of chain) {
      found = here.find((i) => (i.key ?? i.label) === key)
      if (!found) break
      here = found.children ?? []
    }
    if (!found || (found.children?.length ?? 0) === 0) break
    level = found.children!
    valid.push([...chain])
  }
  return { level, valid }
}

/** One level up: the stack without its last drill (convey's `conveyMenuBack`). */
export function conveyMenuBack<T>(stack: readonly T[]): T[] {
  return stack.slice(0, -1)
}

/** How far (px) an inline child is indented at `depth`: 16 per level (convey's `conveyMenuIndentDp`). */
export function conveyMenuIndentPx(depth: number): number {
  return 16 * depth
}

/** What a rail shows for an item with no icon: its label's first letter, upper-cased. */
export function conveyMenuRailLetter(label: string): string {
  const first = Array.from(label.trim())[0]
  return first ? first.toUpperCase() : ''
}

/** The glyph at an item's end (convey's `ConveyMenuGlyph`). */
export type ConveyMenuGlyph = 'none' | 'check' | 'lock'

/** A chosen item shows a check; one that cannot be chosen shows a lock. */
export function conveyMenuItemGlyph(state: ConveyState): ConveyMenuGlyph {
  if (state === ConveyState.Settled) return 'check'
  if (state === ConveyState.Blocked || state === ConveyState.Refused) return 'lock'
  return 'none'
}

/** The reason printed under a blocked or refused item's label, or null. */
export function conveyMenuItemReason(item: ConveyMenuItem): string | null {
  const labels = item.labels ?? {}
  if (item.state === ConveyState.Blocked) return labels.blocked ?? null
  if (item.state === ConveyState.Refused) return labels.refused ?? labels.blocked ?? null
  return null
}

/** The item's state description, or null when it has nothing to add to its label. */
export function conveyMenuItemStateDescription(item: ConveyMenuItem): string | null {
  const labels = item.labels ?? {}
  switch (item.state) {
    case ConveyState.Blocked:
      return labels.blocked ?? 'unavailable'
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? 'unavailable'
    case ConveyState.Yielding:
      return labels.yielding ?? 'working'
    case ConveyState.Settled:
      return labels.settled ?? 'done'
    case ConveyState.Selected:
      return labels.selected ?? 'selected'
    default:
      return null
  }
}

/** The trigger's state description: open or closed, or the reason it is blocked, refused or yielding. */
export function conveyMenuTriggerDescription(open: boolean, state: ConveyState, labels: ConveyLabels): string {
  switch (state) {
    case ConveyState.Blocked:
      return labels.blocked ?? 'unavailable'
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? 'unavailable'
    case ConveyState.Yielding:
      return labels.yielding ?? 'working'
    default:
      return open ? 'expanded' : 'collapsed'
  }
}

/** The drawn height (px) of the trigger and of every item: the density's control height, at least the 48 touch floor. */
export function conveyMenuControlHeight(controlHeightPx: number): number {
  return Math.max(controlHeightPx, MIN_TOUCH_TARGET_PX)
}

/**
 * How far (in px) an item sits back toward the trigger at `progress`: `index * 14 + 14` at 0, none at 1,
 * and a little past the spot while a spring overshoots.
 */
export function conveyMenuRiseDp(index: number, progress: number): number {
  return (index * 14 + 14) * (1 - progress)
}

/** A rectangle in px (Compose's `IntRect`). */
export interface ConveyMenuRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/**
 * Where the popup goes: centred on the anchor, `gap` above it (`up`) or below it (`down`), and kept
 * inside the window (convey's `conveyMenuPopupOffset`; integer pixels, halves truncated as Kotlin's `Int` does).
 */
export function conveyMenuPopupOffset(
  anchor: ConveyMenuRect,
  window: { readonly width: number; readonly height: number },
  content: { readonly width: number; readonly height: number },
  direction: ConveyMenuDirection,
  gap: number,
): { x: number; y: number } {
  const clamp = (v: number, max: number): number => Math.min(Math.max(v, 0), Math.max(max, 0))
  const anchorWidth = anchor.right - anchor.left
  const x = clamp(anchor.left + Math.trunc((anchorWidth - content.width) / 2), window.width - content.width)
  const rawY = direction === 'up' ? anchor.top - gap - content.height : anchor.bottom + gap
  const y = clamp(rawY, window.height - content.height)
  return { x, y }
}

/**
 * Where a rail's popup goes: the icon column (the popup's left edge) is centred on the anchor, so the icons stack
 * over the trigger and the labels float out to the side; `gap` above or below it; kept inside the window
 * (convey's `conveyMenuRailPopupOffset`).
 */
export function conveyMenuRailPopupOffset(
  anchor: ConveyMenuRect,
  window: { readonly width: number; readonly height: number },
  content: { readonly width: number; readonly height: number },
  direction: ConveyMenuDirection,
  gap: number,
  iconSize: number,
): { x: number; y: number } {
  const { y } = conveyMenuPopupOffset(anchor, window, content, direction, gap)
  const x = anchor.left + Math.trunc((anchor.right - anchor.left - iconSize) / 2)
  return { x: Math.min(Math.max(x, 0), Math.max(window.width - content.width, 0)), y }
}

const P_KIDS = '--cv-item-kids'
const P_OPEN = '--cv-menu-open'
const P_TRIGGER = '--cv-menu-t'
const P_GLYPH = '--cv-item-glyph'
const GUARD_MILLIS = 400
/** The gap between the trigger and the popup (convey: `ConveySize.Small`). */
const POPUP_GAP_PX = 8

const CHECK = '<path d="M5 12 L10 17 L19 7" />'
const LOCK = '<rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11 V8 A4 4 0 0 1 16 8 V11" />'

/**
 * One entry of a `<convey-menu>`: the web counterpart to convey's `ConveyMenuItem` composed with the row it
 * draws. It is a stateful element of its own (nine states, labels, motion), so a chosen item can be
 * `settled` (a tone fill and a check, with `confirm`'s overshoot), a `blocked` one stays fully alive, leans
 * toward its gate, prints why and refuses when pressed, a `refused` one shakes once, a `yielding` one works.
 *
 * Attributes: `label` (the text; property `labelText`), `key` (identity; default the label), plus the base's `state`, `labels`
 * (`labels.blocked` is the reason a blocked item prints) and `lean` (default 8). A press in a state that
 * accepts the act fires `convey-item-click` (`detail: { key, label }`), which the menu's page answers (by
 * handing the item `settled`, then closing the menu); a press while blocked refuses (one shake,
 * `convey-refuse` with the reason). Semantics: a real `<button role="menuitem">`, never disabled; its
 * `aria-description` is the reason or "done"/"working"/"selected"/"unavailable". At least 48px tall.
 */
export class ConveyMenuItemElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'label', 'key', 'icon', 'nested', 'expanded']
  }

  static get bodyTemplate(): string {
    return `
      <div class="row" part="row">
        <button class="btn" part="button" type="button" role="menuitem" tabindex="-1">
          <span class="icon" part="icon" aria-hidden="true" hidden><slot name="icon"><span class="icontext"></span></slot></span>
          <span class="pill" part="pill">
            <span class="text">
              <span class="label" part="label"></span>
              <span class="reason" part="reason" aria-hidden="true" hidden></span>
            </span>
            <svg class="glyph" part="glyph" viewBox="0 0 24 24" aria-hidden="true"></svg>
            <svg class="chev" part="chevron" viewBox="0 0 12 12" aria-hidden="true" hidden><path d="M4 1.5 L9 6 L4 10.5" /></svg>
          </span>
          <span class="focusring" part="ring" aria-hidden="true"></span>
        </button>
      </div>
      <div class="kids" part="children" role="none"><div class="kidsin"><slot name="kids"></slot></div></div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: block; min-width: 190px; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]), :host([data-nav="off"]) { display: none; }
      .fillbox { display: none; }
      .row {
        --a: ${staggerCss(P_OPEN, '--cv-start', '--cv-span')};
        opacity: clamp(0, var(--a), 1);
        transform: translateY(calc(var(--cv-dir, 1) * (var(--cv-i, 0) * 14px + 14px) * (1 - var(--a)))) scale(calc(0.8 + 0.2 * var(--a)));
      }
      .btn {
        position: relative; display: flex; align-items: center; box-sizing: border-box; width: 100%; margin: 0; border: 0;
        min-height: ${CONTROL_HEIGHT_CSS}; padding: 8px 20px; text-align: start; cursor: pointer; outline: none;
        ${followShape('control', '999px')}
        font: inherit; background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
        -webkit-tap-highlight-color: transparent;
      }
      :host([state="settled"]) .btn { background: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary}; }
      .icon { flex: none; display: grid; place-items: center; width: ${ConveySize.Component.IconMedium}; height: ${ConveySize.Component.IconMedium}; margin-inline-end: 8px; }
      .icon[hidden] { display: none; }
      .icon svg { width: 100%; height: 100%; }
      :host([data-has-icon]) .btn { padding-inline-start: 16px; }
      .pill { display: contents; }
      .text { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; }
      .label { font-size: 14px; line-height: 20px; font-weight: 800; letter-spacing: 0.05em; }
      .reason { font-size: 12px; line-height: 16px; font-weight: 600; opacity: 0.78; }
      .reason[hidden] { display: none; }
      .glyph {
        flex: none; height: 16px; width: calc(16px * clamp(0, var(${P_GLYPH}), 1)); overflow: hidden;
        margin-inline-start: calc(20px * clamp(0, var(${P_GLYPH}), 1)); opacity: clamp(0, var(${P_GLYPH}), 1);
        fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round;
      }
      .glyph[data-glyph="lock"] { stroke-width: 2.6; }
      .chev {
        flex: none; width: 12px; height: 12px; margin-inline-start: 12px; fill: none; stroke: currentColor; stroke-width: 1.8;
        stroke-linecap: round; stroke-linejoin: round;
      }
      .chev[hidden] { display: none; }
      .chev[data-kind="expand"] { transform: rotate(calc(90deg + 180deg * clamp(0, var(${P_KIDS}), 1))); }
      /* The children's room is a fraction of their natural height, so unfolding and folding close the list up. */
      .kids { display: none; overflow: clip; overflow-clip-margin: 12px; }
      .kidsin { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; padding-inline-start: ${conveyMenuIndentPx(1)}px; }
      :host([expanded]) .kids, .kids[data-closing] {
        display: block; height: calc(var(--cv-natural, 0px) * clamp(0, var(${P_KIDS}), 1)); opacity: clamp(0, var(${P_KIDS}), 1);
        transform: translateY(calc(-8px * (1 - clamp(0, var(${P_KIDS}), 1))));
      }
      .kids[data-natural="auto"] { height: auto !important; }
      :host([data-up]) .kidsin { flex-direction: column-reverse; }
      :host([data-nav="through"]) .kids { display: block; height: auto; overflow: visible; opacity: 1; transform: none; }
      :host([data-nav="through"]) .kidsin { padding: 0; }
      :host([data-nav="through"]) .row { display: none; }
      ::slotted(convey-menu-item) { min-width: 0; }
      /* A rail: the icon is a circle, the label floats beside it in a pill of the surface shape. */
      :host([data-rail]) { min-width: 0; }
      :host([data-rail]) .btn, :host([data-rail][state="settled"]) .btn {
        width: auto; min-height: 0; padding: 0; gap: 8px; background: transparent; color: ${ConveyColorVar.OnSurface}; border-radius: 0;
      }
      :host([data-rail]) .icon {
        width: ${CONTROL_HEIGHT_CSS}; height: ${CONTROL_HEIGHT_CSS}; margin: 0; box-sizing: border-box;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
        font-size: 14px; font-weight: 800;
      }
      :host([data-rail][state="settled"]) .icon { background: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary}; }
      :host([data-rail]) .icon svg { width: ${ConveySize.Component.IconMedium}; height: ${ConveySize.Component.IconMedium}; }
      :host([data-rail]) .pill {
        display: flex; align-items: center; min-height: ${ConveySize.Component.ButtonMedium}; padding: 4px 8px 4px 16px; box-sizing: border-box;
        ${followShape('surface', '28px')}
        background: ${ConveyColorVar.SurfaceContainerHighest}; color: ${ConveyColorVar.OnSurface};
      }
      :host([data-rail]) .chev { margin-inline-start: 8px; }
      :host([data-rail]) .kidsin { align-items: flex-start; }
      :host([data-rail]) .focusring { inset: 0 auto 0 0; width: ${CONTROL_HEIGHT_CSS}; border-radius: var(--convey-shape-control, 999px); }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #btn: HTMLButtonElement
  #icon: HTMLElement
  #iconText: HTMLElement
  #label: HTMLElement
  #reason: HTMLElement
  #glyph: SVGElement
  #chev: SVGElement
  #kids: HTMLElement
  #stopNatural: (() => void) | undefined
  #detachRing: (() => void) | undefined
  #lastGlyph: ConveyMenuGlyph = 'none'
  #glyphShown: boolean | undefined
  #kidsOpen: boolean | undefined
  #kidsToken = 0
  #started = false

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#btn = root.querySelector('.btn')!
    this.#icon = root.querySelector('.icon')!
    this.#iconText = root.querySelector('.icontext')!
    this.#label = root.querySelector('.label')!
    this.#reason = root.querySelector('.reason')!
    this.#glyph = root.querySelector('.glyph')!
    this.#chev = root.querySelector('.chev')!
    this.#kids = root.querySelector('.kids')!
    registerProgress(P_GLYPH, P_KIDS)
    this.#btn.addEventListener('click', () => {
      const action = conveyMenuPressAction(this.item, this.hasAttribute('data-back'))
      if (action === 'choose') {
        this.dispatchEvent(new CustomEvent('convey-item-click', { detail: { key: this.key, label: this.labelText }, bubbles: true, composed: true }))
      } else if (action === 'refuse') {
        this.handlePress()
      } else if (action === 'expand') {
        this.toggleAttribute('expanded')
      } else if (action === 'drill') {
        this.dispatchEvent(new CustomEvent('convey-menu-drill', { bubbles: true }))
      } else if (action === 'back') {
        this.dispatchEvent(new CustomEvent('convey-menu-back', { bubbles: true }))
      }
    })
    root.querySelector('slot[name="kids"]')!.addEventListener('slotchange', () => {
      if (this.#started) this.#render(false)
    })
    root.querySelector('slot[name="icon"]')!.addEventListener('slotchange', () => {
      if (this.#started) this.#render(false)
    })
  }

  /** The item's text (the `label` attribute, else the element's own text, not its icon's or its children's). */
  get labelText(): string {
    const attr = this.getAttribute('label')
    if (attr !== null) return attr
    let text = ''
    for (const n of Array.from(this.childNodes)) {
      if (n.nodeType === 3) text += n.textContent ?? ''
      else if (n instanceof Element && n.localName !== 'convey-menu-item' && n.getAttribute('slot') !== 'icon') text += n.textContent ?? ''
    }
    return text.trim()
  }

  set labelText(value: string) {
    this.setAttribute('label', value)
  }

  /** Identity (the `key` attribute); the label when absent. Siblings need distinct keys. */
  get key(): string {
    return this.getAttribute('key') ?? this.labelText
  }

  set key(value: string) {
    this.setAttribute('key', value)
  }

  /** The `icon` attribute: text drawn before the label (a glyph or short word). A `slot="icon"` child draws markup. */
  get icon(): string | null {
    return this.getAttribute('icon')
  }

  set icon(value: string | null) {
    if (value === null || value === undefined) this.removeAttribute('icon')
    else this.setAttribute('icon', value)
  }

  /** How the children show: `expand` (default, inline beneath) or `drill` (the list folds to them). */
  get nested(): ConveyMenuNested {
    return this.getAttribute('nested')?.trim().toLowerCase() === 'drill' ? 'drill' : 'expand'
  }

  set nested(value: ConveyMenuNested) {
    this.setAttribute('nested', value)
  }

  /** Whether the children are unfolded inline. Reported at once; the menu clears it after it has fully closed. */
  get expanded(): boolean {
    return this.hasAttribute('expanded')
  }

  set expanded(on: boolean) {
    this.toggleAttribute('expanded', Boolean(on))
  }

  /** The nested `<convey-menu-item>` children (an item's own children, not the DOM's `children`). */
  get childItems(): ConveyMenuItemElement[] {
    return Array.from(this.children).filter((c): c is ConveyMenuItemElement => c.localName === 'convey-menu-item')
  }

  /** Whether the item has an icon (attribute or slotted). */
  get hasIcon(): boolean {
    return Boolean(this.icon) || this.querySelector(':scope > [slot="icon"]') !== null
  }

  /** The item as plain data, for the pure rules. */
  get item(): ConveyMenuItem {
    const kids = this.childItems
    return {
      label: this.labelText,
      state: this.state,
      labels: this.labels,
      key: this.key,
      ...(this.icon ? { icon: this.icon } : {}),
      ...(kids.length ? { children: kids.map((k) => k.item), nested: this.nested } : {}),
    }
  }

  /** The real `<button role="menuitem">`. */
  get button(): HTMLButtonElement {
    return this.#btn
  }

  override focus(options?: FocusOptions): void {
    this.#btn.focus(options)
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#btn
  }

  protected override describe(): string | null {
    return conveyMenuItemStateDescription(this.item)
  }

  protected override stateChanged(): void {
    if (this.#started) this.#render(true)
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render(false)
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['labelText', 'key', 'icon', 'nested', 'expanded'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    if (!this.hasAttribute('role')) this.setAttribute('role', 'none')
    // A nested item is drawn by its parent's `kids` slot.
    if (this.parentElement?.localName === 'convey-menu-item') this.slot = 'kids'
    super.connectedCallback()
    this.#detachRing = attachFocusRing(this.#btn, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#stopNatural = this.#observeKids()
    this.#started = true
    this.#glyphShown = undefined
    this.#kidsOpen = undefined
    this.#render(false)
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#stopNatural?.()
    this.#stopNatural = undefined
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'expanded') {
      this.#syncKids(true)
      this.#syncAria()
    } else if (name === 'label' || name === 'key' || name === 'icon' || name === 'nested') {
      this.#render(false)
      this.publishSemantics()
    }
  }

  /** Reports the children's natural height as `--cv-natural`, a frame after it changes (so a size change never loops the observers). */
  #observeKids(): () => void {
    const inner = this.shadowRoot!.querySelector<HTMLElement>('.kidsin')!
    if (typeof ResizeObserver === 'undefined') {
      this.#kids.setAttribute('data-natural', 'auto')
      return () => undefined
    }
    this.#kids.removeAttribute('data-natural')
    const report = (): void => {
      this.#kids.style.setProperty('--cv-natural', `${inner.offsetHeight}px`)
    }
    report()
    let pending = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(report)
    })
    observer.observe(inner)
    return () => {
      cancelAnimationFrame(pending)
      observer.disconnect()
    }
  }

  #syncAria(): void {
    const kids = this.childItems.length > 0
    if (kids && this.nested === 'expand') this.#btn.setAttribute('aria-expanded', String(this.expanded))
    else this.#btn.removeAttribute('aria-expanded')
    if (kids && this.nested === 'drill') this.#btn.setAttribute('aria-haspopup', 'menu')
    else this.#btn.removeAttribute('aria-haspopup')
  }

  /** Unfolds or folds the inline children: folding plays the unfold backwards, and the exiting children cannot be reached. */
  #syncKids(animate: boolean): void {
    const open = this.expanded && this.childItems.length > 0 && this.nested === 'expand'
    if (this.#kidsOpen === open) return
    const first = this.#kidsOpen === undefined
    this.#kidsOpen = open
    const token = ++this.#kidsToken
    const kids = this.#kids
    const play = animate && !first && this.getClientRects().length > 0
    if (open) {
      kids.removeAttribute('data-closing')
      kids.inert = false
      animateProgress(this, P_KIDS, 1, meaningSpec(this, 'reveal'), play)
      return
    }
    if (!play) {
      animateProgress(this, P_KIDS, 0, meaningSpec(this, 'dismiss'), false)
      kids.removeAttribute('data-closing')
      kids.inert = false
      return
    }
    kids.setAttribute('data-closing', '')
    kids.inert = true
    const done = (): void => {
      if (token !== this.#kidsToken) return
      kids.removeAttribute('data-closing')
      kids.inert = false
    }
    const anim = animateProgress(this, P_KIDS, 0, meaningSpec(this, 'dismiss'), true)
    if (anim) anim.finished.then(done, () => undefined)
    else done()
  }

  #render(animate: boolean): void {
    this.#label.textContent = this.labelText
    const reason = conveyMenuItemReason(this.item)
    this.#reason.hidden = reason === null
    this.#reason.textContent = reason ?? ''
    const glyph = conveyMenuItemGlyph(this.state)
    if (glyph !== 'none' && glyph !== this.#lastGlyph) {
      this.#lastGlyph = glyph
      this.#glyph.setAttribute('data-glyph', glyph)
      this.#glyph.innerHTML = glyph === 'check' ? CHECK : LOCK
    }
    const shown = glyph !== 'none'
    if (this.#glyphShown !== shown) {
      this.#glyphShown = shown
      animateProgress(this, P_GLYPH, shown ? 1 : 0, meaningSpec(this, 'morph'), animate)
    }
    // The icon, or in a rail the label's first letter.
    const hasIcon = this.hasIcon
    this.toggleAttribute('data-has-icon', hasIcon)
    const letter = !hasIcon && this.hasAttribute('data-rail') ? conveyMenuRailLetter(this.labelText) : ''
    this.#iconText.textContent = this.icon || letter
    this.#icon.hidden = !(hasIcon || letter)
    // Nested children: a chevron, and aria-expanded (or haspopup) on the button.
    this.#chev.toggleAttribute('hidden', this.childItems.length === 0)
    this.#chev.setAttribute('data-kind', this.nested)
    this.#syncKids(animate)
    this.#syncAria()
    animateChange(this.#btn, ['backgroundColor', 'color'], () => undefined, { ...meaningTiming(this, 'morph'), animate })
    animateChange(this.#icon, ['backgroundColor', 'color'], () => undefined, { ...meaningTiming(this, 'morph'), animate })
  }

  /** The menu tells an item its presentation changed (rail or list), so a letter can stand in for a missing icon. */
  refreshPresentation(): void {
    if (this.#started) this.#render(false)
  }
}

/**
 * A menu anchored to its trigger: the web port of convey's `ConveyMenu`. It replaces the dropdown that
 * appears from nowhere, and the greyed-out entry that gives no reason: a `blocked` item stays fully alive,
 * leans toward its gate, prints why, and refuses when pressed.
 *
 * ```html
 * <convey-menu label="ACTIONS" direction="up" auto>
 *   <convey-menu-item label="Duplicate"></convey-menu-item>
 *   <convey-menu-item label="Move"></convey-menu-item>
 *   <convey-menu-item label="Delete" state="blocked" labels='{"blocked":"Needs Pro"}'></convey-menu-item>
 * </convey-menu>
 * ```
 *
 * The trigger unfolds the menu: the items rise out of it one after another (`reveal`, one progress staggered
 * by `conveyStaggerProgress`), and the trigger itself shrinks to a round close button (`morph`), so there is
 * one thing to press to open and the same thing to press to close. Choosing an item is the page's: it hands
 * the item `settled` (a tone fill and a check, with `confirm`'s overshoot) and then clears `expanded`.
 *
 * The items are drawn in a popover (the top layer, positioned with `conveyMenuPopupOffset` against the
 * trigger), so the menu is not clipped by its parent. An outside press and Escape ask to close; a press on
 * the trigger that is itself the outside press does not close and reopen the menu (the 400 ms guard). The
 * menu does not own `expanded`: it fires `convey-expanded-change` (`detail: { expanded }`, the value asked
 * for) and the page sets it; `auto` makes the menu apply it itself, which is what plain markup wants. A
 * trigger whose state does not accept the act never opens, whatever `expanded` says.
 *
 * Attributes: `label` (the trigger's text at rest; property `labelText`, since `label` is the base's words for the current state), `expanded`, `auto`, `direction` (`up` default, or
 * `down`; item 0 is the one nearest the trigger either way), `trigger-width` (px, default 150), plus the
 * base's `state` (`blocked` means "the menu cannot open yet": the trigger leans and prints `labels.blocked`;
 * a press refuses, `convey-refuse`), `labels` and `lean` (default 10). The trigger prints
 * `labels[state]`, or `label`. Children are `<convey-menu-item>`s. Also `icon`/`slot="icon"`, `icon-only`, `unfold` (`up`|`down`, a rail of icons
 * with floating labels; overrides `direction`) and `back-label`; items take `icon`, `nested` (`expand`|`drill`) and nested items
 * (docs/MENU.md). Events: `convey-expanded-change`,
 * `convey-item-click` (from an item). Parts: `trigger`, `label`, `popup`.
 *
 * Semantics: the trigger is a real `<button aria-haspopup="menu" aria-expanded>`; its `aria-description`
 * is the reason while blocked, refused or yielding. The popup is `role="menu"` of `role="menuitem"` buttons.
 * Keyboard: Arrow Up/Down on the trigger open the menu; opening moves focus to the first item; Arrow
 * Up/Down move between items (in the order they are drawn, so with `up` the Up arrow goes to the next
 * item), Home/End to the first and last, Escape closes and returns focus to the trigger, Tab closes. Nothing
 * is marked disabled. Heights: the control height (`--convey-control-height`, default 52px; Compact is
 * 44, Spacious 64), never under 48px. Shape: the trigger and the items follow `control`.
 */
export class ConveyMenuElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'label', 'expanded', 'direction', 'trigger-width', 'icon', 'icon-only', 'unfold', 'back-label']
  }

  static get bodyTemplate(): string {
    return `
      <button class="trigger" part="trigger" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="popup">
        <span class="icon" part="icon" aria-hidden="true" hidden><slot name="icon"><span class="icontext"></span></slot></span>
        <span class="label" part="label"></span>
        <svg class="close" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
        <span class="focusring" part="ring" aria-hidden="true"></span>
      </button>
      <div class="popup" id="popup" part="popup" role="menu" popover="manual"><slot></slot></div>`
  }

  static get stylesheet(): string {
    return `
      :host {
        display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;
        width: var(--cv-trigger-w, 150px); height: ${CONTROL_HEIGHT_CSS};
        --cv-trigger-h: ${CONTROL_HEIGHT_CSS};
      }
      :host([hidden]) { display: none; }
      .body { display: contents; }
      .trigger {
        position: relative; flex: none; display: grid; place-items: center; box-sizing: border-box; margin: 0; padding: 0 8px; border: 0;
        width: calc(var(--cv-trigger-w, 150px) + (var(--cv-trigger-h) - var(--cv-trigger-w, 150px)) * clamp(0, var(${P_TRIGGER}), 1));
        height: var(--cv-trigger-h); overflow: hidden; cursor: pointer; outline: none;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary};
        font: inherit; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none;
      }
      .label {
        grid-area: 1 / 1; font-size: 14px; font-weight: 800; letter-spacing: 0.09em; white-space: nowrap; overflow: hidden;
        opacity: calc(1 - clamp(0, var(${P_TRIGGER}), 1));
      }
      .close {
        grid-area: 1 / 1; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round;
        opacity: clamp(0, var(${P_TRIGGER}), 1);
        transform: rotate(calc(-90deg * (1 - clamp(0, var(${P_TRIGGER}), 1)))) scale(calc(0.5 + 0.5 * clamp(0, var(${P_TRIGGER}), 1)));
      }
      .icon { grid-area: 1 / 1; display: grid; place-items: center; width: ${ConveySize.Component.IconMedium}; height: ${ConveySize.Component.IconMedium};
        opacity: calc(1 - clamp(0, var(${P_TRIGGER}), 1)); }
      .icon[hidden] { display: none; }
      .icon svg { width: 100%; height: 100%; }
      .trigger[data-icon] .label { grid-area: 1 / 2; margin-inline-start: 8px; }
      .trigger[data-icon] .close { grid-area: 1 / 1 / 2 / -1; justify-self: center; }
      .trigger[data-icon-only] { padding: 0; }
      .trigger[data-icon-only] .label { display: none; }
      .fillbox { inset: 0; }
      .fill { background-color: color-mix(in srgb, ${ConveyColorVar.OnPrimary} 22%, transparent) !important; }
      .popup {
        position: fixed; inset: auto; left: 0; top: 0; margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
        overflow: visible; width: max-content; max-width: calc(100vw - 16px);
        flex-direction: column; align-items: stretch; gap: 6px; display: none;
      }
      .popup[data-visible] { display: flex; }
      .popup[data-up] { flex-direction: column-reverse; }
      .popup[data-rail] { align-items: flex-start; }
      /* The back row is at the top of the column, whichever way the menu unfolds. */
      .back { order: -1; }
      .popup[data-up] .back { order: 1; }
      .back[hidden] { display: none; }
      ${focusRingCss(ConveyColorVar.OnPrimary)}
    `
  }

  #icon: HTMLElement
  #iconText: HTMLElement
  #back: ConveyMenuItemElement
  #path: string[][] = []
  #navToken = 0
  #warnedIcon = false
  #resize: ResizeObserver | undefined
  #mutations: MutationObserver | undefined
  #trigger: HTMLButtonElement
  #label: HTMLElement
  #popup: HTMLElement
  #detachRing: (() => void) | undefined
  #started = false
  #headerDown = false
  #shown: boolean | undefined
  #dismissedAt: number | null = null
  #token = 0
  #opener: HTMLElement | null = null
  #onOutside = (e: PointerEvent): void => {
    if (!this.#isOpen()) return
    const path = e.composedPath()
    if (path.includes(this.#popup)) return
    this.#dismissedAt = performance.now()
    this.#request(false)
  }
  #onViewport = (): void => this.#place()

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#trigger = root.querySelector('.trigger')!
    this.#label = root.querySelector('.label')!
    this.#icon = root.querySelector('.icon')!
    this.#iconText = root.querySelector('.icontext')!
    this.#popup = root.querySelector('.popup')!
    // A drill's back row: a real item, so it looks and focuses like the rest, first in the column.
    this.#back = document.createElement('convey-menu-item') as ConveyMenuItemElement
    this.#back.classList.add('back')
    this.#back.setAttribute('part', 'back')
    this.#back.setAttribute('data-back', '')
    this.#back.hidden = true
    this.#back.innerHTML =
      '<svg slot="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12 H5 M11 6 L5 12 L11 18" /></svg>'
    this.#popup.append(this.#back)
    this.#popup.addEventListener('convey-menu-drill', (e) => this.#drill(e))
    this.#popup.addEventListener('convey-menu-back', () => this.#goBack())
    // The engine's yield fill sits inside the trigger, clipped to its shape.
    this.#trigger.append(root.querySelector('.fillbox')!)
    registerProgress(P_OPEN, P_TRIGGER)
    this.#trigger.addEventListener('pointerdown', () => (this.#headerDown = true))
    this.#trigger.addEventListener('click', () => this.#press())
    root.querySelector('slot')!.addEventListener('slotchange', () => this.#arrange())
    this.addEventListener('keydown', (e) => this.#onKey(e))
  }

  /** The trigger's text at rest (the `label` attribute); the trigger prints `labels[state]` in preference. */
  get labelText(): string {
    return this.getAttribute('label') ?? ''
  }

  set labelText(value: string) {
    this.setAttribute('label', value)
  }

  /** Whether the menu is open. Owned by the page unless `auto`. Never open from a trigger that does not accept the act. */
  get expanded(): boolean {
    return this.hasAttribute('expanded')
  }

  set expanded(on: boolean) {
    this.toggleAttribute('expanded', Boolean(on))
  }

  /** Which way the items rise. */
  get direction(): ConveyMenuDirection {
    return this.getAttribute('direction')?.trim().toLowerCase() === 'down' ? 'down' : 'up'
  }

  set direction(value: ConveyMenuDirection) {
    this.setAttribute('direction', value)
  }

  /** The trigger's width at rest, in px (default 150). It shrinks to its height while open. */
  get triggerWidth(): number {
    const n = Number.parseFloat(this.getAttribute('trigger-width') ?? '')
    return Number.isFinite(n) && n > 0 ? n : 150
  }

  set triggerWidth(value: number) {
    this.setAttribute('trigger-width', String(value))
  }

  /** The `icon` attribute: text drawn before the trigger's label (or alone with `icon-only`). A `slot="icon"` child draws markup. */
  get icon(): string | null {
    return this.getAttribute('icon')
  }

  set icon(value: string | null) {
    if (value === null || value === undefined) this.removeAttribute('icon')
    else this.setAttribute('icon', value)
  }

  /** The trigger is a square icon control; `label` becomes its accessible name. Needs an icon. */
  get iconOnly(): boolean {
    return this.hasAttribute('icon-only')
  }

  set iconOnly(on: boolean) {
    this.toggleAttribute('icon-only', Boolean(on))
  }

  /** `up` or `down` unfolds the menu as a rail of icon circles with floating labels (overrides `direction`); `null` is the list. */
  get unfold(): ConveyMenuUnfold | null {
    const v = this.getAttribute('unfold')?.trim().toLowerCase()
    return v === 'up' || v === 'down' ? v : null
  }

  set unfold(value: ConveyMenuUnfold | null) {
    if (value === null || value === undefined) this.removeAttribute('unfold')
    else this.setAttribute('unfold', value)
  }

  /** The words and accessible name of a drill's back row (default "Back"). */
  get backLabel(): string {
    return this.getAttribute('back-label') ?? 'Back'
  }

  set backLabel(value: string) {
    this.setAttribute('back-label', value)
  }

  /** The way the items unfold: the rail's `unfold`, else `direction`. */
  get #flow(): ConveyMenuDirection {
    return this.unfold ?? this.direction
  }

  /** Whether the menu is showing: asked to be open, by a trigger that would accept the act. */
  get open(): boolean {
    return this.#isOpen()
  }

  /** The `<convey-menu-item>` children, in document order (item 0 is nearest the trigger). */
  get items(): ConveyMenuItemElement[] {
    // By tag, not class: an item parsed after its menu is not upgraded yet when the menu first reads it.
    return Array.from(this.children).filter((c): c is ConveyMenuItemElement => c.localName === 'convey-menu-item')
  }

  /** The real trigger `<button>`. */
  get trigger(): HTMLButtonElement {
    return this.#trigger
  }

  override focus(options?: FocusOptions): void {
    this.#trigger.focus(options)
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#trigger
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['group', 'report', 'interrupt', 'confirm', 'invite']
  }

  protected override describe(): string | null {
    const state = this.state
    if (state !== ConveyState.Blocked && state !== ConveyState.Refused && state !== ConveyState.Yielding) return null
    return conveyMenuTriggerDescription(this.#isOpen(), state, this.labels)
  }

  /** Only a press on the trigger squeezes the menu: the items squeeze themselves. */
  protected override setPressing(on: boolean): void {
    if (on && !this.#headerDown) return
    if (!on) this.#headerDown = false
    super.setPressing(on)
  }

  protected override stateChanged(): void {
    if (this.#started) this.#render(true)
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render(false)
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['labelText', 'expanded', 'direction', 'triggerWidth', 'icon', 'iconOnly', 'unfold', 'backLabel'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '10')
    super.connectedCallback()
    this.#detachRing = attachFocusRing(this.#trigger, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    document.addEventListener('pointerdown', this.#onOutside, true)
    window.addEventListener('resize', this.#onViewport)
    window.addEventListener('scroll', this.#onViewport, true)
    this.#started = true
    this.#shown = undefined
    this.#render(false)
    this.#arrange()
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#place())
      this.#resize.observe(this.#popup)
    }
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#arrange())
      this.#mutations.observe(this, { childList: true, subtree: true })
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => this.#checkIcon(), { once: true })
    else this.#checkIcon()
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    document.removeEventListener('pointerdown', this.#onOutside, true)
    window.removeEventListener('resize', this.#onViewport)
    window.removeEventListener('scroll', this.#onViewport, true)
    this.#resize?.disconnect()
    this.#mutations?.disconnect()
    this.#hidePopup()
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'trigger-width' || name === 'direction' || name === 'unfold' || name === 'icon-only' || name === 'back-label') this.#arrange()
    if (name === 'icon' || name === 'icon-only') this.#checkIcon()
    if (['label', 'expanded', 'direction', 'trigger-width', 'icon', 'icon-only', 'unfold', 'back-label'].includes(name)) {
      this.#render(name === 'expanded')
      this.publishSemantics()
    }
  }

  #isOpen(): boolean {
    return this.expanded && conveyMenuCanOpen(this.state)
  }

  /** Whether the trigger has an icon (attribute or slotted). */
  get #hasIcon(): boolean {
    return Boolean(this.icon) || this.querySelector(':scope > [slot="icon"]') !== null
  }

  /** `icon-only` without an icon cannot draw anything: say so once, and show the label instead. */
  #checkIcon(): void {
    if (this.#warnedIcon || !this.iconOnly || this.#hasIcon) return
    this.#warnedIcon = true
    console.warn('<convey-menu icon-only> needs an icon (the `icon` attribute or a child with slot="icon"); showing its label instead.')
  }

  /** Every `<convey-menu-item>` below the menu, nested ones included. */
  #allItems(): ConveyMenuItemElement[] {
    return Array.from(this.querySelectorAll('convey-menu-item')) as ConveyMenuItemElement[]
  }

  /** Index and count are the items' own: the stagger and the rise read them as custom properties. */
  #arrange(): void {
    const iconOnly = this.iconOnly && this.#hasIcon
    this.style.setProperty('--cv-trigger-w', iconOnly ? 'var(--cv-trigger-h)' : `${this.triggerWidth}px`)
    const up = this.#flow === 'up'
    const rail = this.unfold !== null
    this.#popup.toggleAttribute('data-up', up)
    this.#popup.toggleAttribute('data-rail', rail)
    // The trigger's icon.
    const hasIcon = this.#hasIcon
    this.#iconText.textContent = this.icon ?? ''
    this.#icon.hidden = !hasIcon
    this.#trigger.toggleAttribute('data-icon', hasIcon)
    this.#trigger.toggleAttribute('data-icon-only', iconOnly)
    if (iconOnly) this.#trigger.setAttribute('aria-label', labelForState(this.labels, this.state) ?? this.labelText)
    else this.#trigger.removeAttribute('aria-label')
    this.#back.setAttribute('label', this.backLabel)
    // Every item knows its presentation; the drill path says which are shown.
    const all = [...this.#allItems(), this.#back]
    for (const item of all) {
      const was = [item.hasAttribute('data-rail'), item.hasAttribute('data-up')]
      item.toggleAttribute('data-rail', rail)
      item.toggleAttribute('data-up', up)
      if (was[0] !== rail && typeof item.refreshPresentation === 'function') item.refreshPresentation()
    }
    this.#applyLevel()
    const items = this.#level()
    items.forEach((item, i) => {
      const { start, span } = conveyStaggerTerms(i, items.length)
      item.style.setProperty('--cv-start', String(start))
      item.style.setProperty('--cv-span', String(span))
      item.style.setProperty('--cv-i', String(i))
      item.style.setProperty('--cv-dir', up ? '1' : '-1')
    })
  }

  /** The items shown at the current level, nearest the trigger first (after `#applyLevel`). */
  #level(): ConveyMenuItemElement[] {
    let here = this.items
    for (const el of this.#drilled()) here = el.childItems
    return here
  }

  /** The elements along the drill path (one per key of each chain). */
  #drilled(): ConveyMenuItemElement[] {
    const out: ConveyMenuItemElement[] = []
    let here = this.items
    for (const chain of this.#path) {
      for (const key of chain) {
        const found = here.find((i) => i.key === key)
        if (!found) return out
        out.push(found)
        here = found.childItems
      }
    }
    return out
  }

  /** Folds the list to the current drill level: the path is trimmed to what still exists, items off the path are hidden. */
  #applyLevel(): void {
    for (const item of this.#allItems()) item.removeAttribute('data-nav')
    if (this.#path.length === 0) {
      this.#back.hidden = true
      return
    }
    const { valid } = conveyMenuLevel(this.items.map((i) => i.item), this.#path)
    this.#path = valid
    let here = this.items
    for (const chain of valid) {
      for (const key of chain) {
        const found = here.find((i) => i.key === key)
        if (!found) break
        for (const other of here) if (other !== found) other.setAttribute('data-nav', 'off')
        found.setAttribute('data-nav', 'through')
        here = found.childItems
      }
    }
    this.#back.hidden = valid.length === 0
  }

  /** The chain of keys from the current level down to `el` (through inline-expanded parents). */
  #chainTo(el: ConveyMenuItemElement): string[] {
    const level = new Set(this.#level())
    const chain: string[] = []
    let node: Element | null = el
    while (node && node.localName === 'convey-menu-item') {
      chain.unshift((node as ConveyMenuItemElement).key)
      if (level.has(node as ConveyMenuItemElement)) break
      node = node.parentElement
    }
    return chain
  }

  /** Whether focus is inside the popup (so a level change has to move it). */
  #focusInside(): boolean {
    const ae = document.activeElement
    return (ae !== null && this.contains(ae) && ae !== this) || Boolean(this.shadowRoot!.activeElement && this.shadowRoot!.activeElement !== this.#trigger)
  }

  /** Folds the list, swaps the level and unfolds it again (one pass under reduced motion). */
  #navigate(next: string[][], focus: () => HTMLElement | undefined): void {
    const token = ++this.#navToken
    const keepFocus = this.#focusInside()
    const apply = (): void => {
      if (token !== this.#navToken) return
      this.#path = next
      this.#arrange()
      animateProgress(this, P_OPEN, 1, meaningSpec(this, 'reveal'), this.#isOpen())
      if (keepFocus) focus()?.focus({ preventScroll: true })
      this.#place()
    }
    const out = animateProgress(this, P_OPEN, 0, meaningSpec(this, 'dismiss'), true)
    if (out) out.finished.then(apply, () => undefined)
    else apply()
  }

  #drill(e: Event): void {
    const el = e.target as ConveyMenuItemElement
    if (!el || el === this.#back) return
    e.stopPropagation()
    this.#navigate([...this.#path, this.#chainTo(el)], () => this.#back)
  }

  #goBack(): void {
    if (this.#path.length === 0) return
    const left = this.#drilled()
    const lastChain = this.#path[this.#path.length - 1]!
    const target = left[left.length - lastChain.length]
    this.#navigate(conveyMenuBack(this.#path), () => target)
  }

  /** The menu has fully closed: it opens again at its top level, folded. */
  #reset(): void {
    this.#navToken++
    this.#path = []
    for (const item of this.#allItems()) item.removeAttribute('expanded')
    this.#applyLevel()
  }

  /** The rows that can be reached, top to bottom as drawn (the back row first, children after their parent). */
  #visualRows(): ConveyMenuItemElement[] {
    const up = this.#flow === 'up'
    const rows: ConveyMenuItemElement[] = []
    const walk = (list: ConveyMenuItemElement[]): void => {
      for (const item of up ? [...list].reverse() : list) {
        const nav = item.getAttribute('data-nav')
        if (nav === 'off') continue
        if (nav === 'through') {
          walk(item.childItems)
          continue
        }
        rows.push(item)
        if (item.expanded && item.nested === 'expand') walk(item.childItems)
      }
    }
    walk(this.items)
    if (this.#path.length > 0) rows.unshift(this.#back)
    return rows
  }

  #request(next: boolean): void {
    if (next === this.expanded) return
    this.dispatchEvent(new CustomEvent('convey-expanded-change', { detail: { expanded: next }, bubbles: true, composed: true }))
    if (this.hasAttribute('auto')) this.expanded = next
  }

  #press(): void {
    const action = conveyMenuTriggerAction(this.state)
    if (action === 'toggle') {
      const since = this.#dismissedAt === null ? null : performance.now() - this.#dismissedAt
      if (conveyMenuShouldToggle(since, GUARD_MILLIS)) this.#request(!this.expanded)
    } else if (action === 'refuse') {
      this.handlePress()
    }
  }

  #onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented) return
    const origin = e.composedPath()[0]
    const rows = this.#visualRows()
    const open = this.#isOpen()
    const fromTrigger = origin === this.#trigger
    const current = rows.findIndex((item) => origin === item.button)
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      // In a drill Escape goes back one level; at the top level it closes.
      if (this.#path.length > 0) {
        this.#goBack()
        return
      }
      this.#request(false)
      this.#trigger.focus({ preventScroll: true })
      return
    }
    if (e.key === 'Tab' && open) {
      this.#request(false)
      return
    }
    if (e.key === 'ArrowLeft' && open && current >= 0 && this.#path.length > 0) {
      e.preventDefault()
      this.#goBack()
      return
    }
    if (!fromTrigger && current < 0) return
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    if (!open) {
      if (fromTrigger && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && conveyMenuTriggerAction(this.state) === 'toggle') {
        e.preventDefault()
        this.#request(true)
      }
      return
    }
    e.preventDefault()
    if (rows.length === 0) return
    // Rows are listed top to bottom as drawn. Home is the end nearest the trigger, End the one furthest from it.
    const up = this.#flow === 'up'
    const nearest = up ? rows.length - 1 : 0
    const farthest = up ? 0 : rows.length - 1
    let next: number
    if (e.key === 'Home') next = nearest
    else if (e.key === 'End') next = farthest
    else if (current < 0) next = nearest
    else next = Math.min(Math.max(current + (e.key === 'ArrowDown' ? 1 : -1), 0), rows.length - 1)
    rows[next]!.focus()
  }

  #render(animate: boolean): void {
    const state = this.state
    const open = this.#isOpen()
    this.#label.textContent = labelForState(this.labels, state) ?? this.labelText
    if (this.iconOnly && this.#hasIcon) this.#trigger.setAttribute('aria-label', labelForState(this.labels, state) ?? this.labelText)
    this.#trigger.setAttribute('aria-expanded', String(open))
    this.#popup.setAttribute('aria-label', this.labelText)
    if (this.#shown === open) return
    const first = this.#shown === undefined
    this.#shown = open
    const token = ++this.#token
    this.#arrange()
    animateProgress(this, P_TRIGGER, open ? 1 : 0, meaningSpec(this, 'morph'), animate && !first)
    if (open) {
      const active = document.activeElement
      this.#opener = active instanceof HTMLElement ? active : null
      this.#showPopup()
      animateProgress(this, P_OPEN, 1, meaningSpec(this, 'reveal'), animate && !first)
      if (!first) this.#visualRows().at(this.#flow === 'up' ? -1 : 0)?.focus({ preventScroll: true })
      return
    }
    const anim = animateProgress(this, P_OPEN, 0, meaningSpec(this, 'dismiss'), animate && !first)
    const done = (): void => {
      if (token === this.#token && !this.#isOpen()) {
        this.#hidePopup()
        this.#reset()
      }
    }
    if (this.items.some((item) => item.shadowRoot?.activeElement)) this.#trigger.focus({ preventScroll: true })
    if (anim) anim.finished.then(done, () => undefined)
    else done()
  }

  #showPopup(): void {
    const popup = this.#popup
    popup.setAttribute('data-visible', '')
    try {
      if (!popup.matches(':popover-open')) popup.showPopover()
    } catch {
      // No popover support, or not rendered: the fixed-position fallback shows it.
    }
    this.#place()
  }

  #hidePopup(): void {
    const popup = this.#popup
    popup.removeAttribute('data-visible')
    try {
      if (popup.matches(':popover-open')) popup.hidePopover()
    } catch {
      // Already hidden.
    }
  }

  /** Puts the popup against the trigger: `conveyMenuPopupOffset` in viewport px. */
  #place(): void {
    if (!this.#popup.hasAttribute('data-visible')) return
    const anchor = this.getBoundingClientRect()
    const content = this.#popup.getBoundingClientRect()
    const window = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
    const size = { width: Math.round(content.width), height: Math.round(content.height) }
    const { x, y } =
      this.unfold === null
        ? conveyMenuPopupOffset(anchor, window, size, this.#flow, POPUP_GAP_PX)
        : conveyMenuRailPopupOffset(anchor, window, size, this.#flow, POPUP_GAP_PX, this.#trigger.getBoundingClientRect().height)
    this.#popup.style.left = `${x}px`
    this.#popup.style.top = `${y}px`
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-menu-item')) customElements.define('convey-menu-item', ConveyMenuItemElement)
  if (!customElements.get('convey-menu')) customElements.define('convey-menu', ConveyMenuElement)
}
