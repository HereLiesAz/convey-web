import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyState, acceptsAct, type ConveyLabels } from './state.js'
import { applyYieldFill, attachFocusRing } from './state-motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import { focusRingCss } from './input-support.js'
import {
  CONTROL_HEIGHT_CSS,
  MIN_TOUCH_TARGET_PX,
  animateProgress,
  meaningSpec,
  observeNaturalHeight,
  registerProgress,
} from './overlay-support.js'
import type { ConveyJob } from './employment.js'

/** What a disclosure draws for a given `expanded` flag and state (convey's `ConveyDisclosurePhase`). */
export interface ConveyDisclosurePhase {
  /** Whether the body's room is open (it opens for `yielding`, so the load bar has somewhere to be). */
  readonly roomOpen: boolean
  /** Whether the content itself is showing. */
  readonly contentShown: boolean
  /** Whether the load bar runs. */
  readonly loading: boolean
  /** Whether the lock replaces the plus/minus. */
  readonly locked: boolean
}

/**
 * The phase for `expanded` and `state` (convey's `conveyDisclosurePhase`). Open is not a state of its own,
 * it is the `expanded` flag, so the nine states stay the nine states: `yielding` opens the room and loads,
 * `blocked` and `refused` lock and stay closed whatever `expanded` says, every other state renders `expanded`.
 */
export function conveyDisclosurePhase(expanded: boolean, state: ConveyState): ConveyDisclosurePhase {
  switch (state) {
    case ConveyState.Yielding:
      return { roomOpen: true, contentShown: false, loading: true, locked: false }
    case ConveyState.Blocked:
    case ConveyState.Refused:
      return { roomOpen: false, contentShown: false, loading: false, locked: true }
    default:
      return { roomOpen: expanded, contentShown: expanded, loading: false, locked: false }
  }
}

/** What pressing a disclosure's header does (convey's `ConveyDisclosureAction`). */
export type ConveyDisclosureAction = 'toggle' | 'refuse' | 'none'

/** Pressing toggles when the act is accepted, refuses when `blocked` and otherwise does nothing. */
export function conveyDisclosurePress(state: ConveyState): ConveyDisclosureAction {
  if (state === ConveyState.Blocked) return 'refuse'
  return acceptsAct(state) ? 'toggle' : 'none'
}

/** The text printed under the title, or null when the state has none to say (convey's `conveyDisclosureCaption`). */
export function conveyDisclosureCaption(state: ConveyState, labels: ConveyLabels): string | null {
  switch (state) {
    case ConveyState.Blocked:
      return labels.blocked ?? null
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? null
    case ConveyState.Yielding:
      return labels.yielding ?? null
    case ConveyState.Settled:
      return labels.settled ?? null
    default:
      return null
  }
}

/** The header's state description. Blocked and refused say why; the rest say expanded or collapsed. */
export function conveyDisclosureStateDescription(expanded: boolean, state: ConveyState, labels: ConveyLabels): string {
  switch (state) {
    case ConveyState.Blocked:
      return labels.blocked ?? 'locked'
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? 'locked'
    case ConveyState.Yielding:
      return labels.yielding ?? 'loading'
    default:
      return expanded ? 'expanded' : 'collapsed'
  }
}

/**
 * The header's drawn height in px: the control height plus 4, never under the 48 touch floor
 * (convey's `conveyDisclosureHeaderHeight`; densities are 44, 52 and 64).
 */
export function conveyDisclosureHeaderHeight(controlHeightPx: number): number {
  return Math.max(controlHeightPx, MIN_TOUCH_TARGET_PX) + 4
}

/**
 * The open set after `key` is pressed. With `exclusive` (an accordion) opening one closes the others;
 * without it, sections open and close independently. Pressing an open section closes it either way.
 */
export function conveyDisclosureToggle<K>(open: ReadonlySet<K>, key: K, exclusive: boolean): Set<K> {
  const next = new Set(open)
  if (next.has(key)) next.delete(key)
  else if (exclusive) return new Set([key])
  else next.add(key)
  return next
}

const P_ROOM = '--cv-disc-room'
const P_SHOWN = '--cv-disc-shown'
const P_OPEN = '--cv-disc-open'
const P_LOCK = '--cv-disc-lock'
const P_LOAD = '--cv-disc-load'
const P_CAPTION = '--cv-disc-caption'

