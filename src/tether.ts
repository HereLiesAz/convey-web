import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyAct, type ConveyActVerb } from './act.js'
import { ConveyViolationError } from './weight.js'
import { playRefuseShake } from './escort.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for offline banners and retry toasts. Invented in this library;
 * `convey` ports it as `ConveyTether`.
 *
 * A banner says "You are offline" somewhere else on the screen, about everything at once; a toast
 * says "Couldn't send. Retry?" and leaves. Neither is drawn on the thing that did not arrive. In a
 * tether a network Act is still accepted while offline, and each sent item shows, on itself, how
 * far it got (`one-element.per-element`):
 *
 * - **Offline, it hangs.** The item leaves its place toward its destination and stops short of it,
 *   on a slack line drawn from the item to the destination (the `reveal` meaning). The slack is the
 *   whole offline message: nothing else on the page says "offline", and nothing is greyed.
 * - **Online again, the lines tighten** (`morph`), and each flight goes on from where it hangs:
 *   `convey-tether-send` is the caller's signal to perform the real send. The tether never sends.
 *   Sending while online skips the hang and flies at once, on a taut line.
 * - **The caller reports the outcome.** `land(id)` draws the line into the destination and settles
 *   the item (`confirm`). `refuse(id, reason)` sends the refusal home: the line runs back into the
 *   item, the item returns to its place and resists once (`refuse`), and the reason stays at the
 *   item, in words, until the item is sent again or `clear(id)`.
 * - **Pull it back to cancel.** While an item hangs it is a control: a click, Enter or Space on it,
 *   or dragging it back away from its destination past `PULL_BACK_PX`, takes it back
 *   (`navigate`, the `return` verb's meaning) and fires `convey-tether-cancel`.
 *
 * What crosses the network is a fact on the act, not on the element: `ConveyAct.crossesNetwork`
 * (true for a `send` unless declared otherwise; any factory takes `crossesNetwork: true`). `send`
 * refuses an act that does not cross the network: there is nothing for the line to hang from.
 *
 * Connection: `network="auto"` (default) follows `navigator.onLine` and the window's `online`/
 * `offline` events; `network="online"`/`"offline"` sets it (for tests, or for a page that knows
 * better, such as a failing health check). The effective state is reflected as `connection`.
 *
 * Items are the descendants with `data-id`; destinations are the descendants with
 * `data-destination`. An item flies to the destination whose `data-destination` equals its act's
 * consequence target (a send's `to`), else to the first destination.
 *
 * ```html
 * <convey-tether label="Message">
 *   <header data-destination="thread">Ada</header>
 *   <p data-id="m1">See you at six</p>
 * </convey-tether>
 * <script>
 *   tether.send('m1', ConveyAct.send({ id: 'message.send', subject: 'm1', to: 'thread' }))
 *   tether.addEventListener('convey-tether-send', async (e) => {
 *     const ok = await api.send(e.detail.id)
 *     ok ? tether.land(e.detail.id) : tether.refuse(e.detail.id, 'Ada blocked new messages')
 *   })
 *   tether.addEventListener('convey-tether-cancel', (e) => returnToComposer(e.detail.id))
 * </script>
 * ```
 *
 * Reduced motion: under `rest` nothing travels. The slack line and the hanging position are drawn
 * where they are, statically; tightening, landing and returning happen at once. The words do not
 * change: a polite live region says "Message waiting for a connection", "Back online, sending 2",
 * "Message sent", "Message not sent: <reason>" and "Message taken back", and a hanging item's
 * accessible name says that pressing it takes it back.
 *
 * The tether writes presentation onto its items while they fly, and restores it after: an inline
 * `transform` (the hang), `tabindex`, `role` and `aria-label` while hanging, and
 * `data-convey-tether` (`hanging`, `flying` or `refused`) for styling.
 *
 * Attributes: `network`, `label`, reflected `connection`. Properties: `online`. Methods:
 * `send(id, act?)`, `land(id)`, `refuse(id, reason)`, `cancel(id)`, `clear(id)`, `stateOf(id)`.
 * Events: `convey-tether-hang`, `convey-tether-send`, `convey-tether-cancel`, each with a
 * `ConveyTetherEventDetail`.
 *
 * Jobs (`employment.jobs`): Progress (how far each item got), Warn (the slack is the offline
 * state), Interrupt (pull back), Report (the refusal's reason), Receive (a refusal comes home to
 * the item).
 */

/** The jobs a tether does (`employment.jobs`). */
export const ConveyTetherJobs: readonly ConveyJob[] = Object.freeze(['progress', 'warn', 'interrupt', 'report', 'receive'])

/** Where an item is: `idle` when it is not in flight. */
export type ConveyTetherState = 'idle' | 'hanging' | 'flying' | 'refused'

/** `detail` of `convey-tether-hang`, `convey-tether-send` and `convey-tether-cancel`. */
export interface ConveyTetherEventDetail {
  readonly id: string
  readonly act: ConveyAct | null
  readonly item: HTMLElement
}

/** A point in px, relative to the tether's border box. */
export interface ConveyTetherPoint {
  readonly x: number
  readonly y: number
}

/** A box in px, relative to the tether's border box. */
export interface ConveyTetherBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Everything the tether draws for one item, from its rest box and its destination's box. */
export interface ConveyTetherGeometry {
  /** How far the item is moved toward its destination while it hangs or flies. */
  readonly offset: ConveyTetherPoint
  /** The line's end at the item (moved by `offset`) and at the destination. */
  readonly from: ConveyTetherPoint
  readonly to: ConveyTetherPoint
  /** SVG path data for the line: slack (sagging) and taut (straight). */
  readonly slack: string
  readonly taut: string
}

/** How far a hanging item may be dragged back before release cancels it. */
export const PULL_BACK_PX = 40
/** The most a hanging item moves toward its destination, and the fraction of the gap. */
const HANG_MAX_PX = 16
const HANG_FRACTION = 0.15
/** The most a slack line sags, and the fraction of its length. */
const SAG_MAX_PX = 48
const SAG_FRACTION = 0.3
/** Pointer travel before a press on a hanging item is a drag. */
const DRAG_SLOP_PX = 4

function center(b: ConveyTetherBox): ConveyTetherPoint {
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** Where the ray from the centre of `b` toward `(dx, dy)` leaves `b`. */
function edgeToward(b: ConveyTetherBox, dx: number, dy: number): ConveyTetherPoint {
  const c = center(b)
  const tx = dx === 0 ? Infinity : b.width / 2 / Math.abs(dx)
  const ty = dy === 0 ? Infinity : b.height / 2 / Math.abs(dy)
  const t = Math.min(tx, ty)
  return Number.isFinite(t) ? { x: c.x + dx * t, y: c.y + dy * t } : c
}

function r(n: number): number {
  return Math.round(n * 10) / 10
}

/**
 * The line and the hang for an item at rest in `item`, going to `destination`. The item moves
 * toward the destination by `HANG_FRACTION` of the gap between their centres, at most
 * `HANG_MAX_PX`, and stops short. The line runs from the item's edge to the destination's edge,
 * each where the line between their centres crosses it; slack, it bows by `SAG_FRACTION` of its
 * length, at most `SAG_MAX_PX`, as a quadratic curve, toward its lower side (to the right of a
 * vertical line, which cannot hang down without folding onto itself). Pure: the browser
 * tests check the element draws it.
 */
export function tetherGeometry(item: ConveyTetherBox, destination: ConveyTetherBox): ConveyTetherGeometry {
  const ci = center(item)
  const cd = center(destination)
  const dx = cd.x - ci.x
  const dy = cd.y - ci.y
  const d = Math.hypot(dx, dy)
  const ux = d === 0 ? 0 : dx / d
  const uy = d === 0 ? 0 : dy / d
  const hang = Math.min(HANG_MAX_PX, d * HANG_FRACTION)
  const offset = { x: r(ux * hang), y: r(uy * hang) }
  const atItem = edgeToward(item, dx, dy)
  const from = { x: r(atItem.x + offset.x), y: r(atItem.y + offset.y) }
  const atDest = edgeToward(destination, -dx, -dy)
  const to = { x: r(atDest.x), y: r(atDest.y) }
  const mx = (from.x + to.x) / 2
  const my = (from.y + to.y) / 2
  const taut = `M ${from.x} ${from.y} Q ${r(mx)} ${r(my)} ${to.x} ${to.y}`
  return { offset, from, to, slack: slackPath(from, to, 1), taut }
}

/**
 * A line from `from` to `to` that sags by `amount` (1 = fully slack) of `SAG_FRACTION` of its
 * length, at most `SAG_MAX_PX`, across the line on its lower side (the right side of a vertical
 * line), so it bows rather than doubling back on itself.
 */
function slackPath(from: ConveyTetherPoint, to: ConveyTetherPoint, amount: number): string {
  const lx = to.x - from.x
  const ly = to.y - from.y
  const length = Math.hypot(lx, ly)
  const sag = Math.min(SAG_MAX_PX, length * SAG_FRACTION) * Math.max(0, Math.min(1, amount))
  let nx = length === 0 ? 0 : -ly / length
  let ny = length === 0 ? 0 : lx / length
  if (ny < 0 || (ny === 0 && nx < 0)) {
    nx = -nx
    ny = -ny
  }
  // A quadratic's midpoint sits halfway to its control point: the control is twice the sag out.
  const cx = (from.x + to.x) / 2 + nx * sag * 2
  const cy = (from.y + to.y) / 2 + ny * sag * 2
  return `M ${from.x} ${from.y} Q ${r(cx)} ${r(cy)} ${to.x} ${to.y}`
}

interface Flight {
  readonly id: string
  item: HTMLElement
  act: ConveyAct | null
  state: Exclude<ConveyTetherState, 'idle'>
  path: SVGPathElement | null
  reason: HTMLElement | null
  geometry: ConveyTetherGeometry | null
  saved: { transform: string; tabindex: string | null; role: string | null; label: string | null } | null
}

const PHRASES: Partial<Record<ConveyActVerb, { readonly doing: string; readonly done: string }>> = {
  send: { doing: 'Sending', done: 'sent' },
  create: { doing: 'Creating', done: 'created' },
  alter: { doing: 'Saving', done: 'saved' },
  destroy: { doing: 'Deleting', done: 'deleted' },
}
const GENERIC = { doing: 'Sending', done: 'sent' }

const SVG_NS = 'http://www.w3.org/2000/svg'

export class ConveyTetherElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['network']
  }

  #shadow: ShadowRoot
  #lines: SVGSVGElement
  #reasons: HTMLElement
  #status: HTMLElement
  #flights = new Map<string, Flight>()
  #online = true
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #mutations: MutationObserver | undefined
  #resize: ResizeObserver | undefined
  #frame: number | undefined
  #drag: { flight: Flight; x: number; y: number; moved: boolean; pull: number; pointerId: number } | undefined
  #suppressClick = false
  readonly #onNetwork = () => this.#syncConnection()
  readonly #onViewport = () => this.#scheduleDraw()

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .lines { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; z-index: 1; }
        .lines path { fill: none; stroke: currentColor; stroke-width: 1.5px; stroke-linecap: round; stroke-dasharray: 1 1; }
        .reasons { position: absolute; left: 0; top: 0; width: 100%; height: 0; z-index: 1; }
        .reason { position: absolute; width: max-content; max-width: 32ch; font-size: 0.8125em; line-height: 1.3; padding: 2px 0; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <slot></slot>
      <svg class="lines" part="lines" aria-hidden="true" focusable="false"></svg>
      <div class="reasons" part="reasons"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#lines = this.#shadow.querySelector('svg')!
    this.#reasons = this.#shadow.querySelector('.reasons')!
    this.#status = this.#shadow.querySelector('.status')!

    this.addEventListener('click', (e) => this.#onClick(e), true)
    this.addEventListener('keydown', (e) => this.#onKeyDown(e))
    this.addEventListener('pointerdown', (e) => this.#onPointerDown(e as PointerEvent))
    this.addEventListener('pointermove', (e) => this.#onPointerMove(e as PointerEvent))
    this.addEventListener('pointerup', (e) => this.#onPointerUp(e as PointerEvent))
    this.addEventListener('pointercancel', () => this.#endDrag(false))
  }

  connectedCallback(): void {
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyTetherJobs))
    })
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.#onNetwork)
      window.addEventListener('offline', this.#onNetwork)
      window.addEventListener('resize', this.#onViewport)
      window.addEventListener('scroll', this.#onViewport, true)
    }
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#onMutation())
      this.#mutations.observe(this, { childList: true, subtree: true })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#scheduleDraw())
      this.#resize.observe(this)
    }
    this.#syncConnection(true)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.#onNetwork)
      window.removeEventListener('offline', this.#onNetwork)
      window.removeEventListener('resize', this.#onViewport)
      window.removeEventListener('scroll', this.#onViewport, true)
    }
    this.#mutations?.disconnect()
    this.#resize?.disconnect()
    this.#mutations = undefined
    this.#resize = undefined
    if (this.#frame !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.#frame)
    this.#frame = undefined
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#syncConnection()
  }

  /** Whether the tether thinks the network is reachable: `network`, or `navigator.onLine` under `auto`. */
  get online(): boolean {
    return this.#online
  }

  /** Where the item `id` is in its flight. */
  stateOf(id: string): ConveyTetherState {
    return this.#flights.get(id)?.state ?? 'idle'
  }

  /**
   * Sends the item `id` (a descendant with that `data-id`): flies it now when online, hangs it on a
   * slack line when offline. `act`, when given, must cross the network (`ConveyAct.crossesNetwork`)
   * or this throws `ConveyViolationError`. Sending an item that already hangs or flies only
   * re-reads the connection; sending a refused item clears its reason and tries again.
   */
  send(id: string, act?: ConveyAct | null): void {
    if (act !== undefined && act !== null) {
      if (!ConveyAct.isAct(act)) throw new ConveyViolationError('<convey-tether>.send takes a ConveyAct made by one of its factories.')
      if (!act.crossesNetwork) {
        throw new ConveyViolationError(
          `"${act.id}" does not cross the network (crossesNetwork is false): a tether holds an act that needs a remote party. ` +
            'Declare it with crossesNetwork: true if it does.',
        )
      }
    }
    const item = this.#itemOf(id)
    if (item === null) throw new ConveyViolationError(`<convey-tether> has no item with data-id="${id}".`)
    let flight = this.#flights.get(id)
    if (flight !== undefined && (flight.state === 'hanging' || flight.state === 'flying')) {
      if (act !== undefined) flight.act = act
      if (flight.state === 'hanging' && this.#online) this.#fly(flight, true)
      return
    }
    if (flight !== undefined) this.#dropReason(flight)
    flight = { id, item, act: act ?? null, state: 'hanging', path: null, reason: null, geometry: null, saved: null }
    this.#flights.set(id, flight)
    this.#takeOff(flight)
    if (this.#online) this.#fly(flight, false)
    else this.#hang(flight)
  }

  /** The caller's report that the real send of `id` succeeded: the item arrives and settles. */
  land(id: string): void {
    const flight = this.#flights.get(id)
    if (flight === undefined || (flight.state !== 'flying' && flight.state !== 'hanging')) return
    this.#flights.delete(id)
    this.#release(flight)
    this.#retract(flight, 'to-destination', 'confirm')
    this.#settle(flight, 'confirm')
    this.#announce(`${this.#subject()} ${this.#phrase(flight).done}`)
  }

  /**
   * The caller's report that `id` was refused: the refusal travels home along the line, the item
   * returns to its place and resists once, and `reason` stays at the item until it is sent again
   * or cleared.
   */
  refuse(id: string, reason: string): void {
    const flight = this.#flights.get(id)
    if (flight === undefined || (flight.state !== 'flying' && flight.state !== 'hanging')) return
    flight.state = 'refused'
    this.#release(flight)
    flight.item.dataset.conveyTether = 'refused'
    this.#retract(flight, 'to-item', 'refuse')
    const done = this.#settle(flight, 'refuse')
    const text = String(reason ?? '').trim()
    const note = document.createElement('div')
    note.className = 'reason'
    note.setAttribute('part', 'reason')
    note.textContent = text === '' ? 'Not sent' : text
    flight.reason = note
    this.#reasons.append(note)
    this.#placeReason(flight)
    void done.then(() => playRefuseShake(flight.item, grammarOf(this)))
    this.#announce(`${this.#subject()} not ${this.#phrase(flight).done}${text === '' ? '' : `: ${text}`}`)
  }

  /** Takes a hanging item back: the line returns into the item and `convey-tether-cancel` fires. */
  cancel(id: string): void {
    const flight = this.#flights.get(id)
    if (flight === undefined || flight.state !== 'hanging') return
    this.#flights.delete(id)
    const hadFocus = flight.item === this.ownerDocument.activeElement
    this.#release(flight)
    this.#retract(flight, 'to-item', 'navigate')
    this.#settle(flight, 'navigate')
    if (hadFocus && flight.item.tabIndex >= 0) flight.item.focus()
    this.#announce(`${this.#subject()} taken back`)
    this.#emit('convey-tether-cancel', flight)
  }

  /** Forgets a refused item's reason (the caller dismissed it, or removed the item). */
  clear(id: string): void {
    const flight = this.#flights.get(id)
    if (flight === undefined || flight.state !== 'refused') return
    this.#flights.delete(id)
    this.#dropReason(flight)
    delete flight.item.dataset.conveyTether
  }

  // ── Connection ────────────────────────────────────────────────────────────

  #syncConnection(initial = false): void {
    const mode = this.getAttribute('network')
    const online =
      mode === 'online' ? true : mode === 'offline' ? false : typeof navigator === 'undefined' ? true : navigator.onLine !== false
    const changed = online !== this.#online
    this.#online = online
    const reflected = online ? 'online' : 'offline'
    if (this.getAttribute('connection') !== reflected) this.setAttribute('connection', reflected)
    if (!changed || initial || !online) return
    const hanging = [...this.#flights.values()].filter((f) => f.state === 'hanging')
    if (hanging.length === 0) return
    this.#announce(`Back online, ${this.#phrase(hanging[0]!).doing.toLowerCase()} ${hanging.length}`)
    for (const flight of hanging) this.#fly(flight, true)
  }

  // ── Flight ────────────────────────────────────────────────────────────────

  /** The item leaves its place: remembers what the tether will write over. */
  #takeOff(flight: Flight): void {
    const item = flight.item
    flight.saved = {
      transform: item.style.transform,
      tabindex: item.getAttribute('tabindex'),
      role: item.getAttribute('role'),
      label: item.getAttribute('aria-label'),
    }
  }

  #hang(flight: Flight): void {
    flight.state = 'hanging'
    flight.item.dataset.conveyTether = 'hanging'
    const geometry = this.#measure(flight)
    const path = this.#pathFor(flight)
    if (geometry !== null) path.setAttribute('d', geometry.slack)
    this.#drawIn(path, 'reveal')
    this.#moveItem(flight, geometry?.offset ?? { x: 0, y: 0 }, 'reveal')
    // While it hangs it is a control: pressing it takes it back.
    const item = flight.item
    if (flight.saved?.tabindex === null) item.setAttribute('tabindex', '0')
    if (flight.saved?.role === null) item.setAttribute('role', 'button')
    const text = (item.textContent ?? '').replace(/\s+/g, ' ').trim()
    item.setAttribute('aria-label', `${text === '' ? this.#subject() : text}, waiting for a connection. Press to take it back`)
    this.#announce(`${this.#subject()} waiting for a connection`)
    this.#emit('convey-tether-hang', flight)
  }

  /** Flies `flight`: from a slack line (`tighten`), or straight off. */
  #fly(flight: Flight, tighten: boolean): void {
    const wasHanging = flight.state === 'hanging' && tighten
    flight.state = 'flying'
    flight.item.dataset.conveyTether = 'flying'
    if (wasHanging) this.#release(flight)
    const geometry = this.#measure(flight)
    const path = this.#pathFor(flight)
    if (geometry !== null) {
      const from = path.getAttribute('d') ?? geometry.slack
      path.setAttribute('d', geometry.taut)
      if (wasHanging) {
        const { durationMs, easing } = this.#timing('morph')
        safeAnimate(path, [{ d: `path("${from}")` }, { d: `path("${geometry.taut}")` }], { duration: durationMs, easing })
      } else {
        this.#drawIn(path, 'reveal')
      }
      this.#moveItem(flight, geometry.offset, wasHanging ? 'morph' : 'reveal')
    }
    if (!wasHanging) this.#announce(`${this.#phrase(flight).doing} ${this.#subject().toLowerCase()}`)
    this.#emit('convey-tether-send', flight)
  }

  /** The item stops being the tether's control: tab stop, role and name go back to the caller's. */
  #release(flight: Flight): void {
    const item = flight.item
    const saved = flight.saved
    if (saved === null) return
    const restore = (name: string, value: string | null) => {
      if (value === null) item.removeAttribute(name)
      else item.setAttribute(name, value)
    }
    restore('tabindex', saved.tabindex)
    restore('role', saved.role)
    restore('aria-label', saved.label)
  }

  /** Puts the item back in its place; resolves when it is there. */
  #settle(flight: Flight, meaning: string): Promise<void> {
    const saved = flight.saved
    if (flight.state !== 'refused') delete flight.item.dataset.conveyTether
    if (saved === null) return Promise.resolve()
    const { durationMs, easing } = this.#timing(meaning)
    const anim = animateChange(flight.item, ['transform'], () => (flight.item.style.transform = saved.transform), {
      duration: durationMs,
      easing,
    })
    return anim === undefined ? Promise.resolve() : anim.finished.then(
      () => undefined,
      () => undefined,
    )
  }

  #moveItem(flight: Flight, offset: ConveyTetherPoint, meaning: string): void {
    const base = flight.saved?.transform ?? ''
    const transform = `translate(${offset.x}px, ${offset.y}px)${base === '' ? '' : ` ${base}`}`
    if (flight.item.style.transform === transform) return
    const { durationMs, easing } = this.#timing(meaning)
    animateChange(flight.item, ['transform'], () => (flight.item.style.transform = transform), { duration: durationMs, easing })
  }

  /** Draws a line in from the item's end. */
  #drawIn(path: SVGPathElement, meaning: string): void {
    path.style.strokeDashoffset = '0'
    const { durationMs, easing } = this.#timing(meaning)
    safeAnimate(path, [{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], { duration: durationMs, easing })
  }

  /**
   * Takes the line away: `to-destination` erases it from the item's end (the flight arrived),
   * `to-item` from the destination's end (it came home). Removes the path when done.
   */
  #retract(flight: Flight, toward: 'to-destination' | 'to-item', meaning: string): void {
    const path = flight.path
    flight.path = null
    if (path === null) return
    const end = toward === 'to-destination' ? '-1' : '1'
    const { durationMs, easing } = this.#timing(meaning)
    const anim = safeAnimate(path, [{ strokeDashoffset: '0' }, { strokeDashoffset: end }], {
      duration: durationMs,
      easing,
      fill: 'forwards',
    })
    if (anim === undefined) path.remove()
    else anim.finished.then(
      () => path.remove(),
      () => path.remove(),
    )
  }

  #pathFor(flight: Flight): SVGPathElement {
    if (flight.path !== null) return flight.path
    const path = this.ownerDocument.createElementNS(SVG_NS, 'path') as SVGPathElement
    path.setAttribute('pathLength', '1')
    path.dataset.id = flight.id
    this.#lines.append(path)
    flight.path = path
    return path
  }

  #dropReason(flight: Flight): void {
    flight.reason?.remove()
    flight.reason = null
  }

  // ── Geometry ──────────────────────────────────────────────────────────────

  #itemOf(id: string): HTMLElement | null {
    for (const el of this.querySelectorAll<HTMLElement>('[data-id]')) if (el.dataset.id === id) return el
    return null
  }

  #destinationOf(flight: Flight): HTMLElement | null {
    const all = [...this.querySelectorAll<HTMLElement>('[data-destination]')]
    const target = flight.act?.consequence.target
    return all.find((d) => d.dataset.destination === target) ?? all[0] ?? null
  }

  /** `el`'s box relative to the tether, without the translation the tether gave it. */
  #restBox(el: HTMLElement): ConveyTetherBox {
    const host = this.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    let tx = 0
    let ty = 0
    if (typeof DOMMatrixReadOnly === 'function' && typeof getComputedStyle === 'function') {
      const t = getComputedStyle(el).transform
      if (t !== '' && t !== 'none') {
        try {
          const m = new DOMMatrixReadOnly(t)
          tx = m.m41
          ty = m.m42
        } catch {
          // An unparseable transform: measure as drawn.
        }
      }
    }
    return { x: b.left - host.left - tx, y: b.top - host.top - ty, width: b.width, height: b.height }
  }

  #measure(flight: Flight): ConveyTetherGeometry | null {
    const destination = this.#destinationOf(flight)
    if (destination === null) return null
    const geometry = tetherGeometry(this.#restBox(flight.item), this.#restBox(destination))
    flight.geometry = geometry
    return geometry
  }

  #scheduleDraw(): void {
    if (this.#frame !== undefined || this.#flights.size === 0) return
    if (typeof requestAnimationFrame !== 'function') {
      this.#draw()
      return
    }
    this.#frame = requestAnimationFrame(() => {
      this.#frame = undefined
      this.#draw()
    })
  }

  /** Redraws every line from where things are now (after a resize or a scroll). */
  #draw(): void {
    for (const flight of this.#flights.values()) {
      if (flight.state === 'refused') {
        this.#placeReason(flight)
        continue
      }
      if (this.#drag?.flight === flight) continue
      const geometry = this.#measure(flight)
      if (geometry === null || flight.path === null) continue
      flight.path.setAttribute('d', flight.state === 'hanging' ? geometry.slack : geometry.taut)
    }
  }

  #placeReason(flight: Flight): void {
    const note = flight.reason
    if (note === null) return
    const box = this.#restBox(flight.item)
    note.style.left = `${r(box.x)}px`
    note.style.top = `${r(box.y + box.height + 2)}px`
  }

  #onMutation(): void {
    // An item the caller removed is no longer in flight; nothing is announced for it.
    for (const flight of [...this.#flights.values()]) {
      if (this.contains(flight.item)) continue
      this.#flights.delete(flight.id)
      flight.path?.remove()
      this.#dropReason(flight)
    }
    this.#scheduleDraw()
  }

  // ── Pull back ─────────────────────────────────────────────────────────────

  #hangingOf(target: EventTarget | null): Flight | undefined {
    if (!(target instanceof Element)) return undefined
    for (const flight of this.#flights.values()) {
      if (flight.state === 'hanging' && flight.item.contains(target)) return flight
    }
    return undefined
  }

  #onClick(e: MouseEvent): void {
    const flight = this.#hangingOf(e.target)
    if (flight === undefined) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (this.#suppressClick) {
      this.#suppressClick = false
      return
    }
    this.cancel(flight.id)
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const flight = this.#hangingOf(e.target)
    if (flight === undefined || e.target !== flight.item) return
    e.preventDefault()
    this.cancel(flight.id)
  }

  #onPointerDown(e: PointerEvent): void {
    if (e.button !== undefined && e.button !== 0) return
    const flight = this.#hangingOf(e.target)
    if (flight === undefined) return
    this.#suppressClick = false
    this.#drag = { flight, x: e.clientX, y: e.clientY, moved: false, pull: 0, pointerId: e.pointerId }
  }

  #onPointerMove(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId) return
    const geometry = drag.flight.geometry
    if (geometry === null) return
    const vx = e.clientX - drag.x
    const vy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(vx, vy) < DRAG_SLOP_PX) return
      drag.moved = true
      try {
        drag.flight.item.setPointerCapture?.(e.pointerId)
      } catch {
        // No pointer capture (jsdom, or the pointer is gone): the drag still follows host events.
      }
    }
    // Only the part of the motion away from the destination counts: the line is pulled back.
    const o = geometry.offset
    const hang = Math.hypot(o.x, o.y)
    const ux = hang === 0 ? 0 : -o.x / hang
    const uy = hang === 0 ? 0 : -o.y / hang
    const pull = Math.max(-hang, vx * ux + vy * uy)
    drag.pull = pull
    const x = r(o.x + ux * pull)
    const y = r(o.y + uy * pull)
    const base = drag.flight.saved?.transform ?? ''
    drag.flight.item.style.transform = `translate(${x}px, ${y}px)${base === '' ? '' : ` ${base}`}`
    // The line takes up its slack as it is pulled: taut at the mark.
    const from = { x: r(geometry.from.x - o.x + x), y: r(geometry.from.y - o.y + y) }
    drag.flight.path?.setAttribute('d', slackPath(from, geometry.to, 1 - pull / PULL_BACK_PX))
  }

  #onPointerUp(e: PointerEvent): void {
    const drag = this.#drag
    if (drag === undefined || e.pointerId !== drag.pointerId) return
    this.#endDrag(drag.moved && drag.pull >= PULL_BACK_PX)
  }

  #endDrag(pulledBack: boolean): void {
    const drag = this.#drag
    this.#drag = undefined
    if (drag === undefined || !drag.moved) return
    this.#suppressClick = true
    const flight = drag.flight
    if (pulledBack) {
      this.cancel(flight.id)
      return
    }
    // Let go short of the mark: it swings back to where it hangs.
    const geometry = flight.geometry
    if (geometry === null) return
    flight.path?.setAttribute('d', geometry.slack)
    this.#moveItem(flight, geometry.offset, 'morph')
  }

  // ── Words ─────────────────────────────────────────────────────────────────

  #timing(meaning: string): { durationMs: number; easing: string } {
    return toCss(grammarOf(this).get(meaning))
  }

  #phrase(flight: Flight): { doing: string; done: string } {
    return (flight.act !== null ? PHRASES[flight.act.verb] : undefined) ?? GENERIC
  }

  #subject(): string {
    const label = this.getAttribute('label')
    if (label === null || label.trim() === '') return 'Item'
    const l = label.trim()
    return l[0]!.toUpperCase() + l.slice(1)
  }

  #announce(text: string): void {
    this.#status.textContent = text
  }

  #emit(type: string, flight: Flight): void {
    const detail: ConveyTetherEventDetail = { id: flight.id, act: flight.act, item: flight.item }
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-tether')) {
  customElements.define('convey-tether', ConveyTetherElement)
}

