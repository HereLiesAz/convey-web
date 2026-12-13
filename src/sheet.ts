import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { nearestOriginRegistry } from './enter.js'
import { ConveyState, refuseMillis, type ConveyLabels } from './state.js'
import { applyYieldFill, refuseShakeKeyframes, REFUSE_SHAKE_AMPLITUDE_PX } from './state-motion.js'
import { safeAnimate } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import { conveyDisclosureCaption } from './disclosure.js'
import { animateProgress, conveyStaggerTerms, meaningSpec, registerProgress, staggerCss } from './overlay-support.js'
import type { ConveyJob } from './employment.js'

/** A point, in px (Compose's `Offset`). */
export interface ConveySheetPoint {
  readonly x: number
  readonly y: number
}

/** A size, in px (Compose's `Size`). */
export interface ConveySheetBox {
  readonly width: number
  readonly height: number
}

/** What a dismissal does: leave, or refuse because the sheet cannot be left yet (convey's `ConveySheetDismissAction`). */
export type ConveySheetDismissAction = 'dismiss' | 'refuse'

/** A sheet can be left in every state except `blocked` (not yet) and `yielding` (still working). */
export function conveySheetDismissAction(state: ConveyState): ConveySheetDismissAction {
  return state === ConveyState.Blocked || state === ConveyState.Yielding ? 'refuse' : 'dismiss'
}

/**
 * The radius of the reveal circle: `progress` of the way to the farthest corner from `origin`, so at 1
 * the circle just covers the whole sheet wherever it starts. Never negative (convey's `conveySheetRevealRadius`).
 */
export function conveySheetRevealRadius(size: ConveySheetBox, origin: ConveySheetPoint, progress: number): number {
  const corners: ConveySheetPoint[] = [
    { x: 0, y: 0 },
    { x: size.width, y: 0 },
    { x: 0, y: size.height },
    { x: size.width, y: size.height },
  ]
  const farthest = Math.max(...corners.map((c) => Math.hypot(c.x - origin.x, c.y - origin.y)))
  return farthest * Math.max(progress, 0)
}

/**
 * Where the reveal circle is centred, in the sheet's own px: on the anchor element's centre when one is
 * known and the sheet's own position is too, otherwise at `fraction` of `size` (convey's `conveySheetOriginPx`).
 */
export function conveySheetOriginPx(
  size: ConveySheetBox,
  fraction: ConveySheetPoint,
  anchorCentre: ConveySheetPoint | null | undefined,
  sheetTopLeft: ConveySheetPoint | null | undefined,
): ConveySheetPoint {
  if (anchorCentre && sheetTopLeft) return { x: anchorCentre.x - sheetTopLeft.x, y: anchorCentre.y - sheetTopLeft.y }
  return { x: size.width * fraction.x, y: size.height * fraction.y }
}

/** The sheet's state description: "open", or the reason for blocked, refused and yielding (convey's `conveySheetStateDescription`). */
export function conveySheetStateDescription(state: ConveyState, labels: ConveyLabels): string {
  switch (state) {
    case ConveyState.Blocked:
      return labels.blocked ?? 'cannot close yet'
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? 'cannot close yet'
    case ConveyState.Yielding:
      return labels.yielding ?? 'working'
    default:
      return 'open'
  }
}

/** The default origin of the reveal, as fractions of the sheet's size (convey: `Offset(0.5f, 0.84f)`). */
export const SHEET_DEFAULT_ORIGIN: ConveySheetPoint = Object.freeze({ x: 0.5, y: 0.84 })

/** How far through the overall progress the last of the sheet's items starts (convey: `share = 0.5f`). */
export const SHEET_ARRIVAL_SHARE = 0.5

/** `"0.5 0.84"` (or with a comma) as a point of fractions; `fallback` when it is not two finite numbers. */
export function parseSheetOrigin(raw: string | null | undefined, fallback: ConveySheetPoint = SHEET_DEFAULT_ORIGIN): ConveySheetPoint {
  if (raw == null) return fallback
  const parts = raw.trim().split(/[\s,]+/).map(Number.parseFloat)
  return parts.length === 2 && parts.every(Number.isFinite) ? { x: parts[0]!, y: parts[1]! } : fallback
}

const P = '--cv-sheet-p'