/**
 * An expand/collapse section: the web port of convey's `ConveyDisclosure`. It replaces the accordion
 * that snaps open, the disabled "premium" header that does nothing when tapped, and the spinner that
 * appears beside content which has to load first.
 *
 * ```html
 * <convey-disclosure heading="Warranty" state="blocked" labels='{"blocked":"Needs a Pro plan to read in full"}'>
 *   Two years, parts and labour.
 * </convey-disclosure>
 * ```
 *
 * Opening is `reveal`: the body never teleports and never needs a measured height, because the room it
 * occupies is a fraction (0 to 1) of its own natural height. The plus morphs into a minus (`morph`).
 *
 * - `rest`, `focused`, `pressed`, `selected`, `settled` and `residue` render `expanded` as given.
 * - `yielding` is "opening content that has to load": the room opens, a bar fills in it (`yield`) and the
 *   content waits. Hand the state back as `rest` with `expanded` when the content is ready.
 * - `blocked` cannot open. The header leans, a lock replaces the plus and the reason (`labels.blocked`) is
 *   printed under the title and published to semantics. A press refuses (one shake, `convey-refuse`).
 * - `refused` shakes once and keeps the lock and the reason (`labels.refused`, falling back to `blocked`).
 *
 * The element renders the state and `expanded` it is handed and does not own them: a press fires
 * `convey-toggle` (`detail: { expanded }`, the value it asks for) and the page sets `expanded`; `auto`
 * makes the element apply it itself, which is what plain markup wants. For an accordion keep a `Set` of
 * open keys and update it with `conveyDisclosureToggle`.
 *
 * Attributes: `heading` (the header text, convey's `title`: the web's `title` attribute is a tooltip),
 * `expanded`, `auto`, plus the base's `state`, `labels` and `lean` (default 8). Content is the element's
 * children. Parts: `root`, `header`, `title`, `caption`, `room`, `content`, `ring`.
 *
 * Semantics: the header is a real `<button>` with `aria-expanded` (true while the room is open) and
 * `aria-controls`; while blocked, refused or yielding its `aria-description` is the reason (or "locked" /
 * "loading"), `aria-busy` while yielding, and the base's polite live region speaks a reason when it
 * appears. It is never disabled. Content of a closed section is `inert` and `aria-hidden`. The header is at
 * least 56px tall (control height plus 4, never under 52). Shape: the surface follows `surface`.
 */
