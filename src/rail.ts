import { ConveyElementBase } from './base.js'
import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { announce, nearestEscortRegistry, refusalReason, type ConveyGate } from './escort.js'
import { ConveyState, refuseMillis, type ConveyLabels } from './state.js'
import { applyStateMotion, attachFocusRing, type ConveyStateMotionHandle } from './state-motion.js'
import { attachPressSqueeze, focusRingCss, meaningTiming } from './input-support.js'
import { animateChange } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'

/**
 * One step of a `<convey-rail>` (convey's `ConveyRailStep`). `gate`, while unmet, blocks the step: it
 * leans toward its gate, and pressing it (or a later step) refuses and escorts to the gate's registered
 * location. `blockedLabel` is why, in words (spoken, and used as the reason; falls back to the rail's
 * `labels.blocked`).
 */
export interface ConveyRailStep {
  readonly label: string
  readonly gate?: ConveyGate | null
  readonly blockedLabel?: string | null
}

/** Where a step is relative to the current one (convey's `RailRole`). */
export type ConveyRailRole = 'done' | 'current' | 'upcoming'

/** Every role, in convey's declaration order. */
export const ConveyRailRoles: readonly ConveyRailRole[] = Object.freeze(['done', 'current', 'upcoming'])

/** Whether step `index` is done, current or upcoming (convey's `railNodeRole`). */
export function railNodeRole(index: number, current: number): ConveyRailRole {
  if (index < current) return 'done'
  if (index === current) return 'current'
  return 'upcoming'
}

/** `current` held to `0 until count`; `count` must be positive (convey's `railClampCurrent`). */
export function railClampCurrent(current: number, count: number): number {
  if (!(count > 0)) throw new RangeError(`count must be positive, was ${count}.`)
  return Math.min(count - 1, Math.max(0, Math.trunc(current)))
}

/** Whether the line after step `index` is filled: it is once that step is done (convey's `railSegmentFilled`). */
export function railSegmentFilled(index: number, current: number): boolean {
  return index < current
}

/**
 * The state a node is rendered in (convey's `railNodeState`). A node refused by a press
 * (`refusedIndex`) shakes. Done nodes are `settled`. The current node is `selected`, or takes the rail's
 * own state when that is `yielding`, `refused` or `blocked`. A later node that is `blocked` leans.
 */
export function railNodeState(
  index: number,
  current: number,
  blocked: boolean,
  railState: ConveyState,
  refusedIndex: number | null | undefined,
): ConveyState {
  if (refusedIndex === index) return ConveyState.Refused
  if (index < current) return ConveyState.Settled
  if (index === current) {
    switch (railState) {
      case ConveyState.Yielding:
      case ConveyState.Refused:
      case ConveyState.Blocked:
        return railState
      default:
        return ConveyState.Selected
    }
  }
  return blocked ? ConveyState.Blocked : ConveyState.Rest
}

/**
 * The first blocked step standing between `current` and `index` (inclusive of `index`), or null if the way
 * is clear (convey's `railFirstBlocker`). `blocked` has one entry per step; an `index` past its end is
 * treated as its end.
 */
export function railFirstBlocker(blocked: readonly boolean[], current: number, index: number): number | null {
  if (index <= current) return null
  const last = Math.min(index, blocked.length - 1)
  for (let i = current + 1; i <= last; i++) {
    if (blocked[i]) return i
  }
  return null
}

/** What pressing a node amounts to (convey's `RailPress`). */
export type ConveyRailPress =
  | { readonly kind: 'select' }
  | { readonly kind: 'refuse'; readonly blocker: number }
  | { readonly kind: 'ignore' }

/**
 * What a press on step `index` does (convey's `railPressDecision`): nothing on the current step, a refusal
 * (and an escort) when a gate is in the way, otherwise the step is reported.
 */
