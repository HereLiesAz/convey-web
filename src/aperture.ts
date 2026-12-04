import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { grammarOf, whenContextReady } from './context.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { librarySpec } from './grammar.js'
import { ConveyActGate } from './act.js'
import {
  VISUALLY_HIDDEN,
  announce,
  bringIntoView,
  nearestEscortRegistry,
  playRefuseShake,
  type ConveyEscortRegistry,
} from './escort.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for permission pre-prompts ("We'd like to use your camera" screens
 * before the browser's own prompt, and the dead grey box after a refusal). Invented in this
 * library.
 *
 * A closed iris sits exactly where the feed will appear. It asks nothing on load. It is the
 * question, in place: pressing it (click, Enter, Space, or `engage()`) is the person asking for
 * the camera, and only then is the platform asked.
 *
 * - **Closed:** six blades meet at the centre. Pointing at it or focusing it parts them a hair
 *   (the `tell` meaning), which is how it says it opens. Nothing else marks it.
 * - **Asking:** the blades part to a small opening (`reveal`) while the platform's own prompt is up.
 * - **Open:** granted, the blades swing clear (`reveal`) and the slotted content (the `<video>`,
 *   the map) is what is left. `convey-aperture-open` carries what the request returned (the
 *   `MediaStream`, the `GeolocationPosition`). `close()` closes it again (`dismiss`).
 * - **Refused:** denied, the blades close again and shake once (`refuse`), and the label becomes
 *   the reason ("Camera blocked. Allow it in this site's settings"). The aperture is now an Escort
 *   whose gate lives outside the app: pressing it says the reason again, shakes, and escorts to
 *   the `<convey-gate-location>` named by `gate` (the place that explains where the setting is),
 *   and fires a cancelable `convey-aperture-escort` (a native shell can open its own settings).
 *   When the browser reports that the permission changed to granted (the Permissions API's
 *   `change`), the aperture asks again without being pressed and opens: the gate was resolved
 *   where it lives, and the act it was blocking completes.
 *
 * Asking is `request` (a function returning a promise; it resolves with the value to hand over
 * and rejects to refuse). Without one, `permission` picks a built-in requester:
 * `camera`/`microphone` (`getUserMedia`), `geolocation` (`getCurrentPosition`), `notifications`
 * (`Notification.requestPermission`). With neither, pressing simply opens. With `permission`
 * set, the current state is read once on connect: already denied is refused at once (the
 * platform would not prompt again); already granted opens on press without a prompt.
 *
 * It is also a gate other acts can require: `aperture.gate` is a `ConveyActGate` whose condition
 * is "open" and whose `livesAt` is this aperture (its `identity`, default the `permission`), and
 * the aperture registers itself as that location, so an offer that needs the camera escorts here.
 *
 * ```html
 * <convey-system>
 *   <convey-aperture permission="camera" gate="camera-help" style="width:320px;height:240px">
 *     <video autoplay playsinline muted></video>
 *   </convey-aperture>
 *   <convey-gate-location identity="camera-help"><p>…</p></convey-gate-location>
 * </convey-system>
 * <script>
 *   aperture.addEventListener('convey-aperture-open', (e) => (video.srcObject = e.detail.value))
 * </script>
 * ```
 *
 * Drawing: an SVG over the box, `currentColor` blade edges on `--convey-aperture-blade` (default
 * `#0b0b0b`). Each blade is a half-plane hinged on a pin outside the box; turning every blade by
 * the same angle about its pin leaves a regular hexagonal opening whose inradius is
 * `apertureOpening(angle)`. While not open the content is `inert`.
 *
 * Reduced motion: under `rest` the blades are set where they end, the hover part is skipped and
 * so is the shake; the words carry the rest.
 *
 * Attributes: `permission`, `label` (default from `permission`, else "Access"), `reason`
 * (overrides the refusal text), `gate`, `identity`; `state` is reflected (`closed`, `asking`,
 * `open`, `refused`). Properties: `request`, `gate` (read-only, the `ConveyActGate`), `value`.
 * Methods: `engage()`, `close()`. Events: `convey-aperture-open` (`{ value }`),
 * `convey-aperture-refuse` (`{ reason, error }`), `convey-aperture-close`,
 * `convey-aperture-escort` (`{ reason, gate }`, cancelable).
 *
 * Jobs (`employment.jobs`): Invite (it is the request), Locate (it is where the feed will be),
 * Warn (refused, it says why), Report (its state), Receive (the feed lands where it was asked for).
 */

