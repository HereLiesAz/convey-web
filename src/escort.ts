import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { grammarOf, lookupProvided, whenContextReady } from './context.js'
import type { ConveyGrammar } from './grammar.js'
import { refuseMillis } from './state.js'
import { REFUSE_SHAKE_AMPLITUDE_PX, refuseShakeKeyframes } from './state-motion.js'
import { ConveyMotionPolicy, safeAnimate } from './tokens/motion.js'

/**
 * The framework's replacement for disabled controls, validation error summaries, and
 * "please complete all required fields" — the web port of convey's `ConveyEscort`.
 *
 * A `ConveyGate` is a condition standing between a person and an act, and — the part a plain
 * `disabled` boolean cannot express — it knows where it lives. Clicking a blocked
 * `<convey-escorted>` does not do nothing, and draws no message on screen. The element resists
 * at the point of contact (a small Refuse shake) and then carries the person to the gate: the
 * element registered at that gate's location is scrolled into view and focused. It also says,
 * in words, what the act is waiting on, through a polite live region (see `reason` below), for
 * anyone who cannot see the shake.
 *
 * Two conventional constructs collapse into this one mechanism: the disabled control and the
 * "jump to first error" affordance. And the emotional register changes with it. A greyed-out
 * button says *you failed to read the rules*. An escort says *come on, it's this way* — same
 * information, opposite treatment of the person's dignity.
 *
 * ```html
 * <convey-gate-location identity="email">
 *   <input id="email-input" />
 * </convey-gate-location>
 *
 * <convey-escorted id="submit">
 *   <button>Submit</button>
 * </convey-escorted>
 *
 * <script>
 *   const email = document.getElementById('email-input')
 *   document.getElementById('submit').gate = new ConveyGate('email', () => email.value !== '')
 * </script>
 * ```
 */
export class ConveyGate {
  readonly identity: string
  readonly isSatisfied: () => boolean

  constructor(identity: string, isSatisfied: () => boolean) {
    this.identity = identity
    this.isSatisfied = isSatisfied
  }
}

/**
 * Tracks where each `ConveyGate` identity physically lives on a surface, so a blocked
 * `<convey-escorted>` can travel there. Elements register their location via
 * `<convey-gate-location>`; nothing needs to be wired up manually beyond that.
 */
export class ConveyEscortRegistry {
  private readonly locations = new Map<string, () => void | Promise<void>>()

  register(identity: string, travel: () => void | Promise<void>): void {
    this.locations.set(identity, travel)
  }

  /**
   * Removes `identity`'s registration. With `travel`, removes it only if that is still the
   * registered location: an element replaced by a newer one at the same identity (the new one
   * connects before the old one disconnects) must not delete its replacement's registration.
   */
  unregister(identity: string, travel?: () => void | Promise<void>): void {
    if (travel !== undefined && this.locations.get(identity) !== travel) return
    this.locations.delete(identity)
  }

  /** Brings the element at `identity`'s registered location into view and focuses it. No-op if unregistered. */
  async escortTo(identity: string): Promise<void> {
    await this.locations.get(identity)?.()
  }
}

const registryOfElement = new WeakMap<Element, ConveyEscortRegistry>()

/** Associates `registry` with `root` so descendant escort elements can find it. */
export function provideEscortRegistry(root: Element, registry: ConveyEscortRegistry): void {
  registryOfElement.set(root, registry)
}

/** The nearest ancestor `ConveyEscortRegistry` for `el`, walking up through shadow-DOM boundaries. */
export function nearestEscortRegistry(el: Element): ConveyEscortRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}

/**
 * Marks this element as the physical location of the gate named by its `identity`
 * attribute. A blocked `<convey-escorted>` elsewhere on the surface whose gate has this
 * identity will scroll this element into view and focus its first focusable descendant (or
 * itself, if it is itself focusable) when escorted to.
 */