export function railPressDecision(index: number, current: number, blocked: readonly boolean[]): ConveyRailPress {
  if (index === current) return { kind: 'ignore' }
  const blocker = railFirstBlocker(blocked, current, index)
  return blocker !== null ? { kind: 'refuse', blocker } : { kind: 'select' }
}

/** Why a step is blocked: its own words, else the rail's `blocked` label; null if neither (or only blanks) was given (convey's `railBlockedReason`). */
export function railBlockedReason(step: ConveyRailStep, labels: ConveyLabels): string | null {
  const text = step.blockedLabel ?? labels.blocked
  return text !== undefined && text !== null && text.trim() !== '' ? text : null
}

/** What the rail as a whole announces: "Step 2 of 4: Review" (convey's `railSummary`). */
export function railSummary(current: number, labels: readonly string[]): string {
  const index = railClampCurrent(current, labels.length)
  return `Step ${index + 1} of ${labels.length}: ${labels[index]}`
}

/** What one node says: its place, its name, where it stands, and why it is blocked or what it is doing (convey's `railNodeDescription`). */
export function railNodeDescription(
  index: number,
  count: number,
  label: string,
  role: ConveyRailRole,
  state: ConveyState,
  blocked: boolean,
  reason: string | null | undefined,
  yielding: string | null | undefined,
): string {
  let out = `Step ${index + 1} of ${count}, ${label}, ${role === 'done' ? 'done' : role === 'current' ? 'current' : 'upcoming'}`
  if (blocked) {
    out += '. Blocked'
    if (reason !== null && reason !== undefined) out += `: ${reason}`
  }
  if (role === 'current' && state === ConveyState.Yielding && yielding !== null && yielding !== undefined && yielding.trim() !== '') {
    out += `. ${yielding}`
  }
  return out
}

/**
 * One step of a rail, written in markup inside a `<convey-rail>`:
 *
 * ```html
 * <convey-rail-step blocked-label="Needs a recipient">Send</convey-rail-step>
 * ```
 *
 * Its text is the step's label; `blocked-label` says why it is blocked. `gate` (a JS property, a
 * `ConveyGate`) blocks it while unmet. It draws nothing itself: the rail reads it.
 */
export class ConveyRailStepElement extends ConveyElementBase {
  #gate: ConveyGate | null = null

  connectedCallback(): void {
    upgradeProperties(this, ['gate'])
    this.style.display = 'none'
  }

  get label(): string {
    return this.getAttribute('label') ?? (this.textContent ?? '').trim()
  }

  get blockedLabel(): string | null {
    return this.getAttribute('blocked-label')
  }

  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value ?? null
    ;(this.parentElement as Partial<ConveyRailElement> | null)?.refresh?.()
  }
}

type RailNode = {
  /** The pressable (or, without `interactive`, plain) box: it leans, shakes and overshoots. */
  el: HTMLElement
  pill: HTMLElement
  mark: HTMLElement
  unfold: HTMLElement
  text: HTMLElement
  desc: HTMLElement | undefined
  fill: HTMLElement
  motion: ConveyStateMotionHandle
  detach: Array<() => void>
  role: ConveyRailRole | undefined
  segment: HTMLElement | undefined
  segFill: HTMLElement | undefined
  filled: boolean | undefined
}

const ROLE_COLORS: Record<ConveyRailRole, readonly [container: string, content: string]> = {
  current: [ConveyColorVar.Primary, ConveyColorVar.OnPrimary],
  done: [ConveyColorVar.OnSurface, ConveyColorVar.Surface],
  upcoming: [ConveyColorVar.SurfaceContainerHigh, ConveyColorVar.OnSurface],
}