/**
 * A surface that grows out of the control that asked for it, and goes back into it: the web port of
 * convey's `ConveySheet`. It replaces the modal dialog that fades in from nowhere over a scrim, and the
 * "are you sure you want to leave?" dialog on top of it.
 *
 * ```html
 * <button id="write">WRITE NOTE</button>
 * <convey-origin key="write"><button>...</button></convey-origin>   <!-- or any element marked as an origin -->
 * <convey-sheet heading="Write note" origin-key="write" auto>
 *   <textarea></textarea>
 *   <button slot="actions" data-convey-dismiss>SAVE AND CLOSE</button>
 * </convey-sheet>
 * ```
 *
 * The sheet covers the box it is placed in (`position: absolute; inset: 0`: give it a positioned parent,
 * or add `fixed` to cover the viewport). Opening is `navigate`: the surface is revealed through a circle
 * that grows from the origin, then its title, content and actions arrive one after another (the stagger
 * is one progress, so there are no timers). Closing is `dismiss`, back down the same path. With
 * `origin-key` naming a `<convey-origin key>` in the nearest `<convey-system>`'s origin registry
 * (`src/enter.ts`), the circle grows from that element's centre, which is how a sheet "comes out of the
 * button"; else from `origin` (two fractions of the sheet's size, default `0.5 0.84`).
 *
 * - `blocked` means the sheet cannot be left yet. It leans, prints the reason (`labels.blocked`) under the
 *   title, and a dismissal (Escape, a `data-convey-dismiss` control, `dismiss()`) fires
 *   `convey-blocked-dismiss` (cancelable) instead of `convey-dismiss`, and by default refuses: one shake
 *   and the reason spoken.
 * - `yielding` means the sheet is working (saving, say): a bar fills along its top edge (`yield`) and
 *   dismissal is refused the same way (shaking, without leaving `yielding`).
 * - `refused` shakes once (`refuse`) and prints `labels.refused`.
 *
 * convey shows no residue for a sheet (no undo trace left by a dismissal), so none is implemented here.
 *
 * The sheet does not own `open`: a dismissal fires `convey-dismiss` and the page clears `open`; `auto`
 * makes the sheet clear it itself, which is what plain markup wants.
 *
 * Attributes: `open`, `heading` (convey's `title`: the web's `title` attribute is a tooltip), `origin`,
 * `origin-key`, `fixed`, `auto`, plus the base's `state`, `labels` and `lean` (default 8). Slots: the
 * default slot is the body, `actions` the end-aligned row at the bottom. Properties: `open`, `heading`,
 * `dismiss()`. Parts: `sheet`, `title`, `caption`, `content`, `actions`.
 *
 * Semantics: the pane is `role="dialog"` named by the heading, focusable, takes focus when it opens and
 * gives it back to what had it when it closes; Escape asks to dismiss. Like convey's it does not hide the
 * content beneath from assistive technology (no `aria-modal`) and does not trap Tab. While blocked,
 * refused or yielding its `aria-description` is the reason (or "cannot close yet" / "working") and the
 * base's polite live region speaks a reason when it appears. Colours: the inverse of the surface, so it
 * reads against any tone (`InverseSurface`/`InverseOnSurface`). Shape: `surface`.
 */