export class ConveyGateLocationElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['identity']
  }

  #registry: ConveyEscortRegistry | undefined
  #registered: { identity: string; travel: () => void } | undefined
  #cancelPending: (() => void) | undefined

  connectedCallback(): void {
    this.#cancelPending = whenContextReady(this, () => {
      this.#registry = nearestEscortRegistry(this)
      this.#syncRegistration()
    })
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#release()
    this.#registry = undefined
  }

  attributeChangedCallback(): void {
    if (this.#registry !== undefined) this.#syncRegistration()
  }

  #release(): void {
    if (this.#registered) this.#registry?.unregister(this.#registered.identity, this.#registered.travel)
    this.#registered = undefined
  }

  #syncRegistration(): void {
    this.#release()
    const identity = this.getAttribute('identity')
    if (identity === null) return
    const travel = () => this.#travelHere()
    this.#registered = { identity, travel }
    this.#registry?.register(identity, travel)
  }

  #travelHere(): void {
    bringIntoView(this)
    const focusable = this.querySelector<HTMLElement>(
      'input, select, textarea, button, [tabindex], a[href]',
    )
    ;(focusable ?? (this.tabIndex >= 0 ? this : null))?.focus()
  }
}

/**
 * @internal The travel half of an escort: scrolls `el` to the middle of its scroll container,
 * smoothly unless the motion policy is `rest`. The caller moves focus. Shared by
 * `<convey-gate-location>` and `<convey-summons>`.
 */
export function bringIntoView(el: Element): void {
  // jsdom (and so a Vitest/Jest consumer test) doesn't implement scrollIntoView either --
  // the same class of gap safeAnimate() guards against for Element.animate(). Feature-detect
  // rather than crash the escort sequence over a missing scroll, which is cosmetic next to
  // actually moving focus.
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({
      behavior: ConveyMotionPolicy.current === 'rest' ? 'instant' : 'smooth',
      block: 'center',
    })
  }
}

/**
 * Wraps an act's control with a `gate` (set as a JS property — a gate's satisfaction
 * predicate is a live function, which no HTML attribute can carry). While
 * `gate.isSatisfied()` is false, a click on the control — or a keyboard activation, a
 * programmatic `click()`, an implicit form submission, all of which arrive as a click — is
 * stopped in the capture phase, before the slotted control's own handlers or its form see it;
 * then the Refuse signature (a brief resistant shake) plays and the surface is escorted to the
 * gate's registered location, rather than the click doing nothing or the control rendering
 * disabled. While satisfied, the click goes through and a `convey-click` event is dispatched.
 *
 * Slotted content stays visually identical either way — an escorted control stays visually
 * alive, never greyed out, because a genuinely dead control and a gated one are different
 * things (see `ConveyWeight`'s `'supporting'` for the former).
 *
 * The refusal is also spoken: a polite live region announces `reason` (an attribute, the words
 * for what the act is waiting on), or `needs <gate identity>` when none is given, as Kotlin's
 * `ConveyEscorted` describes a block. Give `reason` whenever the identity is not a word a person
 * would recognise.
 */
