import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { animateChange, toCss } from './tokens/motion.js'
import { ConveyShape, applyShape, type ConveyShapeToken } from './tokens/shape.js'
import { grammarOf } from './system.js'
import { announce, announceRefusal, clearAnnouncements, nearestEscortRegistry, playRefuseShake, refusalReason } from './escort.js'
import type { ConveyGate } from './escort.js'
import { ConveyViolationError, ConveyWeightBinding, type ConveyWeight } from './weight.js'
import { composedClosest, composedParent, whenContextReady } from './context.js'
import { nearestActRegistry, type ConveyActRegistry } from './act-registry.js'
import { ConveyAct, reversalWindowMillis, type ConveyActVerb } from './act.js'

/**
 * The states an offered act moves through — the web port of convey's `ConveyOfferPhase`.
 * One element renders all of them — there is no separate spinner spawned for `progress`, no
 * separate toast for `success`.
 */
export type ConveyOfferPhase = 'invite' | 'progress' | 'success' | 'failure' | 'interrupted'

/**
 * `convey-invoke`'s `detail` when the offer carries an `act`. Without one the event carries no
 * detail, as before.
 */
export interface ConveyOfferInvokeDetail {
  readonly act: ConveyAct
  readonly verb: ConveyActVerb
  /** The act's meaning in the grammar vocabulary, or `undefined` when it has none (`ConveyActMeanings`). */
  readonly meaning: string | undefined
  /** The `<convey-reversal>` this offer sits in, or `null`. Always set for a reversible destruction. */
  readonly reversal: Element | null
  /**
   * The `<convey-fuse>` this offer sits in, or `null`. The listener lights it with
   * `detail.fuse.start(detail.act)`; the offer never does (the caller owns the work).
   */
  readonly fuse: Element | null
}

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
 * ### Built from an Act
 *
 * `act` (a JS property, a `ConveyAct` from `act.ts`) declares the act itself, and the offer
 * derives from it what the attributes and the `gate` property otherwise say piecemeal:
 *
 * - **weight**: the act's `emphasis` is the declared level (registered, resolved and reflected as
 *   `resolved-weight` exactly as the attribute would be). While `act` is set the `weight`
 *   attribute is ignored; clear `act` and it applies again.
 * - **gate and escort**: the act's `requires`. A click while any gate is unmet refuses and
 *   escorts to the first unmet gate's `livesAt` (the `<convey-gate-location identity>` with that
 *   value). The `gate` property is ignored while `act` is set.
 * - **meaning**: `convey-invoke`'s `detail` is a `ConveyOfferInvokeDetail` carrying the act, its
 *   verb and its grammar meaning, so the listener animates the consequence with
 *   `grammarOf(offer).get(detail.meaning)` instead of picking a meaning by name. Verbs the
 *   grammar has no meaning for give `undefined` (see `ConveyActMeanings`). The offer's own
 *   phase morph stays `morph`: that is one element changing state, not the consequence.
 * - **reversal**: a reversible destruction (`ConveyAct.destroy`, which always has an inverse)
 *   must be offered from inside a `<convey-reversal>` (the item it destroys, `behavior.ghost`).
 *   Connecting it, or setting such an act while connected, anywhere else throws
 *   `ConveyViolationError` (from `connectedCallback` that is reported, as for weight). When the
 *   reversal has no `window-ms` of its own, the offer sets it to `reversalWindowMillis(act)`
 *   (10 s for an item); an explicit `window-ms` wins. The reversal is `detail.reversal`, so the
 *   listener calls `detail.reversal.state.destroy(detail.reversal.item)`, and the residue's
 *   restore is where the act's `inverse` is rendered. The offer does not call `destroy` itself:
 *   the caller owns the work, as with `phase`. A destruction declared with
 *   `destroyIrreversibly` has nothing to restore and is not required to sit in a reversal.
 *   Only "inside" is checked: an offer's slots are its phase content, so a reversal inside an
 *   offer would vanish with the phase and is not a place for a residue. An offer in a
 *   `<convey-shoal>`'s `acts` slot is a shared act on the selection, and the shoal is its
 *   reversal: `detail.reversal.state.destroy(detail.reversal.item)` collapses the selection into
 *   one Ghost (`shoal.ts`).
 * - **fuse**: an act the world cannot take back, but whose commit can wait (a send, a
 *   `destroyIrreversibly`), can be offered from inside a `<convey-fuse>` wrapping the element that
 *   shows its consequence. The fuse is `detail.fuse`, and the listener settles the consequence
 *   and lights it with `detail.fuse.start(detail.act)`, then does the real work on the fuse's
 *   `convey-commit`. The offer does not start the fuse, as it does not call `destroy` on a
 *   reversal. A reversible destruction inside a fuse still needs its `<convey-reversal>`, and the
 *   fuse refuses it.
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
 * escorted out of, not a reason to hide the control; a refused press is announced in the same
 * region as "<purpose>: <reason>", where `reason` is an attribute (the words for what the act is
 * waiting on) and defaults to `needs <gate identity>`, the `livesAt` of an act's unmet gate.
 */
