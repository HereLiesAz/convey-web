import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { ConveyMotionPolicy } from './tokens/motion.js'
import { ConveyPracticeRegistry } from './practice.js'

/**
 * The Decoration channel — the Conveyance clause `text.act-decoration` (reference-binding,
 * typography scope; "Text as an Act"): any
 * span of text that **is** an Act, rather than merely describing one, carries a persistent
 * visual marker distinguishing it from the static text around it. Plain text never borrows
 * Decoration for emphasis — the moment it did, the signal would stop meaning "you can act on
 * this."
 *
 * `<convey-act-text>` is that persistent marker (a literal `text-decoration: underline`) *plus*
 * the taught half: an unpracticed instance performs one Tell-scale burst through the existing
 * kinetic-typography engine (`<convey-kinetic-text>`, from the separate opt-in
 * `@hereliesaz/convey-web/kinetic` entry point) shortly after first appearing, exactly once —
 * `text.act-decoration` is explicit this is one signal in two registers, not two separate mechanisms, and that
 * the taught half draws on the vocabulary already in the framework rather than a bespoke
 * gesture. `<convey-kinetic-text>` is created via `document.createElement` (never statically
 * imported), the same bundle-boundary pattern `<convey-design>`/`<convey-svo-scene>` already
 * use — if the kinetic entry point hasn't been loaded, this degrades to a plain underlined
 * `<span>` with no burst rather than throwing.
 *
 * A `ConveyPracticeRegistry` (own instance by default, or shared via the `registry` property)
 * remembers "already taught": once a real activation has been recorded for this instance's key,
 * the burst never fires again. The key is the element itself unless `practice-key` names a
 * shared one, so two "Delete" acts do not teach (or silence) each other by sharing a label. The
 * burst also fires at most once per element, not on every reconnect or text change; it is
 * skipped entirely under `ConveyMotionPolicy`'s `rest`.
 *
 * The marker is a real control: a focusable `role="button"` named by its text that Enter and
 * Space activate like a click, so an Act written in prose is as operable from the keyboard as
 * from a pointer.
 *
 * ```html
 * <convey-act-text text="terms of service"></convey-act-text>
 * <script>
 *   document.querySelector('convey-act-text').addEventListener('convey-click', () => openTerms())
 * </script>
 * ```
 *
 * Attributes: `text` (the label; falls back to the element's own text content) and
 * `practice-key` (optional shared practice identity).
 */
export class ConveyActTextElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['text', 'practice-key']
  }

  #marker!: HTMLElement
  #registry: ConveyPracticeRegistry = new ConveyPracticeRegistry()
  #told = false
  #tellTimer: ReturnType<typeof setTimeout> | undefined

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-block; }
        .marker { text-decoration: underline; cursor: pointer; }
        .marker:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      </style>
      <span class="marker" part="marker" role="button" tabindex="0"></span>
    `
    this.#marker = shadow.querySelector('.marker')!
    this.#marker.addEventListener('click', () => this.#activate())
    this.#marker.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      this.#activate()
    })
  }

  connectedCallback(): void {
    upgradeProperty(this, 'registry')
    this.#render()
  }

  disconnectedCallback(): void {
    if (this.#tellTimer !== undefined) clearTimeout(this.#tellTimer)
    this.#tellTimer = undefined
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.#render()
  }

  get registry(): ConveyPracticeRegistry {
    return this.#registry
  }
  set registry(value: ConveyPracticeRegistry) {
    this.#registry = value
    if (this.isConnected) this.#render()
  }

  #key(): unknown {
    return this.getAttribute('practice-key') ?? this
  }

  #activate(): void {
    this.#registry.recordOperation(this.#key())
    this.dispatchEvent(new CustomEvent('convey-click'))
  }

  #render(): void {
    const text = this.getAttribute('text') ?? this.textContent ?? ''
    this.#marker.replaceChildren()
    this.#marker.setAttribute('aria-label', text)
    if (this.#tellTimer !== undefined) clearTimeout(this.#tellTimer)
    this.#tellTimer = undefined

    const tagName = 'convey-kinetic-text'
    const isRegistered = typeof customElements !== 'undefined' && customElements.get(tagName) !== undefined
    const el: HTMLElement = isRegistered ? document.createElement(tagName) : document.createElement('span')
    if (!isRegistered) {
      el.textContent = text
      this.#marker.appendChild(el)
      return
    }

    el.setAttribute('text', text)
    el.setAttribute('burst-meaning', 'confirm')
    this.#marker.appendChild(el)

    const due = !this.#told && this.#registry.operationCount(this.#key()) === 0 && ConveyMotionPolicy.current !== 'rest'
    if (!due) return
    this.#tellTimer = setTimeout(() => {
      this.#told = true
      ;(el as unknown as { triggerBurst?: () => void }).triggerBurst?.()
    }, TELL_DELAY_MS)
  }
}

const TELL_DELAY_MS = 400

if (typeof customElements !== 'undefined' && !customElements.get('convey-act-text')) {
  customElements.define('convey-act-text', ConveyActTextElement)
}
