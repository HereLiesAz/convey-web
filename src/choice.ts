import { ConveyElementBase } from './base.js'
import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { announce, nearestEscortRegistry, type ConveyGate } from './escort.js'
import { ConveyState, conveyInPlaceReason, refuseMillis, type ConveyLabels } from './state.js'
import { applyStateMotion, attachFocusRing, type ConveyStateMotionHandle } from './state-motion.js'
import { animateTogether, meaningTiming } from './input-support.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyShape, followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import './input-message.js'

/** Whether a `<convey-choice>` picks one option or any number (convey's `ConveyChoiceMode`). */
export type ConveyChoiceMode = 'one' | 'many'

/**
 * One option in a `<convey-choice>` (convey's `ConveyChoiceOption`).
 *
 * `key` is its stable identity (the selection is a set of keys); `label` what it says;
 * `blockedReason`, if non-null, means the option cannot be chosen yet, and this is why (shown on the
 * row; a press on the row refuses instead of choosing); `gate`, if set, blocks the option while its
 * `isSatisfied()` is false (the reason is then `blockedReason`, or the group's `labels.blocked`), and a
 * press on it escorts to where the gate lives.
 */
export interface ConveyChoiceOption {
  readonly key: string
  readonly label: string
  readonly blockedReason?: string | null
  readonly gate?: ConveyGate | null
}

/** Whether `option` cannot be chosen: it names a reason, its gate is unsatisfied, or the whole group is `blocked` (convey's `conveyChoiceOptionBlocked`). */
export function conveyChoiceOptionBlocked(option: ConveyChoiceOption, groupState: ConveyState): boolean {
  return (
    groupState === ConveyState.Blocked ||
    (option.blockedReason !== undefined && option.blockedReason !== null) ||
    option.gate?.isSatisfied() === false
  )
}

/**
 * The reason a blocked `option` says: its own `blockedReason`, else the group's `labels.blocked`,
 * else nothing. Null when the option is not blocked or has no words to say (convey's `conveyChoiceOptionReason`).
 */
export function conveyChoiceOptionReason(
  option: ConveyChoiceOption,
  groupState: ConveyState,
  labels: ConveyLabels,
): string | null {
  if (!conveyChoiceOptionBlocked(option, groupState)) return null
  const text = option.blockedReason ?? labels.blocked
  return text != null && text.trim() !== '' ? text : null
}

/** What pressing a row does (convey's `ConveyChoiceTap`): choose this selection, refuse (and escort), or nothing. */
export type ConveyChoiceTap =
  | { readonly kind: 'select'; readonly selection: ReadonlySet<string> }
  | { readonly kind: 'refuse' }
  | { readonly kind: 'ignore' }

/**
 * What a press on `option` does (convey's `conveyChoiceTap`). A `yielding` group takes no choices; a
 * blocked option refuses; otherwise `one` selects it (pressing the only selected option again changes
 * nothing) and `many` toggles it.
 */
export function conveyChoiceTap(
  selected: ReadonlySet<string>,
  option: ConveyChoiceOption,
  mode: ConveyChoiceMode,
  blocked: boolean,
  groupState: ConveyState,
): ConveyChoiceTap {
  if (groupState === ConveyState.Yielding) return { kind: 'ignore' }
  if (blocked) return { kind: 'refuse' }
  if (mode === 'one') {
    if (selected.size === 1 && selected.has(option.key)) return { kind: 'ignore' }
    return { kind: 'select', selection: new Set([option.key]) }
  }
  if (selected.has(option.key)) {
    const next = new Set(selected)
    next.delete(option.key)
    return { kind: 'select', selection: next }
  }
  return { kind: 'select', selection: new Set([...selected, option.key]) }
}

/**
 * The selection a group draws: in `one`, at most one key, the first in `options` order that is
 * selected (the page may have switched modes with several selected); in `many`, `selected` unchanged
 * (convey's `conveyChoiceCoerceSelection`).
 */