export class ConveyEscortedElement extends ConveyElementBase {
  #shadow: ShadowRoot
  #box: HTMLElement
  #status: HTMLElement
  #gate: ConveyGate | null = null

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        .box { cursor: pointer; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="box" part="box"><slot></slot></div>
      <div class="status" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions"></div>
    `
    this.#box = this.#shadow.querySelector('.box')!
    this.#status = this.#shadow.querySelector('.status')!
    // Capture phase on the host: it runs before the slotted control's own handlers (and before
    // any form submission the click would trigger), so a blocked act never starts. A listener
    // on the wrapper's bubble phase could only comment on the act after it had already happened.
    this.addEventListener('click', (e) => this.#handleClick(e), true)
  }

  connectedCallback(): void {
    upgradeProperty(this, 'gate')
  }

  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value
  }

  #handleClick(e: Event): void {
    if (this.#gate === null || this.#gate.isSatisfied()) {
      this.dispatchEvent(new CustomEvent('convey-click'))
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    void this.#refuseAndEscort(this.#gate.identity)
  }

  async #refuseAndEscort(identity: string): Promise<void> {
    announceRefusal(this.#status, refusalReason(this.getAttribute('reason'), identity))
    await playRefuseShake(this.#box, grammarOf(this))
    await nearestEscortRegistry(this)?.escortTo(identity)
  }
}

/** @internal The style that keeps a live region out of sight but in the accessibility tree. */
export const VISUALLY_HIDDEN =
  'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;'

/**
 * @internal What a refused act says it is waiting on: the caller's `reason`, else
 * `needs <identity>` (Kotlin's `ConveyEscorted` default `blockedDescription`).
 */
export function refusalReason(reason: string | null, identity: string): string {
  return reason !== null && reason.trim() !== '' ? reason : `needs ${identity}`
}

/**
 * @internal One polite live region in the document, created on first use, for controls whose own
 * role makes their contents presentational (a `role="switch"` host), where a region inside them
 * would not be heard.
 */
export function documentAnnouncer(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('[data-convey-announcer]')
  if (existing !== null) return existing
  const region = document.createElement('div')
  region.dataset.conveyAnnouncer = ''
  region.setAttribute('role', 'status')
  region.setAttribute('aria-live', 'polite')
  // Each announcement is appended and the last three kept: only the new one may be read.
  region.setAttribute('aria-atomic', 'false')
  region.setAttribute('aria-relevant', 'additions')
  region.setAttribute('style', VISUALLY_HIDDEN)
  document.body.appendChild(region)
  return region
}

/** How many recent announcements a region keeps; older ones are removed as new ones arrive. */
const ANNOUNCEMENTS_KEPT = 3

/**
 * @internal Speaks `text` through the polite live region `region`, at once and in call order.
 * Each announcement is a new child node holding the text (set with `textContent`, never parsed
 * as markup), appended after the earlier ones, so a polite region reads every one as an addition:
 * the same refusal twice in one frame is spoken twice, a refusal and a phase change in the same
 * region never overwrite each other, and two controls sharing `documentAnnouncer()` both speak.
 * The region keeps the last `ANNOUNCEMENTS_KEPT`; `latestAnnouncement` reads the newest.
 */
export function announce(region: HTMLElement, text: string): void {
  const entry = region.ownerDocument.createElement('span')
  entry.textContent = text
  region.appendChild(entry)
  while (region.childNodes.length > ANNOUNCEMENTS_KEPT) region.firstChild!.remove()
}

/** @internal Empties `region`, so nothing it said before is left to be read. */
export function clearAnnouncements(region: HTMLElement): void {
  region.replaceChildren()
}

/** @internal The newest announcement in `region`, or `''`. */
export function latestAnnouncement(region: Element): string {
  return region.lastElementChild?.textContent ?? region.textContent ?? ''
}

/** @internal A refusal is an ordinary announcement; the name says why it is being made. */
export const announceRefusal = announce

/**
 * @internal The Refuse signature's resistance at the point of contact: one short shake of `box`,
 * the state engine's (`refuseShakeKeyframes`: left, right, back past the centre, home at
 * 20/30/25/25 % of the `refuse` duration, 6 px), timed by `grammar`'s `refuse` meaning (the default
 * grammar's when `grammar` omits it), not by the call site (`grammar.no-local-timing`). It adds to
 * any `translate` already on `box`. Resolves when the shake ends or is cancelled, or at once when
 * nothing plays (`rest` motion, no WAAPI, a snap `refuse`, which has no time to shake in).
 */
export async function playRefuseShake(box: Element, grammar: ConveyGrammar): Promise<void> {
  const duration = refuseMillis(grammar)
  const frames = refuseShakeKeyframes(REFUSE_SHAKE_AMPLITUDE_PX, duration)
  if (frames.length === 0) return
  const shake = safeAnimate(box, frames, { duration, composite: 'add' })
  // A cancelled shake (the element left the page) rejects `finished`; the escort still goes.
  await shake?.finished.catch(() => undefined)
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-gate-location')) {
    customElements.define('convey-gate-location', ConveyGateLocationElement)
  }
  if (!customElements.get('convey-escorted')) {
    customElements.define('convey-escorted', ConveyEscortedElement)
  }
}