export class ConveySheetElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'open', 'heading', 'origin', 'origin-key', 'fixed']
  }

  static get bodyTemplate(): string {
    return `
      <div class="sheet" part="sheet" role="dialog" tabindex="-1" aria-labelledby="title">
        <div class="load" hidden aria-hidden="true"><div class="loadfill"></div></div>
        <div class="col">
          <div class="arrival head" data-i="0">
            <h2 class="title" id="title" part="title"></h2>
            <p class="caption" part="caption" hidden></p>
          </div>
          <div class="arrival bodyslot" data-i="1" part="content"><slot></slot></div>
          <div class="arrival actions" data-i="2" part="actions" hidden><slot name="actions"></slot></div>
        </div>
      </div>`
  }

  static get stylesheet(): string {
    return `
      :host {
        display: block; position: absolute; inset: 0; z-index: 1;
        --cv-far: 0px; --cv-cx: 50%; --cv-cy: 84%;
        clip-path: circle(calc(var(--cv-far) * max(var(${P}), 0)) at var(--cv-cx) var(--cv-cy));
      }
      :host([fixed]) { position: fixed; z-index: 1000; }
      :host([data-closed]), :host([hidden]) { display: none; }
      .body { position: absolute; inset: 0; }
      .ring, .fillbox { display: none; }
      .sheet {
        position: absolute; inset: 0; box-sizing: border-box; overflow: hidden; outline: none;
        ${followShape('surface', ConveyShape.ExtraLarge.borderRadius!)}
        background: ${ConveyColorVar.InverseSurface}; color: ${ConveyColorVar.InverseOnSurface};
      }
      .load { position: absolute; inset: 0 0 auto 0; height: 4px; overflow: hidden; z-index: 1; }
      .load[hidden] { display: none; }
      .loadfill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; background: ${ConveyColorVar.InverseOnSurface}; }
      .col { display: flex; flex-direction: column; gap: 12px; box-sizing: border-box; height: 100%; padding: 20px; }
      .arrival {
        --a: ${staggerCss(P, '--cv-start', '--cv-span')};
        opacity: clamp(0, var(--a), 1); transform: translateY(calc((1 - var(--a)) * 12px));
      }
      .head { flex: none; }
      .title { margin: 0; font-size: 22px; line-height: 28px; font-weight: 900; letter-spacing: -0.01em; }
      .caption { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
      .caption[hidden], .actions[hidden] { display: none; }
      .bodyslot { flex: 1 1 auto; min-height: 0; overflow: auto; }
      .actions { flex: none; display: flex; justify-content: flex-end; gap: 8px; }
    `
  }

  #sheet: HTMLElement
  #title: HTMLElement
  #caption: HTMLElement
  #actions: HTMLElement
  #actionsSlot: HTMLSlotElement
  #load: HTMLElement
  #loadFill: HTMLElement
  #opener: HTMLElement | null = null
  #started = false
  #shown: boolean | undefined
  #token = 0
  #loading = false
  #resize: ResizeObserver | undefined
  #onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || !this.open) return
    e.preventDefault()
    e.stopPropagation()
    this.dismiss()
  }
  #onClick = (e: Event): void => {
    const target = e.target
    if (target instanceof Element && target.closest('[data-convey-dismiss]') && this.contains(target)) this.dismiss()
  }

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#sheet = root.querySelector('.sheet')!
    this.#title = root.querySelector('.title')!
    this.#caption = root.querySelector('.caption')!
    this.#actions = root.querySelector('.actions')!
    this.#actionsSlot = root.querySelector('slot[name="actions"]')!
    this.#load = root.querySelector('.load')!
    this.#loadFill = root.querySelector('.loadfill')!
    registerProgress(P)
    this.#actionsSlot.addEventListener('slotchange', () => this.#arrange())
    this.addEventListener('keydown', this.#onKey)
    this.addEventListener('click', this.#onClick)
  }

  /** Whether the sheet is open. Owned by the page unless `auto`. */
  get open(): boolean {
    return this.hasAttribute('open')
  }

  set open(on: boolean) {
    this.toggleAttribute('open', Boolean(on))
  }

  /** The sheet's heading (the `heading` attribute), also its accessible name. */
  get heading(): string {
    return this.getAttribute('heading') ?? ''
  }

  set heading(value: string) {
    this.setAttribute('heading', value)
  }

  /** Where the circle grows from when there is no `origin-key` (fractions of the sheet's size). */
  get origin(): ConveySheetPoint {
    return parseSheetOrigin(this.getAttribute('origin'))
  }

  set origin(value: ConveySheetPoint | string) {
    this.setAttribute('origin', typeof value === 'string' ? value : `${value.x} ${value.y}`)
  }

  /** The key of the `<convey-origin>` the sheet grows out of, or null. */
  get originKey(): string | null {
    return this.getAttribute('origin-key')
  }

  set originKey(value: string | null) {
    if (value === null) this.removeAttribute('origin-key')
    else this.setAttribute('origin-key', value)
  }

  /** The dismissal the state allows now. */
  get dismissAction(): ConveySheetDismissAction {
    return conveySheetDismissAction(this.state)
  }

  /**
   * Asks to close the sheet, as Escape does. Where the state allows it, fires `convey-dismiss` (and
   * clears `open` with `auto`) and returns true; while blocked or yielding fires the cancelable
   * `convey-blocked-dismiss` (unless prevented, the sheet refuses: one shake and the reason) and returns false.
   */
  dismiss(): boolean {
    if (this.dismissAction === 'dismiss') {
      this.dispatchEvent(new CustomEvent('convey-dismiss', { bubbles: true, composed: true }))
      if (this.hasAttribute('auto')) this.open = false
      return true
    }
    const proceed = this.dispatchEvent(
      new CustomEvent('convey-blocked-dismiss', { detail: { reason: this.reason }, bubbles: true, composed: true, cancelable: true }),
    )
    if (!proceed) return false
    if (this.state === ConveyState.Blocked) void this.refuse()
    else this.#shake()
    return false
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#sheet
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['navigate', 'group', 'separate', 'interrupt', 'locate']
  }

  /** The reason, while there is one to say; "open" is the dialog's own role. */
  protected override describe(): string | null {
    const description = conveySheetStateDescription(this.state, this.labels)
    return description === 'open' ? null : description
  }

  /** A sheet is not a button: it never squeezes under a press. */
  protected override setPressing(_on: boolean): void {}

  protected override stateChanged(): void {
    if (this.#started) this.#render()
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render()
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['open', 'heading', 'origin', 'originKey'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    super.connectedCallback()
    this.#started = true
    this.#shown = undefined
    this.#render()
    this.#applyOpen(false)
    this.#arrange()
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#geometry())
      this.#resize.observe(this)
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#resize?.disconnect()
    this.#resize = undefined
    applyYieldFill(this.#loadFill, false, grammarOf(this), undefined, false)
    this.#loading = false
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'open') this.#applyOpen(true)
    else if (name === 'heading') this.#render()
    else if (name === 'origin' || name === 'origin-key') this.#geometry()
  }

  /** Lays the three arriving items out for how many there are (actions are the third, when given). */
  #arrange(): void {
    const hasActions = this.#actionsSlot.assignedNodes({ flatten: true }).length > 0
    this.#actions.hidden = !hasActions
    const count = hasActions ? 3 : 2
    for (const item of this.shadowRoot!.querySelectorAll<HTMLElement>('.arrival')) {
      const { start, span } = conveyStaggerTerms(Number(item.dataset.i), count, SHEET_ARRIVAL_SHARE)
      item.style.setProperty('--cv-start', String(start))
      item.style.setProperty('--cv-span', String(span))
    }
  }

  /** Where the reveal circle is centred and how far it has to reach, in the sheet's own px. */
  #geometry(): void {
    const rect = this.getBoundingClientRect()
    const width = this.offsetWidth
    const height = this.offsetHeight
    if (width === 0 || height === 0) return
    const sx = rect.width > 0 ? rect.width / width : 1
    const sy = rect.height > 0 ? rect.height / height : 1
    const key = this.originKey
    const bounds = key === null ? undefined : nearestOriginRegistry(this)?.boundsFor(key)
    const anchor = bounds ? { x: (bounds.x + bounds.width / 2) / sx, y: (bounds.y + bounds.height / 2) / sy } : null
    const topLeft = bounds ? { x: rect.left / sx, y: rect.top / sy } : null
    const size = { width, height }
    const centre = conveySheetOriginPx(size, this.origin, anchor, topLeft)
    this.style.setProperty('--cv-cx', `${centre.x}px`)
    this.style.setProperty('--cv-cy', `${centre.y}px`)
    this.style.setProperty('--cv-far', `${conveySheetRevealRadius(size, centre, 1)}px`)
  }

  #applyOpen(animate: boolean): void {
    const open = this.open
    if (this.#shown === open) return
    this.#shown = open
    const token = ++this.#token
    if (open) {
      this.removeAttribute('data-closed')
      this.#geometry()
      const active = deepActiveElement()
      this.#opener = active && !this.contains(active) && active !== this ? active : null
      this.#sheet.focus({ preventScroll: true })
    }
    const anim = animateProgress(this, P, open ? 1 : 0, meaningSpec(this, open ? 'navigate' : 'dismiss'), animate)
    const done = (): void => {
      if (token !== this.#token || this.open) return
      this.setAttribute('data-closed', '')
    }
    if (!open) {
      const active = deepActiveElement()
      const returning = this.#opener
      this.#opener = null
      if (active && (this.contains(active) || this.shadowRoot!.contains(active)) && returning?.isConnected) {
        returning.focus({ preventScroll: true })
      }
    }
    if (open) return
    if (anim) anim.finished.then(done, () => undefined)
    else done()
  }

  #render(): void {
    this.#title.textContent = this.heading
    const caption = conveyDisclosureCaption(this.state, this.labels)
    this.#caption.hidden = caption === null
    this.#caption.textContent = caption ?? ''
    const loading = this.state === ConveyState.Yielding
    if (loading !== this.#loading) {
      this.#loading = loading
      this.#load.hidden = !loading
      applyYieldFill(this.#loadFill, loading, grammarOf(this), ConveyColorVar.InverseOnSurface)
    }
  }

  #shake(): void {
    const grammar = grammarOf(this)
    const ms = refuseMillis(grammar)
    const frames = refuseShakeKeyframes(REFUSE_SHAKE_AMPLITUDE_PX, ms)
    if (frames.length > 0) safeAnimate(this, frames, { duration: ms, composite: 'add' })
  }
}

/** The element that has focus, looking through open shadow roots. */
function deepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active instanceof HTMLElement ? active : null
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-sheet')) {
  customElements.define('convey-sheet', ConveySheetElement)
}