export function conveyChoiceCoerceSelection(
  selected: ReadonlySet<string>,
  mode: ConveyChoiceMode,
  options: readonly ConveyChoiceOption[],
): ReadonlySet<string> {
  if (mode === 'many') return selected
  const first = options.find((o) => selected.has(o.key))
  return first ? new Set([first.key]) : new Set()
}

/**
 * The state a row's motion plays: refused (just pressed while blocked) shakes, blocked leans toward
 * its gate, held squeezes, anything else is still. Selection has no engine motion; the mark morphs
 * instead (convey's `conveyChoiceRowMotion`).
 */
export function conveyChoiceRowMotion(blocked: boolean, refused: boolean, pressed: boolean): ConveyState {
  if (refused) return ConveyState.Refused
  if (blocked) return ConveyState.Blocked
  if (pressed) return ConveyState.Pressed
  return ConveyState.Rest
}

/**
 * An option written in markup: `<convey-option key="sticker" blocked-reason="Needs Pro">Sticker</convey-option>`
 * inside a `<convey-choice>`. It draws nothing itself; the choice reads it. `gate` (a JS property, a
 * `ConveyGate`) blocks it while unmet. Attributes: `key` (default its text), `blocked-reason`.
 */
export class ConveyChoiceOptionElement extends ConveyElementBase {
  #gate: ConveyGate | null = null

  connectedCallback(): void {
    upgradeProperties(this, ['gate'])
    this.style.display = 'none'
  }

  get key(): string {
    return this.getAttribute('key') ?? this.label
  }

  get label(): string {
    return (this.textContent ?? '').trim()
  }

  get blockedReason(): string | null {
    return this.getAttribute('blocked-reason')
  }

  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value ?? null
    ;(this.parentElement as Partial<ConveyChoiceElement> | null)?.refresh?.()
  }
}

type Row = {
  key: string
  el: HTMLElement
  mark: HTMLElement
  parts: HTMLElement[]
  text: HTMLElement
  reason: HTMLElement
  motion: ConveyStateMotionHandle
  detach: Array<() => void>
  pressed: boolean
  refusedTimer: ReturnType<typeof setTimeout> | undefined
  option: ConveyChoiceOption
}

const CHECK = '<path class="check" d="M5 12 L10 17 L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
const DOT = '<circle class="dot" cx="12" cy="12" r="6.67" fill="currentColor"/>'
const LOCK =
  '<g class="lock" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
  '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11 V8 A4 4 0 0 1 16 8 V11"/></g>'

/**
 * A group of options to choose from, one-of or many-of: the web port of convey's `ConveyChoice`. It
 * replaces the greyed-out radio button and the checkbox with a tooltip that says "upgrade to unlock".
 *
 * ```html
 * <convey-choice label="Formats" mode="many" value="print">
 *   <convey-option key="print">Print</convey-option>
 *   <convey-option key="poster">Poster</convey-option>
 *   <convey-option key="sticker" blocked-reason="Needs Pro">Sticker</convey-option>
 * </convey-choice>
 * ```
 *
 * - The mark itself changes shape: round for `one`, square for `many`, and morphs between them when
 *   `mode` changes (`morph`).
 * - Selected is a morph, not a second highlight: the row's fill and the mark's fill move to the tone,
 *   and a check (many) or a dot (one) appears in the mark.
 * - A blocked option is never greyed out. It leans toward its gate, shows a lock in its mark and carries
 *   its reason on the row. Pressing it shakes the row once (`refuse`), fires `convey-refuse`
 *   (`detail: { reason, key }`), says the reason and escorts to the option's gate if it has one. The row
 *   shakes on its own for that press, then rests: the one transient this element plays itself.
 * - The group's own `state` works on the whole group: `blocked` blocks every option (each says its own
 *   reason, or `labels.blocked`), `yielding` takes no choices while the group works in place,
 *   `settled` plays the engine's overshoot, and `refused` shakes the group and says `labels.refused` under
 *   it ("Pick at least one"). Pressed, focused, selected and residue draw as rest.
 *
 * The group renders the selection and the state it is handed and does not own them: it fires
 * `convey-change` (`detail: { selection, previous }`, arrays of keys) and the page sets `value`/`selection`
 * back; `auto` makes it apply the change itself, which is what plain markup wants.
 *
 * Options come from `<convey-option>` children, or from the `options` property (a list of
 * `{ key, label, blockedReason?, gate? }`, which wins). `refresh()` re-reads gates after the page's own
 * facts changed.
 *
 * Attributes: `label` (the accessible name, required), `mode` (`one`|`many`, default `many`), `value`
 * (the selected keys, whitespace separated; the `selection` property takes any keys), `auto`, plus the
 * base's `state`, `labels` and `lean`.
 *
 * Semantics: the host is a `radiogroup` (`one`) or `group` (`many`) named by `label`; each row is a
 * `radio` with `aria-checked` or a `checkbox` with `aria-checked`, focusable, answering Space and Enter.
 * Radios have one tab stop (the chosen row, else the first) and the arrow keys move focus (they do not
 * choose, so a blocked option can be reached and its reason heard without being refused); checkboxes are
 * each a tab stop. A blocked row is never disabled: its `aria-description` is the reason (or "locked").
 * The in-place group message is spoken once, by the base's live region; a refused press on a row is
 * spoken the same way. Rows are at least 52px tall (never under 48px). Shape: rows follow `control`.
 */