/** The jobs an aperture does (`employment.jobs`). */
export const ConveyApertureJobs: readonly ConveyJob[] = Object.freeze(['invite', 'locate', 'warn', 'report', 'receive'])

export type ConveyApertureState = 'closed' | 'asking' | 'open' | 'refused'

/** `detail` of `convey-aperture-refuse`. */
export interface ConveyApertureRefuseDetail {
  readonly reason: string
  readonly error: unknown
}

/**
 * How far each blade's pin sits from the centre, in units of half the box's longer side (the iris
 * is drawn over a 2-unit square that covers the box).
 */
export const APERTURE_PIN = 1.5
/** Blade angles (degrees about each pin) for each pose. 0 has every blade edge through the centre. */
export const APERTURE_ANGLES = Object.freeze({ closed: 0, tell: 4, asking: 9, open: 92 })

const BLADES = 6

/**
 * The inradius of the hexagonal opening left when every blade has turned `angleDeg` about its pin,
 * in the same units as `pin`: `pin * sin(angle)`, and 0 for a closed (negative) angle.
 */
export function apertureOpening(angleDeg: number, pin = APERTURE_PIN): number {
  return Math.max(0, pin * Math.sin((angleDeg * Math.PI) / 180))
}

/** Whether a failed request means the person (or a policy) said no, rather than "there is none". */
export function isPermissionDenial(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false
  const named = error as { name?: unknown; code?: unknown; PERMISSION_DENIED?: unknown }
  if (named.name === 'NotAllowedError' || named.name === 'SecurityError' || named.name === 'PermissionDeniedError') return true
  // GeolocationPositionError: code 1 is PERMISSION_DENIED.
  return typeof named.code === 'number' && named.code === 1 && 'PERMISSION_DENIED' in named
}

const LABELS: Readonly<Record<string, string>> = {
  camera: 'Camera',
  microphone: 'Microphone',
  geolocation: 'Location',
  notifications: 'Notifications',
}

/** What an aperture for `permission` is called when it has no `label`. */
export function apertureLabel(permission: string | null): string {
  return (permission !== null && LABELS[permission]) || 'Access'
}