/**
 * A rail of numbered steps for a flow: the web port of convey's `ConveyRail`. Where you are, what is done
 * and what is still ahead. It replaces the stepper that only fills a bar and the wizard header that greys
 * out steps you cannot reach yet.
 *
 * ```html
 * <convey-rail label="Sending" current="1" interactive auto>
 *   <convey-rail-step>Draft</convey-rail-step>
 *   <convey-rail-step>Review</convey-rail-step>
 *   <convey-rail-step id="send" blocked-label="Needs a recipient">Send</convey-rail-step>
 *   <convey-rail-step>Done</convey-rail-step>
 * </convey-rail>
 * ```
 *
 * and, from script, `send.gate = new ConveyGate('recipient', () => to.value !== '')`.
 *
 * - The **current** step is the chosen one: it takes the tone and *unfolds its name* (`navigate`). While the
 *   rail is `yielding` the work is happening at that step: the current node compresses and a bar fills along
 *   its bottom edge (`yield`, no spinner).
 * - **Completed** steps invert to a tick and are `settled`: each gives one overshoot (`confirm`) as it
 *   completes. The line between two steps fills with the tone as the earlier one completes (`morph`). A rail
 *   first connected with steps already done gives those the same one overshoot as it appears.
 * - A **blocked** later step (an unmet `gate`) is never greyed out: it leans toward its gate (`morph`).
 *   Pressing it, or any step beyond it, refuses (a shake, `refuse`) and escorts to the first gate in the way
 *   through the nearest escort registry.
 *
 * The rail shows progress; the page owns it. `current` is handed in, and a press on a reachable step fires
 * `convey-step-select` (`detail: { index, previous }`) for the page to act on (with `auto` the rail also sets
 * `current`). The one thing it does own is the short refusal shake of the node that was pressed while blocked:
 * `convey-refuse` (`detail: { index, blocker, reason }`).
 *
 * Attributes: `current` (default 0, held to the valid range), `interactive` (the nodes are pressable), `auto`,
 * `label` (the list's accessible name, default "Progress"), plus the base's `state` (`rest`, or `yielding`,
 * `refused` or `blocked` for the current step), `labels` (`blocked` the default reason for a blocked step,
 * `yielding` spoken with the current step while it works). Properties: `current`, `steps` (read-only),
 * `refresh()` (re-reads gates).
 *
 * Semantics: an ordered list (`role="list"`), each step a list item whose node publishes "Step 3 of 4, Send,
 * upcoming. Blocked: Needs a recipient" (`aria-description`); the current node has `aria-current="step"`; the
 * list's `aria-description` is "Step 2 of 4: Review" and a polite live region says it when the step changes.
 * With `interactive` the nodes are `<button>`s at least 48px wide and tall that answer Enter and Space; without
 * it they are not interactive and publish only that description. Corners: the nodes and the lines follow the
 * page's `control` shape. The rail does not scroll: many steps with long names in a narrow width squeeze the
 * lines between them.
 */