export class ConveyChoiceElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'label', 'mode', 'value']
  }

  static get bodyTemplate(): string {
    return `
      <div class="rows" part="rows"></div>
      <convey-input-message class="message" part="message" aria-hidden="true"></convey-input-message>
      <div class="said" role="status" aria-live="polite" aria-atomic="false"></div>`
  }

  static get stylesheet(): string {
    return `
      :host { display: block; color: ${ConveyColorVar.OnSurface}; }
      :host([hidden]) { display: none; }
      .rows { display: flex; flex-direction: column; gap: 6px; }
      .row {
        position: relative; display: flex; align-items: center; gap: 14px; box-sizing: border-box;
        width: 100%; max-width: 340px; min-height: max(var(--convey-control-height, 52px), 48px); padding: 0 14px;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.SurfaceContainerHigh}; color: ${ConveyColorVar.OnSurface};
        cursor: pointer; outline: none; user-select: none; -webkit-tap-highlight-color: transparent;
      }
      .row[data-chosen] { background: color-mix(in srgb, ${ConveyColorVar.SurfaceContainerHigh} 70%, ${ConveyColorVar.Primary} 30%); }
      .mark {
        flex: none; width: 28px; height: 28px; box-sizing: border-box; display: grid; place-items: center;
        border-radius: 8px; background: ${ConveyColorVar.Surface}; color: ${ConveyColorVar.OnSurface};
      }
      .row[data-mode="one"] .mark { border-radius: 14px; }
      .row[data-chosen] .mark { background: ${ConveyColorVar.Primary}; color: ${ConveyColorVar.OnPrimary}; }
      .mark svg { width: 18px; height: 18px; overflow: visible; }
      .check, .dot, .lock { opacity: 0; transform: scale(0.5); transform-box: fill-box; transform-origin: center; }
      .row[data-chosen][data-mode="many"] .check, .row[data-chosen][data-mode="one"] .dot, .row[data-blocked] .lock {
        opacity: 1; transform: none;
      }
      .row[data-blocked] .check, .row[data-blocked] .dot { opacity: 0; transform: scale(0.5); }
      .row[data-blocked] .mark { color: ${ConveyColorVar.OnSurface}; }
      .text { font-size: 15px; font-weight: 800; letter-spacing: 0.6px; }
      .reason {
        margin-inline-start: auto; font-size: 11px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase;
        color: ${ConveyColorVar.OnSurfaceVariant};
      }
      .row .ring {
        position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; pointer-events: none;
        border: 3px solid ${ConveyColorVar.OnSurface}; opacity: 0; clip-path: none;
      }
      .message { margin: 0; }
      .said {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; border: 0;
      }
      /* Each row has its own ring; the group has none. The fill covers the group in the surface's shape. */
      .body ~ .ring { display: none; }
      .fillbox { ${followShape('surface', ConveyShape.Medium.borderRadius!)} }
      .fill { background-color: color-mix(in srgb, ${ConveyColorVar.Primary} 18%, transparent) !important; }
    `
  }

  #rowsBox: HTMLElement
  #message: HTMLElement & { text: string | null }
  #said: HTMLElement
  #rows = new Map<string, Row>()
  #options: readonly ConveyChoiceOption[] | undefined
  #selection: string[] | undefined
  #observer: MutationObserver | undefined
  #started = false
  #roleSet = false
  #pending = false

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#rowsBox = root.querySelector('.rows')!
    this.#message = root.querySelector('.message')!
    this.#said = root.querySelector('.said')!
  }

  /** The options: the `options` property if set, else the `<convey-option>` children. */
  get options(): readonly ConveyChoiceOption[] {
    if (this.#options) return this.#options
    // Read by tag and attribute, not by class: a child that has not upgraded yet (innerHTML upgrades
    // the parent first) must still be an option.
    return [...this.children]
      .filter((c) => c.localName === 'convey-option')
      .map((c) => {
        const label = (c.textContent ?? '').trim()
        return {
          key: c.getAttribute('key') ?? label,
          label,
          blockedReason: c.getAttribute('blocked-reason'),
          gate: (c as { gate?: ConveyGate | null }).gate ?? null,
        }
      })
  }

  set options(next: readonly ConveyChoiceOption[] | undefined) {
    this.#options = next
    if (this.#started) this.#render(true)
  }

  /** The selected keys: the property if set, else the `value` attribute's words. */
  get selection(): string[] {
    if (this.#selection) return [...this.#selection]
    return (this.getAttribute('value') ?? '').split(/\s+/).filter((k) => k !== '')
  }

  set selection(next: readonly string[] | undefined) {
    this.#selection = next === undefined ? undefined : [...next]
    if (this.#started) this.#render(true)
  }

  /** `one` or `many` (the default). */
  get mode(): ConveyChoiceMode {
    return this.getAttribute('mode')?.trim().toLowerCase() === 'one' ? 'one' : 'many'
  }

  set mode(next: ConveyChoiceMode) {
    this.setAttribute('mode', next)
  }

  /** The accessible name of the group. */
  get groupLabel(): string {
    return this.getAttribute('label') ?? ''
  }

  set groupLabel(next: string) {
    this.setAttribute('label', next)
  }

  /** Re-reads options, gates and selection (a gate's fact changed, or a child's text did). */
  refresh(): void {
    if (this.#started) this.#render(true)
  }

  protected get jobs(): readonly ConveyJob[] {
    return ['group', 'report', 'warn', 'invite']
  }

  /** A press squeezes the row under the finger, never the whole group. */
  protected override setPressing(_on: boolean): void {}

  protected override stateChanged(): void {
    this.#message.text = conveyInPlaceReason(this.state, this.labels)
    if (this.#started) this.#render(true)
  }

  protected override labelsChanged(): void {
    this.#message.text = conveyInPlaceReason(this.state, this.labels)
    if (this.#started) this.#render(true)
  }

  override connectedCallback(): void {
    upgradeProperties(this, ['options', 'selection', 'mode', 'groupLabel'])
    // The group leans nowhere itself: each blocked row leans toward its own gate.
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '0')
    super.connectedCallback()
    this.#applyGroupSemantics()
    this.#render(false)
    this.#started = true
    this.#observer = new MutationObserver(() => this.#scheduleRender())
    this.#observer.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['key', 'blocked-reason'] })
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#observer?.disconnect()
    this.#observer = undefined
    for (const row of this.#rows.values()) this.#dropRow(row)
    this.#rows.clear()
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'value') this.#selection = undefined
    if (name === 'label' || name === 'mode') this.#applyGroupSemantics()
    if (name === 'label' || name === 'mode' || name === 'value') this.#render(true)
  }

  // -- Internals --------------------------------------------------------------------------------

  #scheduleRender(): void {
    if (this.#pending) return
    this.#pending = true
    queueMicrotask(() => {
      this.#pending = false
      if (this.#started) this.#render(true)
    })
  }

  #applyGroupSemantics(): void {
    const role = this.mode === 'one' ? 'radiogroup' : 'group'
    if (!this.hasAttribute('role') || this.#roleSet) {
      this.setAttribute('role', role)
      this.#roleSet = true
    }
    const label = this.getAttribute('label')
    if (label !== null) this.setAttribute('aria-label', label)
  }

  #drawn(options: readonly ConveyChoiceOption[]): ReadonlySet<string> {
    return conveyChoiceCoerceSelection(new Set(this.selection), this.mode, options)
  }

  #makeRow(option: ConveyChoiceOption): Row {
    const el = document.createElement('div')
    el.className = 'row'
    el.setAttribute('part', 'row')
    el.innerHTML =
      '<span class="mark" part="mark"><svg viewBox="0 0 24 24" aria-hidden="true">' +
      CHECK + DOT + LOCK +
      '</svg></span><span class="text" part="text"></span><span class="reason" part="reason" aria-hidden="true"></span>' +
      '<span class="ring" aria-hidden="true"></span>'
    const row: Row = {
      key: option.key,
      el,
      mark: el.querySelector('.mark')!,
      parts: [el.querySelector('.check')!, el.querySelector('.dot')!, el.querySelector('.lock')!] as unknown as HTMLElement[],
      text: el.querySelector('.text')!,
      reason: el.querySelector('.reason')!,
      motion: applyStateMotion(el, ConveyState.Rest, { lean: 8, grammar: () => grammarOf(this) }),
      detach: [],
      pressed: false,
      refusedTimer: undefined,
      option,
    }
    row.detach.push(attachFocusRing(el, el.querySelector('.ring')!, () => grammarOf(this)))
    el.addEventListener('click', () => this.#activate(row))
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      this.#setPressed(row, true)
      const up = (): void => this.#setPressed(row, false)
      window.addEventListener('pointerup', up, { once: true })
      window.addEventListener('pointercancel', up, { once: true })
    })
    el.addEventListener('keydown', (e) => this.#onKey(row, e))
    el.addEventListener('keyup', (e) => {
      if (e.key !== ' ') return
      e.preventDefault()
      this.#setPressed(row, false)
      this.#activate(row)
    })
    el.addEventListener('focus', () => this.#roveTo(row))
    return row
  }

  #dropRow(row: Row): void {
    clearTimeout(row.refusedTimer)
    for (const off of row.detach) off()
    row.motion.destroy()
    row.el.remove()
  }

  #setPressed(row: Row, on: boolean): void {
    row.pressed = on
    this.#applyRowMotion(row)
  }

  #applyRowMotion(row: Row): void {
    const blocked = conveyChoiceOptionBlocked(row.option, this.state)
    row.motion.update(conveyChoiceRowMotion(blocked, row.refusedTimer !== undefined, row.pressed))
  }

  /** Brings the rows, marks, motion and roving tab stop in line with the options, selection, mode and state. */
  #render(animate: boolean): void {
    const options = this.options
    const drawn = this.#drawn(options)
    const mode = this.mode
    const state = this.state
    const keys = new Set(options.map((o) => o.key))
    for (const [key, row] of this.#rows) {
      if (!keys.has(key)) {
        this.#dropRow(row)
        this.#rows.delete(key)
      }
    }
    let previous: HTMLElement | null = null
    for (const option of options) {
      let row = this.#rows.get(option.key)
      const created = row === undefined
      if (!row) {
        row = this.#makeRow(option)
        this.#rows.set(option.key, row)
      }
      row.option = option
      if (created) this.#rowsBox.append(row.el)
      // Keep DOM order equal to option order without disturbing a focused row.
      const want: Element | null = previous ? previous.nextElementSibling : this.#rowsBox.firstElementChild
      if (want !== row.el) this.#rowsBox.insertBefore(row.el, want)
      previous = row.el

      const blocked = conveyChoiceOptionBlocked(option, state)
      const chosen = drawn.has(option.key) && !blocked
      const reason = conveyChoiceOptionReason(option, state, this.labels)
      row.text.textContent = option.label
      row.reason.textContent = blocked && reason !== null ? reason : ''
      row.el.setAttribute('role', mode === 'one' ? 'radio' : 'checkbox')
      row.el.setAttribute('aria-checked', String(drawn.has(option.key)))
      if (blocked) row.el.setAttribute('aria-description', reason ?? 'locked')
      else row.el.removeAttribute('aria-description')

      const wantChosen = chosen
      const same =
        row.el.hasAttribute('data-chosen') === wantChosen &&
        row.el.hasAttribute('data-blocked') === blocked &&
        row.el.getAttribute('data-mode') === mode
      if (!same) {
        animateTogether(
          [
            [row.el, ['backgroundColor']],
            [row.mark, ['backgroundColor', 'borderRadius', 'color']],
            ...row.parts.map((p) => [p, ['opacity', 'transform']] as const),
          ],
          () => {
            row.el.toggleAttribute('data-chosen', wantChosen)
            row.el.toggleAttribute('data-blocked', blocked)
            row.el.setAttribute('data-mode', mode)
          },
          { ...meaningTiming(this, 'morph'), animate: animate && !created },
        )
      }
      this.#applyRowMotion(row)
    }
    this.#message.text = conveyInPlaceReason(state, this.labels)
    this.#roveTabStops(drawn)
  }

  /** Radios: one tab stop (the chosen row, else the first). Checkboxes: every row. */
  #roveTabStops(drawn: ReadonlySet<string>, focus?: Row): void {
    const rows = [...this.#rows.values()]
    if (this.mode === 'many') {
      for (const row of rows) row.el.tabIndex = 0
      return
    }
    const stop = focus ?? rows.find((r) => drawn.has(r.key)) ?? rows[0]
    for (const row of rows) row.el.tabIndex = row === stop ? 0 : -1
  }

  #roveTo(row: Row): void {
    if (this.mode === 'one') this.#roveTabStops(new Set(), row)
  }

  #onKey(row: Row, e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Enter') {
      e.preventDefault()
      this.#activate(row)
      return
    }
    if (e.key === ' ') {
      e.preventDefault()
      this.#setPressed(row, true)
      return
    }
    const rows = [...this.#rows.values()]
    const at = rows.indexOf(row)
    const rtl = getComputedStyle(this).direction === 'rtl'
    let to: number
    if (e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) to = (at + 1) % rows.length
    else if (e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) to = (at - 1 + rows.length) % rows.length
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = rows.length - 1
    else return
    e.preventDefault()
    rows[to]?.el.focus()
  }

  /** A press on a row: choose, or refuse and escort. */
  #activate(row: Row): void {
    const options = this.options
    const option = options.find((o) => o.key === row.key) ?? row.option
    const state = this.state
    const blocked = conveyChoiceOptionBlocked(option, state)
    const drawn = this.#drawn(options)
    const tap = conveyChoiceTap(drawn, option, this.mode, blocked, state)
    if (tap.kind === 'ignore') return
    if (tap.kind === 'select') {
      const previous = this.selection
      const selection = [...tap.selection]
      if (this.hasAttribute('auto')) this.selection = selection
      this.dispatchEvent(new CustomEvent('convey-change', { detail: { selection, previous }, bubbles: true, composed: true }))
      return
    }
    const reason = conveyChoiceOptionReason(option, state, this.labels)
    clearTimeout(row.refusedTimer)
    const done = (): void => {
      row.refusedTimer = undefined
      this.#applyRowMotion(row)
    }
    row.refusedTimer = setTimeout(done, refuseMillis(grammarOf(this)))
    this.#applyRowMotion(row)
    announce(this.#said, reason ?? 'locked')
    this.dispatchEvent(new CustomEvent('convey-refuse', { detail: { reason, key: option.key }, bubbles: true, composed: true }))
    if (option.gate) void nearestEscortRegistry(this)?.escortTo(option.gate.identity)
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-option')) customElements.define('convey-option', ConveyChoiceOptionElement)
  if (!customElements.get('convey-choice')) customElements.define('convey-choice', ConveyChoiceElement)
}
