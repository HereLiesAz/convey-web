import { ConveyElementBase } from './base.js'
import { grammarOf } from './context.js'
import { ConveyGrammar } from './grammar.js'
import { upgradeProperty } from './upgrade.js'
import { animateChange, toCss } from './tokens/motion.js'
import { parseShape, type ConveyShapeToken } from './tokens/shape.js'

export interface ConveyStateTarget {
  readonly shape?: ConveyShapeToken | string
  readonly color?: string
  readonly contentColor?: string
  readonly width?: string
  readonly height?: string
}

/**
 * A single element that is multiple things over time: the web port of convey's `ConveyStateHost`
 * (`foundation/ConveyStateHost.kt`), the central primitive of Resourceful Minimalism: "One
 * element should transition through multiple states rather than using three separate components."
 *
 * It is not a content swap. It is one persistent element that BECOMES different things: the
 * shape, size, colour and content change together, all on the grammar's `morph` meaning, so the
 * eye follows one object through its journey. The canonical example is a submit button that
 * compresses and fills while it works (`<convey-yield>`, not a spinner) and then becomes its own
 * check mark.
 *
 * ```html
 * <convey-state-host id="submit" state="idle" tabindex="0" role="button">
 *   <span data-state="idle">Submit</span>
 *   <span data-state="loading">Submitting</span>
 *   <span data-state="done">&#10003;</span>
 * </convey-state-host>
 * <script>
 *   submit.targets = {
 *     idle:    { shape: 'large', color: '#d0bcff', width: '160px', height: '52px' },
 *     loading: { shape: 'circle', width: '52px', height: '52px' },
 *     done:    { shape: 'circle', color: '#6fcf97', width: '52px', height: '52px' },
 *   }
 *   submit.state = 'loading'
 * </script>
 * ```
 *
 * `state` is any word the page declares (not only the nine; the host is generic, as convey's is
 * over its own enum). Children with `data-state="a b"` are shown only while `state` is one of
 * those words (the others get `hidden`); children with no `data-state` always show.
 *
 * `targets` (a JS property, or a JSON attribute) maps each state word to what the host morphs to:
 *
 * - `shape`: a `ConveyShapeToken` or text `parseShape` reads (`large`, `circle`, `cut-small`...),
 *   else a CSS `border-radius`.
 * - `color` / `contentColor`: any CSS colour; the content colour absent keeps the colour the
 *   surroundings gave it (as convey's `hostContentColor` keeps `LocalContentColor`), instead of
 *   repainting content the host merely wraps.
 * - `width` / `height`: any CSS length; absent means wrap content. A move between wrap content and
 *   a fixed size starts from, or lands on, the size the content really had.
 *
 * Each change animates from where the element is drawn right now (an interrupted morph retargets
 * instead of jumping), on `morph`, behind `ConveyMotionPolicy`: under `prefers-reduced-motion`
 * every change lands at once. Inside the host, `part="content"` is the content box. A
 * `convey-state-morph` event fires after each change (`detail: { state, previous }`).
 *
 * Semantics: the host carries none of its own; give it the `role` and `tabindex` your control
 * needs, as above, and put the words in the content so each state is read as what it says.
 */
export class ConveyStateHostElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['state', 'targets']
  }

  #targets: Readonly<Record<string, ConveyStateTarget>> | undefined
  #previous: string | undefined
  #slot: HTMLSlotElement

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; overflow: hidden; }
        .content { display: contents; }
        /* The hidden attribute must win over the content's own display (important: the inner tree wins). */
        ::slotted([hidden]) { display: none !important; }
      </style>
      <span class="content" part="content"><slot></slot></span>
    `
    this.#slot = shadow.querySelector('slot')!
    this.#slot.addEventListener('slotchange', () => this.#showContent())
  }

  connectedCallback(): void {
    upgradeProperty(this, 'targets')
    upgradeProperty(this, 'state')
    this.#previous = this.state
    this.#showContent()
    this.#apply(false)
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'targets') this.#targets = undefined
    this.#morph()
  }

  /** The current state word (the `state` attribute; `''` when absent). */
  get state(): string {
    return this.getAttribute('state') ?? ''
  }

  set state(value: string) {
    this.setAttribute('state', value)
  }

  /** What each state word morphs to: the property if set, else the `targets` attribute (JSON). */
  get targets(): Readonly<Record<string, ConveyStateTarget>> {
    if (this.#targets) return this.#targets
    const raw = this.getAttribute('targets')
    if (raw !== null) {
      try {
        const parsed: unknown = JSON.parse(raw)
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          return parsed as Record<string, ConveyStateTarget>
        }
      } catch {
        // Not JSON: no targets.
      }
    }
    return {}
  }

  set targets(value: Readonly<Record<string, ConveyStateTarget>> | undefined) {
    this.#targets = value
    if (this.isConnected) this.#morph()
  }

  #timing(): { duration: number; easing: string } {
    const grammar = grammarOf(this)
    const spec = grammar.has('morph') ? grammar.get('morph') : ConveyGrammar.Default.get('morph')
    const { durationMs, easing } = toCss(spec)
    return { duration: durationMs, easing }
  }

  /** Shows the children that belong to the current state and hides the rest. */
  #showContent(): void {
    const state = this.state
    for (const child of this.children) {
      const states = child.getAttribute('data-state')
      if (states === null) continue
      child.toggleAttribute('hidden', !states.split(/\s+/).includes(state))
    }
  }

  #morph(): void {
    const previous = this.#previous
    this.#previous = this.state
    this.#apply(true)
    if (previous !== this.state) {
      this.dispatchEvent(new CustomEvent('convey-state-morph', { detail: { state: this.state, previous }, bubbles: true, composed: true }))
    }
  }

  /** Writes the current state's look, animating from where the element is drawn now. */
  #apply(animate: boolean): void {
    const target = this.targets[this.state] ?? {}
    animateChange(
      this,
      ['background-color', 'color', 'border-radius', 'clip-path', 'width', 'height'],
      () => {
        this.#showContent()
        const shape = typeof target.shape === 'string' ? (parseShape(target.shape) ?? { name: target.shape, borderRadius: target.shape }) : target.shape
        this.style.borderRadius = shape?.borderRadius ?? ''
        this.style.clipPath = shape?.clipPath ?? ''
        this.style.backgroundColor = target.color ?? ''
        this.style.color = target.contentColor ?? ''
        this.style.width = target.width ?? ''
        this.style.height = target.height ?? ''
      },
      { ...this.#timing(), animate },
    )
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-state-host')) {
  customElements.define('convey-state-host', ConveyStateHostElement)
}
