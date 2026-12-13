import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyColorVar } from './tokens/color.js'
import { ConveyMotionPolicy, animateChange, toCss } from './tokens/motion.js'
import { followShape } from './tokens/shape.js'
import { grammarOf } from './system.js'
import type { ConveyJob } from './employment.js'
import { Emitter, alpha, employ } from './invention-support.js'

/**
 * ConveyLens: whole-catalog attribute spotlight for exploration and comparison UIs. The web
 * port of convey's `ConveyLens`.
 *
 * It replaces opening ten detail pages to check one spec. Choosing an attribute ("Battery",
 * "License", "Cancellation") brings that one attribute forward across every visible item at once
 * while the others recede.
 *
 * ```html
 * <convey-lens attribute-names="Battery,Weight,Price">
 *   <article><b>Aria</b> <span data-lens-attribute="Battery">20 h</span> <span data-lens-attribute="Weight">1.2 kg</span></article>
 *   <article><b>Bryn</b> <span data-lens-attribute="Battery">14 h</span> <span data-lens-attribute="Weight">0.9 kg</span></article>
 * </convey-lens>
 * ```
 *
 * The default slot is the catalog: every descendant carrying `data-lens-attribute="<name>"` is a
 * slot for that attribute. The highlighted one scales to 1.08 and takes a 1px primary outline
 * (inset, so it takes no room); the receded ones scale to 0.94 (convey's numbers), animated with the
 * grammar's `reveal` (forward) or `dismiss` (receding) meaning. Under the `rest` motion policy
 * (`prefers-reduced-motion`) nothing scales; the outline and the `data-lens` marker
 * (`highlighted` / `receded`) still say which is which.
 *
 * Attributes: `attribute-names` (comma separated; the `attributeNames` property takes an array,
 * for names that contain a comma), `active` (the spotlighted attribute, or none), `label` (the
 * strip's accessible name, default "Spotlight an attribute"). Event: `convey-lens-change`
 * (`detail.attribute`, `null` once cleared). Each button's name is convey's: "Spotlight X across
 * catalog", or "Clear X spotlight" while it is the active one.
 */

/** Everything a lens control does (`employment.jobs`). */
export const ConveyLensJobs: readonly ConveyJob[] = ['report', 'group', 'locate', 'invite']

/** Highlighted scale (convey's `1.08f`). */
export const LENS_HIGHLIGHT_SCALE = 1.08
/** Receded scale (convey's `0.94f`). */
export const LENS_RECEDE_SCALE = 0.94

/** The target scale of an attribute slot: pure form of `conveyLensAttribute`'s `targetScale`. */
export function lensScale(highlighted: boolean, receded: boolean, policy: 'full' | 'economy' | 'rest'): number {
  if (policy === 'rest') return 1
  return highlighted ? LENS_HIGHLIGHT_SCALE : receded ? LENS_RECEDE_SCALE : 1
}

/** State holder tracking which attribute is currently spotlighted across the catalog. */
export class ConveyLensState extends Emitter {
  #active: string | null = null

  get activeAttribute(): string | null {
    return this.#active
  }
  focus(attribute: string): void {
    if (this.#active === attribute) return
    this.#active = attribute
    this.notify()
  }
  toggle(attribute: string): void {
    this.#active = this.#active === attribute ? null : attribute
    this.notify()
  }
  clear(): void {
    if (this.#active === null) return
    this.#active = null
    this.notify()
  }
  isHighlighted(attribute: string): boolean {
    return this.#active === attribute
  }
  isReceded(attribute: string): boolean {
    return this.#active !== null && this.#active !== attribute
  }
}

export interface ConveyLensChangeDetail {
  attribute: string | null
}

export class ConveyLensElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['attribute-names', 'active', 'label']
  }