/** The refusal's words for `label` and the error the request failed with. */
export function apertureReason(label: string, error: unknown): string {
  if (isPermissionDenial(error)) return `${label} blocked. Allow it in this site's settings`
  const name = error !== null && typeof error === 'object' ? (error as { name?: unknown }).name : undefined
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${label.toLowerCase()} found`
  return `${label} unavailable`
}

/** The built-in requesters, by `permission`. Each resolves with what was granted or rejects. */
export const ConveyApertureRequesters: Readonly<Record<string, () => Promise<unknown>>> = Object.freeze({
  camera: () => navigator.mediaDevices.getUserMedia({ video: true }),
  microphone: () => navigator.mediaDevices.getUserMedia({ audio: true }),
  geolocation: () =>
    new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject)),
  notifications: async () => {
    const answer = await Notification.requestPermission()
    if (answer !== 'granted') throw new DOMException('Notifications were not allowed', 'NotAllowedError')
    return answer
  },
})

const SVG_NS = 'http://www.w3.org/2000/svg'

function stopTracks(value: unknown): void {
  const tracks = (value as { getTracks?: () => Array<{ stop(): void }> } | null)?.getTracks
  if (typeof tracks === 'function') for (const track of tracks.call(value)) track.stop()
}

export class ConveyApertureElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label', 'identity', 'permission']
  }

  /** How to ask. Resolve with the value to hand over; reject to refuse. */
  request: (() => Promise<unknown>) | null = null

  #shadow: ShadowRoot
  /** Every turning part: six blades, then their six leading edges. */
  #blades: SVGElement[] = []
  #content: HTMLElement
  #label: HTMLElement
  #status: HTMLElement
  #state: ConveyApertureState = 'closed'
  #value: unknown = undefined
  #reason = ''
  #ask = 0
  #permissionStatus: PermissionStatus | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #escort: ConveyEscortRegistry | undefined
  #registered: { identity: string; travel: () => void } | undefined
  #cancelPending: (() => void) | undefined
  #gate: ConveyActGate | undefined

  readonly #onPermissionChange = () => this.#permissionChanged()
  readonly #onClick = (e: MouseEvent) => {
    if (this.#state === 'open') return
    e.preventDefault()
    this.engage()
  }
  readonly #onKey = (e: KeyboardEvent) => {
    if (this.#state === 'open' || e.target !== this) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      this.engage()
    }
  }
  readonly #onEnter = () => this.#hover(true)
  readonly #onLeave = () => this.#hover(false)

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; overflow: hidden; cursor: pointer; -webkit-tap-highlight-color: transparent; }
        :host([hidden]) { display: none; }
        :host([state="open"]) { cursor: auto; }
        :host(:focus-visible) { outline: 1px solid currentColor; outline-offset: 2px; }
        .content { position: absolute; inset: 0; }
        .content ::slotted(*) { width: 100%; height: 100%; display: block; object-fit: cover; }
        svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: hidden; }
        rect { fill: var(--convey-aperture-blade, #0b0b0b); stroke: none; }
        line { stroke: currentColor; stroke-opacity: 0.5; stroke-width: 1px; vector-effect: non-scaling-stroke; }
        .label {
          position: absolute; left: 0.75em; bottom: 0.6em; right: 0.75em; pointer-events: none;
          font-size: 0.75em; letter-spacing: 0.04em; opacity: 0.62;
        }
        :host([state="open"]) .label { display: none; }
        .status { ${VISUALLY_HIDDEN} }
      </style>
      <div class="content" inert><slot></slot></div>
      <svg part="iris" viewBox="-1 -1 2 2" preserveAspectRatio="xMidYMid slice" aria-hidden="true"></svg>
      <div class="label" part="label" aria-hidden="true"></div>
      <div class="status" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions"></div>
    `
    this.#content = this.#shadow.querySelector('.content')!
    this.#label = this.#shadow.querySelector('.label')!
    this.#status = this.#shadow.querySelector('.status')!
    const svg = this.#shadow.querySelector('svg')!
    // Two passes over the same six pins: the blades, then each blade's leading edge on top of
    // them all, from where it meets the opening outward, so the edges read as a pinwheel the way
    // a real iris's do (a plain stacking order would hide all but the top blade's).
    for (const layer of ['blades', 'edges'] as const) {
      const group = this.ownerDocument.createElementNS(SVG_NS, 'g')
      group.setAttribute('class', layer)
      for (let k = 0; k < BLADES; k++) {
        const theta = (k * 360) / BLADES
        const rad = (theta * Math.PI) / 180
        // The pin, with the blade's edge through it pointing at the centre at angle 0.
        const pin = this.ownerDocument.createElementNS(SVG_NS, 'g')
        pin.setAttribute(
          'transform',
          `translate(${(APERTURE_PIN * Math.cos(rad)).toFixed(5)} ${(APERTURE_PIN * Math.sin(rad)).toFixed(5)}) rotate(${theta + 180})`,
        )
        let part: SVGElement
        if (layer === 'blades') {
          part = this.ownerDocument.createElementNS(SVG_NS, 'rect')
          for (const [name, value] of [['x', '-4'], ['y', '0'], ['width', '8'], ['height', '4']]) part.setAttribute(name!, value!)
        } else {
          // From the centre's foot at angle 0 (on the opening's side, up to 60 degrees) outward.
          part = this.ownerDocument.createElementNS(SVG_NS, 'line')
          for (const [name, value] of [['x1', String(APERTURE_PIN)], ['y1', '0'], ['x2', '4'], ['y2', '0']]) part.setAttribute(name!, value!)
        }
        part.style.transform = `rotate(${APERTURE_ANGLES.closed}deg)`
        pin.appendChild(part)
        group.appendChild(pin)
        this.#blades.push(part)
      }
      svg.appendChild(group)
    }
  }

  /** Where the aperture is: `closed`, `asking`, `open` or `refused`. */
  get state(): ConveyApertureState {
    return this.#state
  }

  /** What the granted request resolved with (the stream, the position), while open. */
  get value(): unknown {
    return this.#value
  }

  /** The gate "this aperture is open", living at this aperture, for acts that need what it shows. */
  get gate(): ConveyActGate {
    const identity = this.#identity()
    if (this.#gate === undefined || this.#gate.livesAt !== identity) {
      this.#gate = new ConveyActGate(identity, identity, () => this.#state === 'open')
    }
    return this.#gate
  }

  connectedCallback(): void {
    upgradeProperty(this, 'request')
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0
    this.addEventListener('click', this.#onClick)
    this.addEventListener('keydown', this.#onKey)
    this.addEventListener('pointerenter', this.#onEnter)
    this.addEventListener('pointerleave', this.#onLeave)
    this.addEventListener('focus', this.#onEnter)
    this.addEventListener('blur', this.#onLeave)
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyApertureJobs))
      this.#escort = nearestEscortRegistry(this)
      this.#syncLocation()
    })
    this.#render()
    void this.#watchPermission()
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.removeEventListener('click', this.#onClick)
    this.removeEventListener('keydown', this.#onKey)
    this.removeEventListener('pointerenter', this.#onEnter)
    this.removeEventListener('pointerleave', this.#onLeave)
    this.removeEventListener('focus', this.#onEnter)
    this.removeEventListener('blur', this.#onLeave)
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#releaseLocation()
    this.#escort = undefined
    this.#permissionStatus?.removeEventListener('change', this.#onPermissionChange)
    this.#permissionStatus = undefined
    // A request still pending when the aperture leaves is not wanted any more.
    this.#ask++
  }

  attributeChangedCallback(name: string): void {
    if (name === 'identity' || name === 'permission') this.#syncLocation()
    if (name === 'permission' && this.isConnected) void this.#watchPermission()
    this.#render()
  }

  /** The person asks for what the aperture shows: ask, open, or (refused) escort to the gate. */
  engage(): void {
    if (this.#state === 'open' || this.#state === 'asking') return
    if (this.#state === 'refused') {
      void this.#escortToGate()
      return
    }
    void this.#request()
  }

  /** Closes an open (or asking) aperture: the blades meet again. The caller stops the feed. */
  close(): void {
    if (this.#state !== 'open' && this.#state !== 'asking') return
    this.#ask++
    this.#value = undefined
    this.#setState('closed')
    this.#turn(APERTURE_ANGLES.closed, 'dismiss')
    this.#say(`${this.#name()} closed`)
    this.dispatchEvent(new CustomEvent('convey-aperture-close', { bubbles: true }))
  }

  // ── Asking ────────────────────────────────────────────────────────────────

  async #request(): Promise<void> {
    const ask = ++this.#ask
    const requester = this.request ?? ConveyApertureRequesters[this.getAttribute('permission') ?? ''] ?? null
    if (requester === null) {
      this.#open(undefined)
      return
    }
    this.#setState('asking')
    this.#turn(APERTURE_ANGLES.asking, 'reveal')
    this.#say(`Asking for ${this.#name().toLowerCase()}`)
    let value: unknown
    try {
      value = await requester()
    } catch (error) {
      if (ask === this.#ask) await this.#refuse(error)
      return
    }
    if (ask !== this.#ask) {
      // Closed or gone while asking: what arrived is not wanted.
      stopTracks(value)
      return
    }
    this.#open(value)
  }

  #open(value: unknown): void {
    this.#value = value
    this.#reason = ''
    this.#setState('open')
    this.#turn(APERTURE_ANGLES.open, 'reveal')
    this.#say(`${this.#name()} open`)
    this.dispatchEvent(new CustomEvent('convey-aperture-open', { bubbles: true, detail: { value } }))
  }

  async #refuse(error: unknown, quietly = false): Promise<void> {
    this.#value = undefined
    this.#reason = this.getAttribute('reason') || apertureReason(this.#name(), error)
    this.#setState('refused')
    this.#turn(APERTURE_ANGLES.closed, quietly ? 'snap' : 'dismiss')
    if (!quietly) this.#say(this.#reason)
    this.dispatchEvent(
      new CustomEvent<ConveyApertureRefuseDetail>('convey-aperture-refuse', {
        bubbles: true,
        detail: { reason: this.#reason, error },
      }),
    )
    if (!quietly) await playRefuseShake(this.#shadow.querySelector('svg')!, grammarOf(this))
  }

  async #escortToGate(): Promise<void> {
    this.#say(this.#reason)
    await playRefuseShake(this.#shadow.querySelector('svg')!, grammarOf(this))
    const gate = this.getAttribute('gate')
    const proceed = this.dispatchEvent(
      new CustomEvent('convey-aperture-escort', { bubbles: true, cancelable: true, detail: { reason: this.#reason, gate } }),
    )
    if (proceed && gate !== null) await this.#escort?.escortTo(gate)
  }

  // ── The permission, where it lives ────────────────────────────────────────

  async #watchPermission(): Promise<void> {
    this.#permissionStatus?.removeEventListener('change', this.#onPermissionChange)
    this.#permissionStatus = undefined
    const name = this.getAttribute('permission')
    const permissions = typeof navigator !== 'undefined' ? navigator.permissions : undefined
    if (name === null || permissions === undefined || typeof permissions.query !== 'function') return
    let status: PermissionStatus
    try {
      status = await permissions.query({ name: name as PermissionName })
    } catch {
      return // This engine cannot say (Firefox and camera): ask on press and find out.
    }
    if (!this.isConnected || this.getAttribute('permission') !== name) return
    this.#permissionStatus = status
    status.addEventListener('change', this.#onPermissionChange)
    if (status.state === 'denied' && this.#state === 'closed') {
      await this.#refuse(new DOMException('Permission denied', 'NotAllowedError'), true)
    }
  }

  #permissionChanged(): void {
    const state = this.#permissionStatus?.state
    if (state === 'granted' && this.#state === 'refused') {
      // Resolved where it lives: the act it was blocking goes ahead.
      this.#say(`${this.#name()} allowed`)
      void this.#request()
    } else if (state === 'denied' && this.#state !== 'refused') {
      if (this.#state === 'open') stopTracks(this.#value)
      this.#ask++
      void this.#refuse(new DOMException('Permission denied', 'NotAllowedError'))
    } else if (state === 'prompt' && this.#state === 'refused') {
      this.#reason = ''
      this.#setState('closed')
    }
  }

  // ── As a gate location ────────────────────────────────────────────────────

  #identity(): string {
    return this.getAttribute('identity') || this.getAttribute('permission') || 'aperture'
  }

  #syncLocation(): void {
    this.#releaseLocation()
    if (this.#escort === undefined) return
    const identity = this.#identity()
    const travel = () => {
      bringIntoView(this)
      this.focus()
    }
    this.#registered = { identity, travel }
    this.#escort.register(identity, travel)
  }

  #releaseLocation(): void {
    if (this.#registered !== undefined) this.#escort?.unregister(this.#registered.identity, this.#registered.travel)
    this.#registered = undefined
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  /** The hover/focus tell: the blades part a hair. A transient pose, so not under `rest`. */
  #hover(on: boolean): void {
    if (this.#state !== 'closed' || ConveyMotionPolicy.current === 'rest') return
    this.#turn(on ? APERTURE_ANGLES.tell : APERTURE_ANGLES.closed, on ? 'tell' : 'dismiss')
  }

  /** Turns every blade to `angle` about its pin on `meaning` (`snap`: at once). */
  #turn(angle: number, meaning: string): void {
    const grammar = grammarOf(this)
    const spec =
      meaning === 'snap'
        ? { durationMs: 0, easing: 'linear' }
        : toCss(meaning === 'tell' ? librarySpec(grammar, 'tell') : grammar.get(meaning))
    for (const blade of this.#blades) {
      animateChange(
        blade as unknown as HTMLElement,
        ['transform'],
        () => {
          blade.style.transform = `rotate(${angle}deg)`
        },
        { duration: spec.durationMs, easing: spec.easing, animate: spec.durationMs > 0 },
      )
    }
  }

  #setState(state: ConveyApertureState): void {
    this.#state = state
    this.#render()
  }

  #name(): string {
    return this.getAttribute('label') || apertureLabel(this.getAttribute('permission'))
  }

  #render(): void {
    const name = this.#name()
    this.setAttribute('state', this.#state)
    const open = this.#state === 'open'
    this.#content.toggleAttribute('inert', !open)
    if (open) {
      this.removeAttribute('role')
      this.removeAttribute('aria-label')
      this.removeAttribute('aria-busy')
      if (this.getAttribute('tabindex') === '0') this.tabIndex = -1
    } else {
      this.setAttribute('role', 'button')
      if (this.tabIndex < 0) this.tabIndex = 0
      this.setAttribute(
        'aria-label',
        this.#state === 'refused'
          ? `${this.#reason}. Press for where to allow it`
          : this.#state === 'asking'
            ? `${name}, asking`
            : `${name}. Press to open`,
      )
      if (this.#state === 'asking') this.setAttribute('aria-busy', 'true')
      else this.removeAttribute('aria-busy')
    }
    this.#label.textContent = this.#state === 'refused' ? this.#reason : name
  }

  #say(text: string): void {
    announce(this.#status, text)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-aperture')) {
  customElements.define('convey-aperture', ConveyApertureElement)
}