export class ConveyDisclosureElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'heading', 'expanded', 'auto']
  }

  static get bodyTemplate(): string {
    return `
      <div class="root" part="root">
        <button class="header" part="header" type="button" aria-controls="content" aria-expanded="false">
          <span class="titles">
            <span class="title" part="title"></span>
            <span class="captionbox"><span class="caption" part="caption" aria-hidden="true"></span></span>
          </span>
          <svg class="glyph" viewBox="0 0 18 18" aria-hidden="true">
            <line class="h" x1="1.5" y1="9" x2="16.5" y2="9" />
            <line class="v" x1="1.5" y1="9" x2="16.5" y2="9" />
            <g transform="scale(0.75)"><g class="lockg">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11 V8 A4 4 0 0 1 16 8 V11" />
            </g></g>
          </svg>
          <span class="focusring" part="ring" aria-hidden="true"></span>
        </button>
        <div class="room" part="room"><div class="inner">
          <div class="load" hidden aria-hidden="true"><div class="loadfill"></div></div>
          <div class="content" id="content" part="content"><slot></slot></div>
        </div></div>
      </div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: block; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]) { display: none; }
      .fillbox { display: none; }
      .root {
        position: relative; overflow: hidden; box-sizing: border-box;
        ${followShape('surface', ConveyShape.ExtraLarge.borderRadius!)}
        background: ${ConveyColorVar.SurfaceContainerHigh};
      }
      .header {
        position: relative; display: flex; align-items: center; gap: 12px; box-sizing: border-box; width: 100%; margin: 0;
        min-height: calc(${CONTROL_HEIGHT_CSS} + 4px); padding: 0 20px; border: 0; border-radius: inherit; clip-path: none;
        background: transparent; color: ${ConveyColorVar.OnSurface}; font: inherit; text-align: start; cursor: pointer;
        -webkit-tap-highlight-color: transparent; outline: none;
      }
      .titles { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; padding: 8px 0; }
      .title { font-size: 16px; line-height: 22px; font-weight: 800; letter-spacing: 0.03em; }
      .captionbox {
        height: calc(var(--cv-natural, 0px) * clamp(0, var(${P_CAPTION}), 1)); overflow: hidden;
        opacity: clamp(0, var(${P_CAPTION}), 1);
      }
      .caption { display: block; font-size: 13px; line-height: 18px; font-weight: 600; color: ${ConveyColorVar.OnSurfaceVariant}; }
      .glyph { flex: none; width: 18px; height: 18px; overflow: visible; color: ${ConveyColorVar.OnSurface}; }
      .h, .v { stroke: currentColor; stroke-width: 3; stroke-linecap: round; }
      .h { opacity: calc(1 - clamp(0, var(${P_LOCK}), 1)); }
      .v {
        transform-box: view-box; transform-origin: 9px 9px;
        transform: rotate(calc(90deg * clamp(0, 1 - var(${P_OPEN}), 1)));
        opacity: calc(clamp(0, 1 - var(${P_OPEN}), 1) * (1 - clamp(0, var(${P_LOCK}), 1)));
      }
      .lockg {
        fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round;
        transform-box: view-box; transform-origin: 12px 12px;
        transform: scale(calc(0.5 + 0.5 * clamp(0, var(${P_LOCK}), 1))); opacity: clamp(0, var(${P_LOCK}), 1);
      }
      .room { height: calc(var(--cv-natural, 0px) * clamp(0, var(${P_ROOM}), 1)); overflow: hidden; }
      .root[data-no-natural] .room { height: auto; }
      .root[data-no-natural][data-closed] .room { display: none; }
      .load { position: relative; height: 4px; overflow: hidden; opacity: clamp(0, var(${P_LOAD}), 1); }
      .load[hidden] { display: none; }
      .loadfill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; background: ${ConveyColorVar.Primary}; }
      .content {
        padding: 0 20px 18px; color: ${ConveyColorVar.OnSurfaceVariant};
        opacity: clamp(0, var(${P_SHOWN}), 1); transform: translateY(calc(-6px * (1 - clamp(0, var(${P_SHOWN}), 1))));
      }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #root: HTMLElement
  #header: HTMLButtonElement
  #title: HTMLElement
  #caption: HTMLElement
  #captionBox: HTMLElement
  #room: HTMLElement
  #inner: HTMLElement
  #content: HTMLElement
  #load: HTMLElement
  #loadFill: HTMLElement
  #stopRoom: (() => void) | undefined
  #stopCaption: (() => void) | undefined
  #detachRing: (() => void) | undefined
  #lastCaption = ''
  #started = false
  #headerDown = false
  #phase: ConveyDisclosurePhase | undefined
  #hadCaption: boolean | undefined
  #loadToken = 0

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#root = root.querySelector('.root')!
    this.#header = root.querySelector('.header')!
    this.#title = root.querySelector('.title')!
    this.#caption = root.querySelector('.caption')!
    this.#captionBox = root.querySelector('.captionbox')!
    this.#room = root.querySelector('.room')!
    this.#inner = root.querySelector('.inner')!
    this.#content = root.querySelector('.content')!
    this.#load = root.querySelector('.load')!
    this.#loadFill = root.querySelector('.loadfill')!
    registerProgress(P_ROOM, P_SHOWN, P_OPEN, P_LOCK, P_LOAD, P_CAPTION)
    this.#header.addEventListener('pointerdown', () => (this.#headerDown = true))
    this.#header.addEventListener('click', () => this.#press())
  }

  /** The header text (the `heading` attribute). */
  get heading(): string {
    return this.getAttribute('heading') ?? this.labels.rest ?? ''
  }

  set heading(value: string) {
    this.setAttribute('heading', value)
  }

  /** Whether the body is open. Owned by the page unless `auto`. */
  get expanded(): boolean {
    return this.hasAttribute('expanded')
  }

  set expanded(on: boolean) {
    this.toggleAttribute('expanded', Boolean(on))
  }

  /** What the element draws now. */
  get phase(): ConveyDisclosurePhase {
    return conveyDisclosurePhase(this.expanded, this.state)
  }

  protected override get semanticsTarget(): HTMLElement {
    return this.#header
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['report', 'group', 'separate', 'progress', 'invite']
  }

  /** The state's words when there are some to say; open or closed is `aria-expanded`'s to say. */
  protected override describe(): string | null {
    const state = this.state
    if (state !== ConveyState.Blocked && state !== ConveyState.Refused && state !== ConveyState.Yielding) return null
    return conveyDisclosureStateDescription(this.expanded, state, this.labels)
  }

  /** Only a press on the header squeezes the section, as in convey (the body is not a button). */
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
    upgradeProperties(this, ['heading', 'expanded'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '8')
    super.connectedCallback()
    this.#stopRoom = observeNaturalHeight(this.#inner, this.#room)
    this.#stopCaption = observeNaturalHeight(this.#caption, this.#captionBox)
    this.#root.toggleAttribute('data-no-natural', this.#room.getAttribute('data-natural') === 'auto')
    this.#detachRing = attachFocusRing(this.#header, this.shadowRoot!.querySelector('.focusring')!, () => grammarOf(this))
    this.#phase = undefined
    this.#hadCaption = undefined
    this.#started = true
    this.#render(false)
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#stopRoom?.()
    this.#stopCaption?.()
    this.#detachRing?.()
    this.#stopRoom = this.#stopCaption = this.#detachRing = undefined
    applyYieldFill(this.#loadFill, false, grammarOf(this), undefined, false)
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'heading' || name === 'expanded') {
      this.#render(name === 'expanded')
      this.publishSemantics()
    }
  }

  #press(): void {
    const action = conveyDisclosurePress(this.state)
    if (action === 'toggle') {
      const next = !this.expanded
      const event = new CustomEvent('convey-toggle', { detail: { expanded: next }, bubbles: true, composed: true })
      this.dispatchEvent(event)
      if (this.hasAttribute('auto')) this.expanded = next
    } else if (action === 'refuse') {
      this.handlePress()
    }
  }

  #render(animate: boolean): void {
    const state = this.state
    const phase = this.phase
    const before = this.#phase
    this.#phase = phase
    const caption = conveyDisclosureCaption(state, this.labels)
    if (caption !== null) this.#lastCaption = caption

    this.#title.textContent = this.heading
    this.#caption.textContent = this.#lastCaption
    this.#header.setAttribute('aria-expanded', String(phase.roomOpen))
    this.#content.toggleAttribute('inert', !phase.contentShown)
    if (phase.contentShown) this.#content.removeAttribute('aria-hidden')
    else this.#content.setAttribute('aria-hidden', 'true')
    this.#root.toggleAttribute('data-closed', !phase.roomOpen)

    const root = this.#root
    if (before === undefined || before.roomOpen !== phase.roomOpen) {
      animateProgress(root, P_ROOM, phase.roomOpen ? 1 : 0, meaningSpec(this, 'reveal'), animate)
      animateProgress(root, P_OPEN, phase.roomOpen ? 1 : 0, meaningSpec(this, 'morph'), animate)
    }
    if (before === undefined || before.contentShown !== phase.contentShown) {
      animateProgress(root, P_SHOWN, phase.contentShown ? 1 : 0, meaningSpec(this, 'reveal'), animate)
    }
    if (before === undefined || before.locked !== phase.locked) {
      animateProgress(root, P_LOCK, phase.locked ? 1 : 0, meaningSpec(this, 'morph'), animate)
    }
    const hasCaption = caption !== null
    if (this.#hadCaption !== hasCaption) {
      this.#hadCaption = hasCaption
      animateProgress(root, P_CAPTION, hasCaption ? 1 : 0, meaningSpec(this, 'morph'), animate)
    }
    if (before === undefined || before.loading !== phase.loading) {
      const token = ++this.#loadToken
      if (phase.loading) this.#load.hidden = false
      const anim = animateProgress(root, P_LOAD, phase.loading ? 1 : 0, meaningSpec(this, 'dismiss'), animate)
      applyYieldFill(this.#loadFill, phase.loading, grammarOf(this), ConveyColorVar.Primary, animate)
      const done = (): void => {
        if (token === this.#loadToken && !this.#phase?.loading) this.#load.hidden = true
      }
      if (anim) anim.finished.then(done, () => undefined)
      else done()
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-disclosure')) {
  customElements.define('convey-disclosure', ConveyDisclosureElement)
}
