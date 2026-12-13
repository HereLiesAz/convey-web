import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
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
}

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
export type ConveyMenuItemAction = 'choose' | 'refuse' | 'none'

export function conveyMenuItemAction(state: ConveyState): ConveyMenuItemAction {
  if (state === ConveyState.Blocked) return 'refuse'
  return acceptsAct(state) ? 'choose' : 'none'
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
    return [...ConveyStatefulElement.observedAttributes, 'label', 'key']
  }

  static get bodyTemplate(): string {
    return `
      <div class="row" part="row">
        <button class="btn" part="button" type="button" role="menuitem" tabindex="-1">
          <span class="text">
            <span class="label" part="label"></span>
            <span class="reason" part="reason" aria-hidden="true" hidden></span>
          </span>
          <svg class="glyph" part="glyph" viewBox="0 0 24 24" aria-hidden="true"></svg>
          <span class="focusring" part="ring" aria-hidden="true"></span>
        </button>
      </div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: block; min-width: 190px; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]) { display: none; }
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
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #btn: HTMLButtonElement
  #label: HTMLElement
  #reason: HTMLElement
  #glyph: SVGElement
  #detachRing: (() => void) | undefined
  #lastGlyph: ConveyMenuGlyph = 'none'
  #glyphShown: boolean | undefined
  #started = false

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#btn = root.querySelector('.btn')!
    this.#label = root.querySelector('.label')!
    this.#reason = root.querySelector('.reason')!
    this.#glyph = root.querySelector('.glyph')!
    registerProgress(P_GLYPH)
    this.#btn.addEventListener('click', () => {
      const action = conveyMenuItemAction(this.state)
      if (action === 'choose') {
        this.dispatchEvent(new CustomEvent('convey-item-click', { detail: { key: this.key, label: this.labelText }, bubbles: true, composed: true }))
      } else if (action === 'refuse') {
        this.handlePress()
      }
    })
  }

  /** The item's text (the `label` attribute, else the element's own text). */
  get labelText(): string {
    return this.getAttribute('label') ?? this.textContent?.trim() ?? ''
  }

  set labelText(value: string) {
    this.setAttribute('label', value)
  }

  /** Identity (the `key` attribute); the label when absent. */
  get key(): string {
    return this.getAttribute('key') ?? this.labelText
  }

  set key(value: string) {
    this.setAttribute('key', value)
  }

  /** The item as plain data, for the pure rules. */
  get item(): ConveyMenuItem {
    return { label: this.labelText, state: this.state, labels: this.labels, key: this.key }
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
    upgradeProperties(this, ['labelText', 'key'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    if (!this.hasAttribute('role')) this.setAttribute('role', 'none')
    super.connectedCallback()
    this.#detachRing = attachFocusRing(this.#btn, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#started = true
    this.#glyphShown = undefined
    this.#render(false)
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (this.#started && (name === 'label' || name === 'key')) {
      this.#render(false)
      this.publishSemantics()
    }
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
    animateChange(this.#btn, ['backgroundColor', 'color'], () => undefined, { ...meaningTiming(this, 'morph'), animate })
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
 * `labels[state]`, or `label`. Children are `<convey-menu-item>`s. Events: `convey-expanded-change`,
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
    return [...ConveyStatefulElement.observedAttributes, 'label', 'expanded', 'direction', 'trigger-width']
  }

  static get bodyTemplate(): string {
    return `
      <button class="trigger" part="trigger" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="popup">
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
      .fillbox { inset: 0; }
      .fill { background-color: color-mix(in srgb, ${ConveyColorVar.OnPrimary} 22%, transparent) !important; }
      .popup {
        position: fixed; inset: auto; left: 0; top: 0; margin: 0; padding: 0; border: 0; background: transparent; color: inherit;
        overflow: visible; width: max-content; max-width: calc(100vw - 16px);
        flex-direction: column; align-items: stretch; gap: 6px; display: none;
      }
      .popup[data-visible] { display: flex; }
      .popup[data-up] { flex-direction: column-reverse; }
      ${focusRingCss(ConveyColorVar.OnPrimary)}
    `
  }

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
    this.#popup = root.querySelector('.popup')!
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
    upgradeProperties(this, ['labelText', 'expanded', 'direction', 'triggerWidth'])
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
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#detachRing?.()
    this.#detachRing = undefined
    document.removeEventListener('pointerdown', this.#onOutside, true)
    window.removeEventListener('resize', this.#onViewport)
    window.removeEventListener('scroll', this.#onViewport, true)
    this.#hidePopup()
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'trigger-width' || name === 'direction') this.#arrange()
    if (name === 'label' || name === 'expanded' || name === 'direction' || name === 'trigger-width') {
      this.#render(name === 'expanded')
      this.publishSemantics()
    }
  }

  #isOpen(): boolean {
    return this.expanded && conveyMenuCanOpen(this.state)
  }

  /** Index and count are the items' own: the stagger and the rise read them as custom properties. */
  #arrange(): void {
    this.style.setProperty('--cv-trigger-w', `${this.triggerWidth}px`)
    this.#popup.toggleAttribute('data-up', this.direction === 'up')
    const items = this.items
    items.forEach((item, i) => {
      const { start, span } = conveyStaggerTerms(i, items.length)
      item.style.setProperty('--cv-start', String(start))
      item.style.setProperty('--cv-span', String(span))
      item.style.setProperty('--cv-i', String(i))
      item.style.setProperty('--cv-dir', this.direction === 'up' ? '1' : '-1')
    })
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
    const items = this.items
    const open = this.#isOpen()
    const fromTrigger = origin === this.#trigger
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      this.#request(false)
      this.#trigger.focus({ preventScroll: true })
      return
    }
    if (e.key === 'Tab' && open) {
      this.#request(false)
      return
    }
    if (!fromTrigger && !items.some((item) => origin === item.button)) return
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    if (!open) {
      if (fromTrigger && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && conveyMenuTriggerAction(this.state) === 'toggle') {
        e.preventDefault()
        this.#request(true)
      }
      return
    }
    e.preventDefault()
    if (items.length === 0) return
    // Items are drawn nearest-first away from the trigger: with `up` the Up arrow goes to the next one.
    const away = this.direction === 'up' ? 'ArrowUp' : 'ArrowDown'
    const current = items.findIndex((item) => origin === item.button)
    let next: number
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    else if (current < 0) next = 0
    else next = Math.min(Math.max(current + (e.key === away ? 1 : -1), 0), items.length - 1)
    items[next]!.focus()
  }

  #render(animate: boolean): void {
    const state = this.state
    const open = this.#isOpen()
    this.#label.textContent = labelForState(this.labels, state) ?? this.labelText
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
      if (!first) this.items[0]?.focus({ preventScroll: true })
      return
    }
    const anim = animateProgress(this, P_OPEN, 0, meaningSpec(this, 'dismiss'), animate && !first)
    const done = (): void => {
      if (token === this.#token && !this.#isOpen()) this.#hidePopup()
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
    const { x, y } = conveyMenuPopupOffset(
      anchor,
      { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      { width: Math.round(content.width), height: Math.round(content.height) },
      this.direction,
      POPUP_GAP_PX,
    )
    this.#popup.style.left = `${x}px`
    this.#popup.style.top = `${y}px`
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-menu-item')) customElements.define('convey-menu-item', ConveyMenuItemElement)
  if (!customElements.get('convey-menu')) customElements.define('convey-menu', ConveyMenuElement)
}
