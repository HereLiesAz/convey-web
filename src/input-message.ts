import { ConveyElementBase } from './base.js'
import { grammarOf } from './context.js'
import { ConveyGrammar } from './grammar.js'
import { animateChange, toCss } from './tokens/motion.js'
import { ConveyColorVar } from './tokens/color.js'

/**
 * The line of words an input element says in place: the web port of convey's `ConveyInputMessage`
 * (the helper the field, slider and choice share). It unfolds under the element when `text`
 * arrives (the grammar's `reveal`) and folds away when `text` goes; it replaces the red helper
 * text that appears from nowhere.
 *
 * ```html
 * <convey-input-message text="Needs an @."></convey-input-message>
 * ```
 *
 * Attributes: `text` (absent or blank: folded away) and `color` (any CSS colour; default the
 * palette's `onSurfaceVariant`). It reads 14px/20px bold with 4px/8px start and top padding, as
 * convey's does.
 *
 * Semantics: the line is a polite live region, so the words are announced without moving focus.
 * While folding away the old words are `aria-hidden` and not read out. Under reduced motion it
 * appears and disappears without moving, but the words are the same.
 */
export class ConveyInputMessageElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['text', 'color']
  }

  #box: HTMLElement
  #line: HTMLElement
  #retained: string | null = null
  #token = 0

  constructor() {
    super()
    const shadow = this.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .box { height: 0; opacity: 0; overflow: hidden; }
        .line {
          padding-inline-start: 4px; padding-top: 8px;
          font-size: 14px; line-height: 20px; font-weight: 700;
          color: var(--convey-input-message-color, ${ConveyColorVar.OnSurfaceVariant});
        }
      </style>
      <div class="box" part="box"><div class="line" part="line" role="status" aria-live="polite" aria-atomic="true" aria-hidden="true"></div></div>
    `
    this.#box = shadow.querySelector('.box')!
    this.#line = shadow.querySelector('.line')!
  }

  connectedCallback(): void {
    this.#applyColor()
    this.#render(false)
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'color') this.#applyColor()
    else this.#render(true)
  }

  /** The words shown now (the `text` attribute when it is not blank), or null while folded. */
  get text(): string | null {
    const raw = this.getAttribute('text')
    return raw !== null && raw.trim() !== '' ? raw : null
  }

  set text(value: string | null) {
    if (value === null) this.removeAttribute('text')
    else this.setAttribute('text', value)
  }

  #applyColor(): void {
    const color = this.getAttribute('color')
    if (color) this.style.setProperty('--convey-input-message-color', color)
    else this.style.removeProperty('--convey-input-message-color')
  }

  #timing(): { duration: number; easing: string } {
    const grammar = grammarOf(this)
    const spec = grammar.has('reveal') ? grammar.get('reveal') : ConveyGrammar.Default.get('reveal')
    const { durationMs, easing } = toCss(spec)
    return { duration: durationMs, easing }
  }

  #render(animate: boolean): void {
    const mine = ++this.#token
    const text = this.text
    if (text !== null) {
      this.#retained = text
      this.#line.textContent = text
      this.#line.removeAttribute('aria-hidden')
      animateChange(
        this.#box,
        ['height', 'opacity'],
        () => {
          this.#box.style.height = 'auto'
          this.#box.style.opacity = '1'
        },
        { ...this.#timing(), animate },
      )
      return
    }
    if (this.#retained === null) return
    // Fold away: the old words stay drawn while they fold but must not be read out.
    this.#line.setAttribute('aria-hidden', 'true')
    const anim = animateChange(
      this.#box,
      ['height', 'opacity'],
      () => {
        this.#box.style.height = '0px'
        this.#box.style.opacity = '0'
      },
      { ...this.#timing(), animate },
    )
    const done = (): void => {
      if (mine !== this.#token) return
      this.#retained = null
      this.#line.textContent = ''
    }
    if (anim) void anim.finished.then(done, () => undefined)
    else done()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-input-message')) {
  customElements.define('convey-input-message', ConveyInputMessageElement)
}