export class ConveyOfferElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['phase', 'weight', 'purpose', 'interruptible', 'target-color', 'target-content-color', 'target-width', 'target-height']
  }

  #shadow!: ShadowRoot
  #box!: HTMLElement
  #status!: HTMLElement
  #gate: ConveyGate | null = null
  #act: ConveyAct | null = null
  /** The `window-ms` this offer last wrote onto its reversal, so a later act can replace it. */
  #wroteWindow: string | undefined
  readonly #weight = new ConveyWeightBinding(this, {
    fallback: 'secondary',
    declared: () => this.#act?.emphasis ?? this.getAttribute('weight'),
    onPresent: () => {
      if (this.#styled) this.#applyStyle(true)
    },
  })
  #styled = false
  #shape: ConveyShapeToken = ConveyShape.Medium
  #announcedPhase: ConveyOfferPhase | undefined
  #actRegistry: ConveyActRegistry | undefined
  #cancelPending: (() => void) | undefined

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
      <div class="status" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions"></div>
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
    upgradeProperties(this, ['gate', 'shape', 'act'])
    this.#weight.connect()
    this.#applyStyle(false)
    this.#styled = true
    this.#applyPhaseVisibility()
    this.#bindReversal()
    this.#cancelPending = whenContextReady(this, () => {
      this.#actRegistry = nearestActRegistry(this)
      this.#syncActRegistration()
    })
  }

  disconnectedCallback(): void {
    this.#weight.disconnect()
    this.#styled = false
    this.#cancelPending?.()
    this.#actRegistry?.unregister(this)
    this.#actRegistry = undefined
  }

  /**
   * Focuses the offer's own box (the control), so a caller, or an escort, can bring a person to
   * it: the host itself is not focusable.
   */
  override focus(options?: FocusOptions): void {
    this.#box.focus(options)
  }

  /**
   * Presses the offer as a person would: the same path as a pointer click or Enter on the box,
   * gate, escort and phase rules included (`HTMLElement.click()` on the host would not reach the
   * box). The click is a real event on the box, so an enclosing `<convey-fuse>` or
   * `<convey-escorted>` sees it in its capture phase.
   */
  override click(): void {
    this.#box.click()
  }

  #syncActRegistration(): void {
    if (this.#actRegistry === undefined) return
    if (this.#act === null) this.#actRegistry.unregister(this)
    else this.#actRegistry.register(this, this.#act)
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
   * The act this offer offers, or `null` (the default) for an offer configured by attributes and
   * `gate`. See "Built from an Act" above. Anything other than a `ConveyAct` or `null` throws
   * `ConveyViolationError`.
   */
  get act(): ConveyAct | null {
    return this.#act
  }

  set act(value: ConveyAct | null) {
    if (value !== null && value !== undefined && !ConveyAct.isAct(value)) {
      throw new ConveyViolationError('<convey-offer>.act must be a ConveyAct made by one of its factories, or null.')
    }
    this.#act = value ?? null
    if (!this.isConnected) return
    this.#weight.sync()
    this.#bindReversal()
    this.#syncActRegistration()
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
      if (first || outcome === '') clearAnnouncements(this.#status)
      else announce(this.#status, `${purpose ?? 'Action'}: ${outcome}`)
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

    const act = this.#act
    if (act !== null) {
      const blocking = act.blockingGate()
      if (blocking !== null) {
        void this.#refuseAndEscort(blocking.livesAt)
        return
      }
      const detail: ConveyOfferInvokeDetail = {
        act,
        verb: act.verb,
        meaning: act.meaning,
        reversal: reversalHostOf(this),
        fuse: composedClosest(this, 'convey-fuse'),
      }
      this.dispatchEvent(new CustomEvent('convey-invoke', { detail }))
      return
    }

    const satisfied = this.#gate?.isSatisfied() ?? true
    if (satisfied) {
      this.dispatchEvent(new CustomEvent('convey-invoke'))
      return
    }
    void this.#refuseAndEscort(this.#gate!.identity)
  }

  /**
   * A reversible destruction needs the `<convey-reversal>` its inverse is rendered by, and that
   * reversal's window comes from the act's scope unless it states its own.
   */
  #bindReversal(): void {
    const act = this.#act
    if (act === null || act.consequence.kind !== 'destroy' || act.inverse === null) return
    const reversal = reversalHostOf(this)
    if (reversal === null) {
      throw new ConveyViolationError(
        `<convey-offer> offers "${act.id}", a reversible destruction, outside any <convey-reversal>. ` +
          'Offer it from inside the <convey-reversal> of the item it destroys (or from the acts slot of a ' +
          '<convey-shoal>, for its selection), so its residue can be ' +
          'pulled back (behavior.ghost), or declare it with ConveyAct.destroyIrreversibly if nothing can bring it back.',
      )
    }
    const current = reversal.getAttribute('window-ms')
    if (current !== null && current !== this.#wroteWindow) return
    const derived = String(reversalWindowMillis(act))
    this.#wroteWindow = derived
    if (current !== derived) reversal.setAttribute('window-ms', derived)
  }

  async #refuseAndEscort(identity: string): Promise<void> {
    const purpose = this.getAttribute('purpose')
    const reason = refusalReason(this.getAttribute('reason'), identity)
    announceRefusal(this.#status, purpose !== null && purpose !== '' ? `${purpose}: ${reason}` : reason)
    await playRefuseShake(this.#box, grammarOf(this))
    await nearestEscortRegistry(this)?.escortTo(identity)
  }
}

/**
 * Where a destruction this offer makes leaves its residue: the nearest enclosing
 * `<convey-reversal>`, or the `<convey-shoal>` whose `acts` slot the offer sits in (a shared act
 * on the selection, whose Ghost is the shoal's), whichever comes first going up.
 */
function reversalHostOf(el: Element): Element | null {
  let node: Element | null = el
  while (node !== null) {
    if (node.localName === 'convey-reversal') return node
    if (node.getAttribute('slot') === 'acts' && node.parentElement?.localName === 'convey-shoal') return node.parentElement
    node = composedParent(node)
  }
  return null
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-offer')) {
  customElements.define('convey-offer', ConveyOfferElement)
}
