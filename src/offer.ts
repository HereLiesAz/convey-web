import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyShape, applyShape, type ConveyShapeToken } from './tokens/shape.js'
import { grammarOf } from './system.js'
import { nearestEscortRegistry } from './escort.js'
import type { ConveyGate } from './escort.js'
import { ConveyWeightBinding, type ConveyWeight } from './weight.js'

/**
 * The states an offered act moves through — the web port of convey's `ConveyOfferPhase`.
 * One element renders all of them — there is no separate spinner spawned for `progress`, no
 * separate toast for `success`.
 */
export type ConveyOfferPhase = 'invite' | 'progress' | 'success' | 'failure' | 'interrupted'

/**
 * The framework's `Act`, offered — the web port of convey's `ConveyOffer`: one declaration
 * carrying what several separate primitives in this library only offer piecemeal.
 *
 * - `gate` (a JS property, same as `<convey-escorted>` — a predicate function can't be an
 *   attribute), if set, means this act is blocked until `gate.isSatisfied()`; clicking while
 *   blocked performs the Refuse-and-escort sequence instead of dispatching `convey-invoke`.
 * - `interruptible`, if set, means clicking during `phase="progress"` dispatches
 *   `convey-interrupt` instead of doing nothing — Interrupt, one of the jobs an element can count toward
 *   `employment.four-jobs` (no particular job is owed): a way to stop an act while it's in
 *   flight.
 * - `invite`/`progress`/`success`/`failure`/`interrupted` render from the same element via
 *   named slots, morphing shape/color/size between them (the `morph` grammar meaning) rather
 *   than one being swapped for another.
 *
 * A *destructive* act's required inverse is not a parameter here — it is `<convey-reversal>`
 * wrapping this element, with a `convey-invoke` listener calling `state.destroy(item)`.
 *
 * ```html
 * <convey-offer purpose="Send the invoice" weight="primary" phase="invite">
 *   <span slot="invite">Send</span>
 *   <span slot="progress">…</span>
 *   <span slot="success">✓</span>
 *   <span slot="interrupted">Cancelled</span>
 * </convey-offer>
 * <script>
 *   const offer = document.querySelector('convey-offer')
 *   offer.gate = new ConveyGate('email', () => email.value !== '')
 *   offer.addEventListener('convey-invoke', async () => {
 *     offer.setAttribute('phase', 'progress')
 *     offer.setAttribute('phase', (await send()) ? 'success' : 'failure')
 *   })
 * </script>
 * ```
 *
 * Attributes: `purpose` (what the act does, in words: the box's accessible name and what the
 * phase announcements are about — mirrors `ConveyConstruct`'s `purpose`), `phase`, `weight`
 * (default `secondary`; a value that is not a level throws `ConveyViolationError`, like
 * `<convey-weight>`; the level the offer presents, demoted while two visible Heroics contest the
 * slot, is reflected as `resolved-weight`), `interruptible`, `target-color`/
 * `target-content-color` (CSS colors), `target-width`/`target-height` (CSS lengths, unset =
 * wrap content). Does not self-mutate `phase` — the caller owns it, since only the caller's
 * own work knows when it settles, same contract as the Kotlin original.
 *
 * Slots: `invite`, `progress`, `success`, `failure` (falls back to `invite`'s content while
 * empty — the common case where Invite and Failure read identically, "Send"/"Send"),
 * `interrupted`.
 *
 * Accessibility: the box is a `role="button"` named by `purpose`, focusable while the act can
 * be taken (Enter and Space act like a click) and `aria-disabled` while it cannot (`success`,
 * `interrupted`, and `progress` unless `interruptible`). It carries `aria-busy` during
 * `progress`, and a polite live region announces each phase change after the first ("<purpose>:
 * in progress / done / failed / interrupted"), so a person who cannot see the morph still
 * learns how the act went. A gated act stays focusable, because blocked is a state to be
 * escorted out of, not a reason to hide the control.
 */
