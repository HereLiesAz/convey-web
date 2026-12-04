import { ConveyElementBase } from './base.js'
import { grammarOf, whenContextReady } from './context.js'
import { ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { librarySpec } from './grammar.js'
import { defaultReversalWindows } from './act.js'
import { VISUALLY_HIDDEN, announce } from './escort.js'
import { overlayLocal } from './overlay.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for onboarding carousels and empty-state tours. Invented in this
 * library.
 *
 * A carousel explains a collection before the person has one, in pages they swipe past. An
 * understudy shows it instead, in the collection itself: an empty collection holds one honest
 * example of the thing it will hold, and that example performs its own loop once, at Tell speed,
 * then rests, marked as an example, until the person makes their first real one. Then it leaves
 * as a Ghost they can bring back.
 *
 * - **The example** is the light-DOM child marked `data-understudy`. Real items are the children
 *   with `data-id`. The example shows only while there are none.
 * - **The loop** plays once, the first time the empty collection is on screen: the example grows
 *   out of the element named by `origin` (the control that creates items, by id) as a created item
 *   would, on the grammar's `tell`; then each descendant marked `data-understudy-step`, in document
 *   order, is pulsed once on `tell` (that attribute's value is what the step teaches, read out by
 *   the live region: "swipe to archive"). Then the example settles to rest: 55 % ink, a dashed
 *   1px outline (`dismiss`). `replay()` plays it again.
 * - **The example is not operable.** It is `inert` throughout: an example that did something
 *   would be a lie. The live region reads it once instead ("Example note: Groceries. Swipe to
 *   archive").
 * - **The first Create:** when a real item appears while the example is showing, the example
 *   collapses to a thin strip (`dismiss`) with a button laid over it: the Ghost, "Example note
 *   removed. Press to bring it back", for `window-ms` (default 10 s, the item scope). Pressing it
 *   brings the example back at rest; letting the window pass removes it for good (`hidden`) and
 *   fires `convey-understudy-dismiss`. Focus on the Ghost holds the window. A collection that
 *   already has items when it connects never shows the example, and an example dismissed for
 *   good does not return when the collection empties again: the person has been shown.
 *
 * ```html
 * <button id="new-note">New note</button>
 * <convey-understudy label="note" origin="new-note">
 *   <article data-understudy>
 *     <h3>Groceries</h3>
 *     <span data-understudy-step="swipe to archive">⇢</span>
 *   </article>
 * </convey-understudy>
 * ```
 *
 * It writes `inert`, `hidden`, and inline `opacity`, `outline`, `outline-offset`, `height`,
 * `overflow`, `transform`, `transform-origin` and `box-shadow` onto the example, and puts back what
 * the caller had there when the example leaves or the element disconnects.
 *
 * Reduced motion: under `rest` nothing moves. The example is at rest from the start, the
 * collapse is at once, and the live region still reads the example and its steps.
 *
 * Attributes: `label` (what an item is called, default "item"), `origin`, `window-ms`. Reflected:
 * `state` (`waiting`, `performing`, `resting`, `ghost`, `gone`). Methods: `replay()`,
 * `dismiss()` (as if the window had passed), `restore()`. Event: `convey-understudy-dismiss`.
 *
 * Jobs (`employment.jobs`): Invite (it shows what to make), Identify (what the collection holds),
 * Locate (where items will be), Report (the collection is empty: this one is an example).
 */

/** The jobs an understudy does (`employment.jobs`). */
export const ConveyUnderstudyJobs: readonly ConveyJob[] = Object.freeze(['invite', 'identify', 'locate', 'report'])

export type ConveyUnderstudyState = 'waiting' | 'performing' | 'resting' | 'ghost' | 'gone'

/** The Ghost strip's height in px. */
export const UNDERSTUDY_GHOST_PX = 28
/** The example's ink at rest. */
export const UNDERSTUDY_REST_OPACITY = 0.55

const MAX_TIMER_MS = 2 ** 31 - 1
const TOUCHED = ['opacity', 'outline', 'outline-offset', 'height', 'overflow', 'box-sizing', 'padding-block', 'visibility', 'transform', 'transform-origin', 'box-shadow'] as const

/**
 * The transform that puts a box of `to`'s size and place onto `from`'s (origin top left): the
 * first frame of growing out of `from`.
 */
export function growFrom(
  from: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
  to: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
): string {
  const sx = to.width > 0 ? from.width / to.width : 1
  const sy = to.height > 0 ? from.height / to.height : 1
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sx}, ${sy})`
}

/** What the live region reads for an example: its text and its steps. */
export function understudyReading(label: string, text: string, steps: readonly string[]): string {
  const said = text.replace(/\s+/g, ' ').trim()
  const parts = [`Example ${label}${said === '' ? '' : `: ${said}`}`]
  for (const step of steps) if (step.trim() !== '') parts.push(step.trim()[0]!.toUpperCase() + step.trim().slice(1))
  return parts.join('. ')
}

export class ConveyUnderstudyElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label']
  }

  #shadow: ShadowRoot
  #ghost: HTMLButtonElement
  #status: HTMLElement
  #state: ConveyUnderstudyState = 'waiting'
  #example: HTMLElement | null = null
  #saved = new Map<string, string>()
  #savedInert = false
  #savedHidden = false
  #timer: ReturnType<typeof setTimeout> | undefined
  #held = false
  #run = 0
  /** The loop's running animations, cancelled when it is cut short. */
  #playing = new Set<Animation>()
  #cancelPending: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #mutations: MutationObserver | undefined
  #visibility: IntersectionObserver | undefined
  #resize: ResizeObserver | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        :host([hidden]) { display: none; }
        .ghost {
          position: absolute; display: none; margin: 0; padding: 0 0.75em; border: 0; box-sizing: border-box;
          background: none; color: inherit; font: inherit; font-size: 0.75em; letter-spacing: 0.04em; text-align: left;
          cursor: pointer; opacity: 0.6;
        }
        :host([state="ghost"]) .ghost { display: block; }
        .ghost::before { content: ''; position: absolute; inset: -8px 0; }
        .ghost:focus-visible { outline: 1px solid currentColor; outline-offset: -1px; }
        .status { ${VISUALLY_HIDDEN} }
      </style>
      <slot></slot>
      <button class="ghost" part="ghost" type="button"></button>
      <div class="status" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions"></div>
    `
    this.#ghost = this.#shadow.querySelector('.ghost')!
    this.#status = this.#shadow.querySelector('.status')!
    this.#ghost.addEventListener('click', () => this.restore())
    this.#ghost.addEventListener('focus', () => {
      this.#held = true
      this.#clearWindow()
    })
    this.#ghost.addEventListener('blur', () => {
      this.#held = false
      if (this.#state === 'ghost') this.#startWindow()
    })
  }

  /** Where the example is: `waiting` (not yet on screen), `performing`, `resting`, `ghost` or `gone`. */
  get state(): ConveyUnderstudyState {
    return this.#state
  }

  connectedCallback(): void {
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveyUnderstudyJobs))
    })
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#evaluate())
      this.#mutations.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id'] })
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.#resize = new ResizeObserver(() => this.#placeGhost())
      this.#resize.observe(this)
    }
    this.#example = this.querySelector<HTMLElement>('[data-understudy]')
    if (this.#state === 'waiting' && this.#realCount() > 0) {
      // Already has items: the person needs no example.
      this.#leave(false)
    }
    this.#evaluate()
    if (this.#state === 'ghost' && !this.#held) this.#startWindow()
    this.#render()
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#mutations?.disconnect()
    this.#mutations = undefined
    this.#visibility?.disconnect()
    this.#visibility = undefined
    this.#resize?.disconnect()
    this.#resize = undefined
    this.#clearWindow()
    this.#stopLoop()
  }

  attributeChangedCallback(): void {
    this.#render()
  }

  /** Plays the loop again (from rest). */
  replay(): void {
    if (this.#state !== 'resting' && this.#state !== 'performing') return
    this.#stopLoop()
    void this.#perform()
  }

  /** Brings a Ghost back as the example, at rest. */
  restore(): void {
    if (this.#state !== 'ghost' || this.#example === null) return
    this.#clearWindow()
    const example = this.#example
    const { durationMs, easing } = toCss(grammarOf(this).get('reveal'))
    animateChange(example, ['height', 'opacity'], () => {
      this.#setStyle(example, 'height', null)
      this.#setStyle(example, 'overflow', null)
      this.#setStyle(example, 'box-sizing', null)
      this.#setStyle(example, 'padding-block', null)
      this.#setStyle(example, 'visibility', null)
      this.#rest(example)
    }, { duration: durationMs, easing })
    this.#setState('resting')
    this.#say(`Example ${this.#label()} back`)
  }

  /** Removes the example for good, as the end of the Ghost's window does. */
  dismiss(): void {
    if (this.#state === 'gone') return
    this.#leave(true)
  }

  // ── What the collection holds ─────────────────────────────────────────────

  #realCount(): number {
    let n = 0
    for (const el of this.querySelectorAll('[data-id]')) if (this.#example === null || !this.#example.contains(el)) n++
    return n
  }

  #evaluate(): void {
    const found = this.querySelector<HTMLElement>('[data-understudy]')
    if (found !== this.#example) {
      // The caller replaced the example: let the old one go, and take the new one where we are.
      if (this.#example !== null) this.#giveBack(this.#example)
      this.#example = found
      if (found !== null && (this.#state === 'resting' || this.#state === 'performing')) this.#take(found, true)
    }
    if (this.#example === null) return
    const real = this.#realCount()
    if (this.#state === 'waiting' && real === 0) this.#waitForStage()
    else if ((this.#state === 'resting' || this.#state === 'performing') && real > 0) this.#toGhost()
    else if (this.#state === 'waiting' && real > 0) this.#leave(false)
  }

  #waitForStage(): void {
    const example = this.#example!
    this.#take(example, false)
    if (this.#visibility !== undefined) return
    if (typeof IntersectionObserver === 'undefined') {
      void this.#perform()
      return
    }
    this.#visibility = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      this.#visibility?.disconnect()
      this.#visibility = undefined
      if (this.#state === 'waiting') void this.#perform()
    }, { threshold: 0.5 })
    this.#visibility.observe(example)
  }

  // ── The loop ──────────────────────────────────────────────────────────────

  async #perform(): Promise<void> {
    const example = this.#example
    if (example === null) return
    const run = ++this.#run
    const steps = [...example.querySelectorAll<HTMLElement>('[data-understudy-step]')]
    this.#setState('performing')
    this.#say(understudyReading(this.#label(), example.textContent ?? '', steps.map((s) => s.dataset.understudyStep ?? '')))
    if (ConveyMotionPolicy.current === 'rest') {
      this.#rest(example)
      this.#setState('resting')
      return
    }
    const grammar = grammarOf(this)
    const tell = toCss(librarySpec(grammar, 'tell'))
    // Full ink while it performs.
    this.#setStyle(example, 'opacity', '1')
    this.#setStyle(example, 'outline', '1px solid transparent')
    const originId = this.getAttribute('origin')
    const origin = originId === null ? null : this.ownerDocument.getElementById(originId)
    const entrance = safeAnimate(
      example,
      origin !== null
        ? [
            { transformOrigin: '0 0', transform: growFrom(origin.getBoundingClientRect(), example.getBoundingClientRect()), opacity: 0 },
            { transformOrigin: '0 0', transform: 'none', opacity: 1 },
          ]
        : [
            { transform: 'scale(0.96)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
      { duration: tell.durationMs, easing: tell.easing },
    )
    await this.#play(entrance)
    for (const step of steps) {
      if (run !== this.#run) return
      const pulse = safeAnimate(
        step,
        [
          { transform: 'scale(1)', boxShadow: '0 0 0 0 transparent' },
          { transform: 'scale(1.08)', boxShadow: '0 0 0 1px currentColor', offset: 0.35 },
          { transform: 'scale(1)', boxShadow: '0 0 0 0 transparent' },
        ],
        { duration: tell.durationMs, easing: tell.easing },
      )
      await this.#play(pulse)
    }
    if (run !== this.#run || this.#state !== 'performing') return
    const settle = toCss(grammar.get('dismiss'))
    animateChange(example, ['opacity'], () => this.#rest(example), { duration: settle.durationMs, easing: settle.easing })
    this.#setState('resting')
  }

  async #play(animation: Animation | undefined): Promise<void> {
    if (animation === undefined) return
    this.#playing.add(animation)
    await animation.finished.catch(() => undefined)
    this.#playing.delete(animation)
  }

  /** Cuts the loop short: whatever it is playing stops where the next state takes over. */
  #stopLoop(): void {
    this.#run++
    for (const animation of this.#playing) animation.cancel()
    this.#playing.clear()
  }

  #rest(example: HTMLElement): void {
    this.#setStyle(example, 'opacity', String(UNDERSTUDY_REST_OPACITY))
    this.#setStyle(example, 'outline', '1px dashed currentColor')
    this.#setStyle(example, 'outline-offset', '-1px')
  }

  // ── The Ghost ─────────────────────────────────────────────────────────────

  #toGhost(): void {
    const example = this.#example!
    this.#stopLoop()
    const { durationMs, easing } = toCss(grammarOf(this).get('dismiss'))
    animateChange(example, ['height', 'opacity'], () => {
      this.#setStyle(example, 'overflow', 'hidden')
      // The strip is exactly the Ghost's height whatever padding the example carries, and shows none of its content.
      this.#setStyle(example, 'box-sizing', 'border-box')
      this.#setStyle(example, 'padding-block', '0')
      this.#setStyle(example, 'visibility', 'hidden')
      this.#setStyle(example, 'height', `${UNDERSTUDY_GHOST_PX}px`)
      this.#setStyle(example, 'opacity', '0.22')
    }, { duration: durationMs, easing })
    this.#setState('ghost')
    this.#placeGhost()
    this.#say(`Example ${this.#label()} removed`)
    if (!this.#held) this.#startWindow()
  }

  #placeGhost(): void {
    if (this.#state !== 'ghost' || this.#example === null) return
    const local = overlayLocal(this)(this.#example.getBoundingClientRect())
    Object.assign(this.#ghost.style, {
      left: `${local.left}px`,
      top: `${local.top}px`,
      width: `${local.width}px`,
      height: `${UNDERSTUDY_GHOST_PX}px`,
    })
  }

  #windowMs(): number {
    const raw = this.getAttribute('window-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_TIMER_MS) : defaultReversalWindows.item
  }

  #startWindow(): void {
    this.#clearWindow()
    if (!this.isConnected) return
    this.#timer = setTimeout(() => this.#leave(true), this.#windowMs())
  }

  #clearWindow(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = undefined
  }

  /** The example leaves for good; `announced` for an exit the person saw. */
  #leave(announced: boolean): void {
    this.#clearWindow()
    this.#stopLoop()
    this.#visibility?.disconnect()
    this.#visibility = undefined
    const hadFocus = this.#shadow.activeElement === this.#ghost
    if (this.#example !== null) {
      this.#giveBack(this.#example)
      this.#example.hidden = true
    }
    this.#setState('gone')
    if (announced) {
      // Focus was on the Ghost, which is gone: give it to the first real item that takes it.
      if (hadFocus) [...this.querySelectorAll<HTMLElement>('[data-id]')].find((el) => el.tabIndex >= 0)?.focus()
      this.dispatchEvent(new CustomEvent('convey-understudy-dismiss', { bubbles: true }))
    }
  }

  // ── Borrowed styles ───────────────────────────────────────────────────────

  /** Takes the example over: inert, and (unless `atRest`) as it will start the loop. */
  #take(example: HTMLElement, atRest: boolean): void {
    if (this.#saved.size === 0) {
      for (const prop of TOUCHED) this.#saved.set(prop, example.style.getPropertyValue(prop))
      this.#savedInert = example.hasAttribute('inert')
      this.#savedHidden = example.hidden
    }
    example.toggleAttribute('inert', true)
    example.hidden = false
    if (atRest || ConveyMotionPolicy.current === 'rest') this.#rest(example)
  }

  #giveBack(example: HTMLElement): void {
    for (const [prop, value] of this.#saved) {
      if (value === '') example.style.removeProperty(prop)
      else example.style.setProperty(prop, value)
    }
    if (this.#saved.size > 0) {
      example.toggleAttribute('inert', this.#savedInert)
      example.hidden = this.#savedHidden
    }
    this.#saved.clear()
  }

  #setStyle(example: HTMLElement, prop: (typeof TOUCHED)[number], value: string | null): void {
    if (value === null) {
      const before = this.#saved.get(prop) ?? ''
      if (before === '') example.style.removeProperty(prop)
      else example.style.setProperty(prop, before)
    } else example.style.setProperty(prop, value)
  }

  // ── Words ─────────────────────────────────────────────────────────────────

  #label(): string {
    return this.getAttribute('label') || 'item'
  }

  #setState(state: ConveyUnderstudyState): void {
    this.#state = state
    this.#render()
  }

  #render(): void {
    this.setAttribute('state', this.#state)
    this.#ghost.textContent = `Example ${this.#label()} · bring back`
    this.#ghost.setAttribute('aria-label', `Example ${this.#label()} removed. Press to bring it back`)
  }

  #say(text: string): void {
    announce(this.#status, text)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-understudy')) {
  customElements.define('convey-understudy', ConveyUnderstudyElement)
}