export class ConveyRailElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'current', 'interactive', 'label']
  }

  static get bodyTemplate(): string {
    return `
      <ol class="rail" part="rail" role="list"></ol>
      <div class="said" role="status" aria-live="polite" aria-atomic="true"></div>`
  }

  static get stylesheet(): string {
    return `
      :host {
        display: block; width: 100%; color: ${ConveyColorVar.OnSurface};
        /* The whole rail never moves: each node leans, squeezes and shakes on its own. */
        translate: none !important; scale: none !important;
      }
      :host([hidden]) { display: none; }
      .fillbox { display: none; }
      .rail { display: flex; align-items: center; width: 100%; margin: 0; padding: 0; list-style: none; }
      .step { flex: none; display: flex; align-items: center; }
      .segment { flex: 1 1 0; min-width: 8px; display: flex; align-items: center; }
      .line {
        flex: 1; min-width: 0; height: 4px; margin-inline: 6px; overflow: hidden; position: relative;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.SurfaceContainerHigh};
      }
      .linefill { position: absolute; top: 0; bottom: 0; inset-inline-start: 0; width: 0; background: ${ConveyColorVar.Primary}; }
      .node {
        position: relative; box-sizing: border-box; margin: 0; padding: 0; border: 0; background: none; color: inherit;
        min-width: 48px; min-height: 48px; display: grid; place-items: center; font: inherit;
        ${followShape('control', '999px')}
        -webkit-tap-highlight-color: transparent;
      }
      button.node { cursor: pointer; }
      .node:focus { outline: none; }
      .pill {
        position: relative; box-sizing: border-box; display: flex; align-items: center; overflow: hidden;
        height: max(var(--convey-control-height, 52px), 48px); min-width: max(var(--convey-control-height, 52px), 48px);
        padding: 0 12px; white-space: nowrap;
        ${followShape('control', '999px')}
        font-size: 14px; font-weight: 800; line-height: 20px;
      }
      .mark { flex: none; display: grid; place-items: center; width: 20px; height: 20px; }
      .unfold { flex: none; overflow: hidden; width: 0; opacity: 0; }
      .unfold[data-open] { width: auto; opacity: 1; }
      .text { display: block; padding-inline-start: 8px; letter-spacing: 0.06em; }
      .nfillbox { position: absolute; inset: auto 0 0 0; height: 4px; overflow: hidden; pointer-events: none; }
      .nfill { position: absolute; top: 0; bottom: 0; inset-inline-end: 0; width: 0; }
      .sr, .said {
        position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap; border: 0;
      }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #list: HTMLElement
  #said: HTMLElement
  #nodes: RailNode[] = []
  #builtInteractive: boolean | undefined
  #shownCurrent: number | undefined
  #refused: number | null = null
  #refusedTimer: ReturnType<typeof setTimeout> | undefined
  #started = false
  #observer: MutationObserver | undefined

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#list = root.querySelector('.rail')!
    this.#said = root.querySelector('.said')!
  }

  // -- Public surface -----------------------------------------------------------------------------

  /** The steps, read from the `<convey-rail-step>` children. */
  get steps(): readonly ConveyRailStep[] {
    return this.#stepElements().map((s) => ({
      label: s.getAttribute('label') ?? (s.textContent ?? '').trim(),
      gate: (s as Partial<ConveyRailStepElement>).gate ?? null,
      blockedLabel: s.getAttribute('blocked-label'),
    }))
  }

  /** The current step: the `current` attribute, held to the valid range (0 when there are no steps). */
  get current(): number {
    const n = Number.parseInt(this.getAttribute('current') ?? '', 10)
    const count = this.#stepElements().length
    return count === 0 ? 0 : railClampCurrent(Number.isFinite(n) ? n : 0, count)
  }

  set current(next: number) {
    this.setAttribute('current', String(Math.trunc(next)))
  }

  /** Whether the nodes can be pressed (`interactive`). */
  get interactive(): boolean {
    return this.hasAttribute('interactive')
  }

  set interactive(on: boolean) {
    this.toggleAttribute('interactive', on)
  }

  /** Whether each step is blocked now: it has a gate and the gate is not satisfied. */
  get blocked(): readonly boolean[] {
    return this.steps.map((s) => s.gate !== null && s.gate !== undefined && !s.gate.isSatisfied())
  }

  protected get semanticsTarget(): HTMLElement {
    return this.#list
  }

  protected get jobs(): readonly ConveyJob[] {
    // convey declares progress, report and navigate and derives locate.
    return ['progress', 'report', 'navigate', 'locate']
  }

  /** The rail does not squeeze as a whole: a pressed node does. */
  protected override setPressing(_on: boolean): void {}

  /** "Step 2 of 4: Review" is the list's description; the reason a blocked step gives is on that step. */
  protected override describe(): string | null {
    const labels = this.steps.map((s) => s.label)
    return labels.length === 0 ? null : railSummary(this.current, labels)
  }

  protected override stateChanged(): void {
    if (this.#started) this.#render(true)
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render(true)
  }

  // -- Lifecycle ----------------------------------------------------------------------------------

  override connectedCallback(): void {
    upgradeProperties(this, ['current', 'interactive'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '0')
    super.connectedCallback()
    this.#started = true
    this.#shownCurrent = undefined
    this.#render(false)
    this.#observer = new MutationObserver(() => {
      if (this.#started) this.#render(true)
    })
    this.#observer.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['label', 'blocked-label'] })
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#observer?.disconnect()
    this.#observer = undefined
    clearTimeout(this.#refusedTimer)
    this.#refusedTimer = undefined
    this.#refused = null
    this.#dropNodes()
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'current' || name === 'interactive' || name === 'label') this.#render(true)
  }

  /** Re-reads the steps and their gates (a gate's fact changed, or a step's text did). */
  refresh(): void {
    if (this.#started) this.#render(true)
  }

  // -- Internals ----------------------------------------------------------------------------------

  #stepElements(): HTMLElement[] {
    return Array.from(this.children).filter((c): c is HTMLElement => c.localName === 'convey-rail-step')
  }

  #dropNodes(): void {
    for (const node of this.#nodes) {
      node.motion.destroy()
      for (const off of node.detach) off()
    }
    this.#nodes = []
    this.#list.replaceChildren()
  }

  #makeNode(index: number, interactive: boolean, withSegment: boolean): RailNode {
    const li = document.createElement('li')
    li.className = 'step'
    li.setAttribute('part', 'step')
    const el = document.createElement(interactive ? 'button' : 'div')
    el.className = 'node'
    el.setAttribute('part', 'node')
    if (interactive) (el as HTMLButtonElement).type = 'button'
    el.innerHTML = `
      <span class="pill" part="pill" aria-hidden="true">
        <span class="mark" part="mark"></span>
        <span class="unfold" part="unfold"><span class="text"></span></span>
        <span class="nfillbox"><span class="nfill"></span></span>
      </span>
      <span class="focusring" part="ring" aria-hidden="true"></span>`
    let desc: HTMLElement | undefined
    if (!interactive) {
      desc = document.createElement('span')
      desc.className = 'sr'
      el.appendChild(desc)
    }
    li.appendChild(el)
    this.#list.appendChild(li)

    const pill = el.querySelector<HTMLElement>('.pill')!
    const fill = el.querySelector<HTMLElement>('.nfill')!
    const detach: Array<() => void> = []
    if (interactive) {
      el.addEventListener('click', () => this.#press(index))
      detach.push(attachPressSqueeze(this, pill, () => this.state !== ConveyState.Yielding, el))
      detach.push(attachFocusRing(el, el.querySelector('.focusring')!, () => grammarOf(this)))
    }

    let segment: HTMLElement | undefined
    let segFill: HTMLElement | undefined
    if (withSegment) {
      segment = document.createElement('li')
      segment.className = 'segment'
      segment.setAttribute('part', 'segment')
      segment.setAttribute('aria-hidden', 'true')
      segment.innerHTML = '<span class="line" part="line"><span class="linefill"></span></span>'
      this.#list.appendChild(segment)
      segFill = segment.querySelector('.linefill') as HTMLElement
    }

    const state = this.#nodeState(index)
    const motion = applyStateMotion(el, state, {
      lean: 6,
      fill: fill,
      fillColor: 'currentColor',
      grammar: () => grammarOf(this),
    })
    return {
      el,
      pill,
      mark: el.querySelector('.mark')!,
      unfold: el.querySelector('.unfold')!,
      text: el.querySelector('.text')!,
      desc,
      fill,
      motion,
      detach,
      role: undefined,
      segment,
      segFill,
      filled: undefined,
    }
  }

  #nodeState(index: number): ConveyState {
    const blocked = this.blocked
    return railNodeState(index, this.current, blocked[index] === true, this.state, this.#refused)
  }

  /** Brings the nodes, the lines, the words and the motion in line with the steps, the current step and the state. */
  #render(animate: boolean): void {
    const steps = this.steps
    const count = steps.length
    this.#list.hidden = count === 0
    const name = this.getAttribute('label')
    this.#list.setAttribute('aria-label', name ?? 'Progress')

    const interactive = this.interactive
    if (this.#builtInteractive !== interactive || this.#nodes.length !== count) {
      this.#dropNodes()
      this.#builtInteractive = interactive
      for (let i = 0; i < count; i++) this.#nodes.push(this.#makeNode(i, interactive, i < count - 1))
      animate = false
    }
    if (count === 0) {
      this.publishSemantics()
      return
    }

    const current = this.current
    const blocked = this.blocked
    const labels = this.labels
    const morph = meaningTiming(this, 'morph')
    const navigate = meaningTiming(this, 'navigate')

    steps.forEach((step, i) => {
      const node = this.#nodes[i]!
      const role = railNodeRole(i, current)
      const state = railNodeState(i, current, blocked[i] === true, this.state, this.#refused)
      const laterBlocked = i > current && blocked[i] === true
      const reason = laterBlocked ? railBlockedReason(step, labels) : null
      const description = railNodeDescription(i, count, step.label, role, state, laterBlocked, reason, labels.yielding)

      node.mark.textContent = role === 'done' ? '✓' : String(i + 1)
      node.text.textContent = step.label
      if (node.desc) node.desc.textContent = description
      else {
        node.el.setAttribute('aria-label', step.label)
        node.el.setAttribute('aria-description', description)
      }
      if (role === 'current') node.el.setAttribute('aria-current', 'step')
      else node.el.removeAttribute('aria-current')

      const [container, content] = ROLE_COLORS[role]
      const roleChanged = node.role !== role
      const paintColors = (): void => {
        node.pill.style.backgroundColor = container
        node.pill.style.color = content
      }
      const setOpen = (): void => {
        if (role === 'current') node.unfold.setAttribute('data-open', '')
        else node.unfold.removeAttribute('data-open')
      }
      if (roleChanged && node.role !== undefined && animate) {
        animateChange(node.pill, ['backgroundColor', 'color'], paintColors, morph)
        animateChange(node.unfold, ['width', 'opacity'], setOpen, navigate)
      } else {
        paintColors()
        setOpen()
      }
      node.role = role
      node.motion.update(state)

      if (node.segFill) {
        const filled = railSegmentFilled(i, current)
        if (node.filled !== filled) {
          const apply = (): void => {
            node.segFill!.style.width = filled ? '100%' : '0px'
          }
          if (node.filled !== undefined && animate) animateChange(node.segFill, ['width'], apply, morph)
          else apply()
          node.filled = filled
        }
      }
    })

    this.publishSemantics()

    const previous = this.#shownCurrent
    if (previous !== undefined && previous !== current) announce(this.#said, railSummary(current, steps.map((s) => s.label)))
    this.#shownCurrent = current
  }

  #press(index: number): void {
    const current = this.current
    const blocked = this.blocked
    const decision = railPressDecision(index, current, blocked)
    if (decision.kind === 'select') {
      this.dispatchEvent(
        new CustomEvent('convey-step-select', { detail: { index, previous: current }, bubbles: true, composed: true }),
      )
      if (this.hasAttribute('auto')) this.current = index
    } else if (decision.kind === 'refuse') {
      const step = this.steps[decision.blocker]!
      const gate = step.gate ?? null
      const reason = railBlockedReason(step, this.labels)
      this.dispatchEvent(
        new CustomEvent('convey-refuse', { detail: { index, blocker: decision.blocker, reason }, bubbles: true, composed: true }),
      )
      if (gate !== null) void nearestEscortRegistry(this)?.escortTo(gate.identity)
      announce(this.#said, refusalReason(reason, gate?.identity ?? step.label))
      this.#refused = index
      this.#render(true)
      clearTimeout(this.#refusedTimer)
      this.#refusedTimer = setTimeout(() => {
        this.#refusedTimer = undefined
        this.#refused = null
        if (this.#started) this.#render(true)
      }, refuseMillis(grammarOf(this)))
    }
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-rail-step')) customElements.define('convey-rail-step', ConveyRailStepElement)
  if (!customElements.get('convey-rail')) customElements.define('convey-rail', ConveyRailElement)
}