export class ConveyOfferElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['phase', 'weight', 'purpose', 'interruptible', 'target-color', 'target-content-color', 'target-width', 'target-height']
  }

  #shadow!: ShadowRoot
  #box!: HTMLElement
  #status!: HTMLElement
  #gate: ConveyGate | null = null
  readonly #weight = new ConveyWeightBinding(this, {
    fallback: 'secondary',
    onPresent: () => {
      if (this.#styled) this.#applyStyle(true)
    },
  })
  #styled = false
  #shape: ConveyShapeToken = ConveyShape.Medium
  #announcedPhase: ConveyOfferPhase | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        :host([hidden]) { display: none; }
        .box { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }
        .box[data-enabled="true"] { cursor: pointer; }
        .box[data-enabled="false"] { cursor: default; }
        .box:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
        slot { display: none; }
        slot.active { display: contents; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="box" part="box" role="button">
        <slot name="invite"></slot>
        <slot name="progress"></slot>
        <slot name="success"></slot>
        <slot name="failure"></slot>
        <slot name="interrupted"></slot>
      </div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#box = this.#shadow.querySelector('.box')!
    this.#status = this.#shadow.querySelector('.status')!
    this.#box.addEventListener('click', () => this.#handleClick())
    this.#box.addEventListener('keydown', (e) => {
      if (e.target !== this.#box || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      this.#handleClick()
    })
    // The failure fallback depends on whether anything is slotted there, which can change later.
    this.#shadow.querySelector('slot[name="failure"]')!.addEventListener('slotchange', () => this.#applyPhaseVisibility())
  }

  connectedCallback(): void {
    upgradeProperties(this, ['gate', 'shape'])
    this.#weight.connect()
    this.#applyStyle(false)
    this.#styled = true
    this.#applyPhaseVisibility()
  }

  disconnectedCallback(): void {
    this.#weight.disconnect()
    this.#styled = false
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'weight') {
      this.#weight.sync()
      return
    }
    if (name === 'purpose' || name === 'interruptible') {
      this.#applyPhaseVisibility()
      return
    }
    if (name === 'phase') {
      this.#applyStyle(true)
      this.#applyPhaseVisibility()
      return
    }
    this.#applyStyle(true)
  }

  get gate(): ConveyGate | null {
    return this.#gate
  }

  set gate(value: ConveyGate | null) {
    this.#gate = value
  }

  /**
   * The clip shape applied to the offer's own box — a JS property (not an attribute) since a
   * `ConveyShapeToken` isn't a primitive, same reasoning as `gate`. Defaults to
   * `ConveyShape.Medium`, matching this element's own prior fixed behavior. Mirrors
   * `ConveyOffer`'s `targetShape` parameter on the Kotlin side, which this element's shape was
   * missing entirely until now — `<convey-expressive-offer>` (`components/expressive-offer.ts`)
   * is the first real consumer, swapping this per `phase`.
   */
  get shape(): ConveyShapeToken {
    return this.#shape
  }

  set shape(value: ConveyShapeToken) {
    this.#shape = value
    if (this.isConnected) applyShape(this.#box, value)
  }

  /**
   * The fill `target-color`/`target-content-color` fall back to when unset. None here, so a plain
   * offer paints nothing it was not told to; a subclass whose shape swap needs a fill to be
   * visible overrides this.
   */
  protected defaultColors(): { color?: string; contentColor?: string } {
    return {}
  }

  /**
   * The level this offer presents: its resolved weight while registered (one rung lower while
   * two visible Heroics contest the slot), else its declaration, defaulting to `secondary`. Also
   * reflected as the `resolved-weight` attribute. A subclass that paints by weight reads this,
   * never the declared `weight` attribute.
   */
  protected presentedWeight(): ConveyWeight {
    return this.#weight.presented ?? 'secondary'
  }

  #phase(): ConveyOfferPhase {
    const raw = this.getAttribute('phase')
    return raw === 'progress' || raw === 'success' || raw === 'failure' || raw === 'interrupted' ? raw : 'invite'
  }

  #interruptible(): boolean {
    return this.hasAttribute('interruptible')
  }

  #enabled(): boolean {
    const phase = this.#phase()
    if (phase === 'invite' || phase === 'failure') return true
    if (phase === 'progress') return this.#interruptible()
    return false // success, interrupted
  }

  #applyPhaseVisibility(): void {
    const phase = this.#phase()
    const slots = this.#shadow.querySelectorAll('slot')
    slots.forEach((slot) => slot.classList.remove('active'))

    let activeSlotName: ConveyOfferPhase = phase
    if (phase === 'failure') {
      const failureSlot = this.#shadow.querySelector('slot[name="failure"]') as HTMLSlotElement
      if (failureSlot.assignedNodes({ flatten: true }).length === 0) activeSlotName = 'invite'
    }
    this.#shadow.querySelector(`slot[name="${activeSlotName}"]`)?.classList.add('active')

    const enabled = this.#enabled()
    this.#box.dataset.enabled = String(enabled)
    this.#box.tabIndex = enabled ? 0 : -1
    this.#box.setAttribute('aria-disabled', String(!enabled))
    if (phase === 'progress') this.#box.setAttribute('aria-busy', 'true')
    else this.#box.removeAttribute('aria-busy')
    const purpose = this.getAttribute('purpose')
    if (purpose !== null && purpose !== '') this.#box.setAttribute('aria-label', purpose)
    else this.#box.removeAttribute('aria-label')

    if (phase !== this.#announcedPhase) {
      const first = this.#announcedPhase === undefined
      this.#announcedPhase = phase
      const outcome = { invite: '', progress: 'in progress', success: 'done', failure: 'failed', interrupted: 'interrupted' }[phase]
      this.#status.textContent = first || outcome === '' ? '' : `${purpose ?? 'Action'}: ${outcome}`
    }
  }

  #applyStyle(animate: boolean): void {
    applyShape(this.#box, this.#shape)

    const defaults = this.defaultColors()
    const targetColor = this.getAttribute('target-color') ?? defaults.color ?? null
    const targetContentColor = this.getAttribute('target-content-color') ?? defaults.contentColor ?? null
    const targetWidth = this.getAttribute('target-width')
    const targetHeight = this.getAttribute('target-height')

    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    animateChange(
      this.#box,
      ['backgroundColor', 'color', 'width', 'height'],
      () => {
        if (targetColor !== null) this.#box.style.backgroundColor = targetColor
        if (targetContentColor !== null) this.#box.style.color = targetContentColor
        this.#box.style.width = targetWidth ?? ''
        this.#box.style.height = targetHeight ?? ''
      },
      { duration: durationMs, easing, animate },
    )
  }

  #handleClick(): void {
    const phase = this.#phase()

    if (phase === 'progress') {
      if (this.#interruptible()) this.dispatchEvent(new CustomEvent('convey-interrupt'))
      return
    }
    if (!this.#enabled()) return

    const satisfied = this.#gate?.isSatisfied() ?? true
    if (satisfied) {
      this.dispatchEvent(new CustomEvent('convey-invoke'))
      return
    }
    void this.#refuseAndEscort(this.#gate!.identity)
  }

  async #refuseAndEscort(identity: string): Promise<void> {
    const shake = safeAnimate(
      this.#box,
      [
        { transform: 'translateX(0px)' },
        { transform: 'translateX(-6px)' },
        { transform: 'translateX(6px)' },
        { transform: 'translateX(0px)' },
      ],
      { duration: 160, easing: 'ease-out' },
    )
    // A cancelled shake (the element left the page) rejects `finished`; the escort still goes.
    await shake?.finished.catch(() => undefined)
    await nearestEscortRegistry(this)?.escortTo(identity)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-offer')) {
  customElements.define('convey-offer', ConveyOfferElement)
}