  #bar!: HTMLElement
  #state = new ConveyLensState()
  #unsubscribe: (() => void) | undefined
  #names: string[] = []
  #release: (() => void) | undefined
  #mutations: MutationObserver | undefined
  #policy: (() => void) | undefined
  #reflecting = false

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .bar { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-block-end: 0.5rem; }
        button {
          font: inherit; font-size: 0.75rem; color: inherit; background: transparent; cursor: pointer;
          padding: 0.25rem 0.625rem; border: 1px solid ${alpha('currentColor', 25)};
          ${followShape('control', '0.625rem')}
        }
        button[data-active] { color: ${ConveyColorVar.Primary}; border-color: ${ConveyColorVar.Primary}; }
      </style>
      <div class="bar" part="bar" role="group"></div>
      <slot></slot>
    `
    this.#bar = shadow.querySelector('.bar')!
    this.#bar.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button[data-attribute]') as HTMLElement | null
      if (button) this.#state.toggle(button.dataset.attribute!)
    })
    this.#subscribe()
  }

  /** The state this lens reads and writes. Assigning one lets several lenses (or code) share it. */
  get state(): ConveyLensState {
    return this.#state
  }
  set state(value: ConveyLensState) {
    this.#unsubscribe?.()
    this.#state = value
    this.#subscribe()
    this.#render(false)
  }

  get attributeNames(): readonly string[] {
    return this.#names
  }
  set attributeNames(value: readonly string[]) {
    this.#names = [...new Set(value)]
    this.#renderBar()
  }

  get active(): string | null {
    return this.#state.activeAttribute
  }
  set active(value: string | null) {
    if (value === null || value === '') this.#state.clear()
    else this.#state.focus(value)
  }

  connectedCallback(): void {
    upgradeProperties(this, ['attributeNames', 'state', 'active'])
    this.#release = employ(this, ConveyLensJobs)
    if (this.hasAttribute('attribute-names')) this.#readNames()
    if (this.hasAttribute('active')) this.active = this.getAttribute('active')
    this.#syncLabel()
    this.#render(false)
    if (typeof MutationObserver !== 'undefined') {
      this.#mutations = new MutationObserver(() => this.#paintCatalog(false))
      this.#mutations.observe(this, { childList: true, subtree: true })
    }
    this.#policy = ConveyMotionPolicy.subscribe(() => this.#paintCatalog(false))
  }

  disconnectedCallback(): void {
    this.#release?.()
    this.#mutations?.disconnect()
    this.#policy?.()
    this.#policy = undefined
  }

  attributeChangedCallback(name: string): void {
    if (this.#reflecting) return
    if (name === 'attribute-names') this.#readNames()
    else if (name === 'active') this.active = this.getAttribute('active')
    else this.#syncLabel()
  }

  #readNames(): void {
    this.attributeNames = (this.getAttribute('attribute-names') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '')
  }

  #syncLabel(): void {
    this.#bar.setAttribute('aria-label', this.getAttribute('label') ?? 'Spotlight an attribute')
  }

  #subscribe(): void {
    let previous = this.#state.activeAttribute
    this.#unsubscribe = this.#state.onChange(() => {
      const current = this.#state.activeAttribute
      if (current === previous) return
      previous = current
      this.#render(true)
      this.#reflecting = true
      if (current === null) this.removeAttribute('active')
      else this.setAttribute('active', current)
      this.#reflecting = false
      this.dispatchEvent(
        new CustomEvent<ConveyLensChangeDetail>('convey-lens-change', { detail: { attribute: current }, bubbles: true }),
      )
    })
  }

  #renderBar(): void {
    this.#bar.replaceChildren(
      ...this.#names.map((name) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = name
        button.dataset.attribute = name
        return button
      }),
    )
    this.#render(false)
  }

  #render(animate: boolean): void {
    for (const button of this.#bar.querySelectorAll<HTMLElement>('button')) {
      const attribute = button.dataset.attribute!
      const active = this.#state.isHighlighted(attribute)
      button.toggleAttribute('data-active', active)
      button.setAttribute('aria-label', active ? `Clear ${attribute} spotlight` : `Spotlight ${attribute} across catalog`)
    }
    this.#paintCatalog(animate)
  }

  /** Scales and outlines every `[data-lens-attribute]` slot in the catalog. */
  #paintCatalog(animate: boolean): void {
    const policy = ConveyMotionPolicy.current
    for (const slot of this.querySelectorAll<HTMLElement>('[data-lens-attribute]')) {
      const attribute = slot.dataset.lensAttribute!
      const highlighted = this.#state.isHighlighted(attribute)
      const receded = this.#state.isReceded(attribute)
      const scale = lensScale(highlighted, receded, policy)
      const meaning = receded ? 'dismiss' : 'reveal'
      const { durationMs, easing } = toCss(grammarOf(this).get(meaning))
      if (getComputedStyle(slot).display === 'inline') slot.style.display = 'inline-block'
      const marker = highlighted ? 'highlighted' : receded ? 'receded' : ''
      if (marker) slot.dataset.lens = marker
      else delete slot.dataset.lens
      animateChange(
        slot,
        ['transform'],
        () => {
          slot.style.transform = scale === 1 ? '' : `scale(${scale})`
          slot.style.boxShadow = highlighted ? `inset 0 0 0 1px ${ConveyColorVar.Primary}` : ''
          slot.style.borderRadius = highlighted ? '0.375rem' : ''
        },
        { duration: durationMs, easing, animate },
      )
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-lens')) {
  customElements.define('convey-lens', ConveyLensElement)
}
