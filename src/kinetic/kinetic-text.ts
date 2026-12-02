import { ConveyElementBase } from '../base.js'
import { applyConveyLife, triggerConveyLifeBurst, ConveyLife, type ConveyLifeProfile } from '../life.js'
import { ConveyGrammar } from '../grammar.js'
import { classify as classifyVerb, toConveyLife } from './verb.js'
import { subscribeLexicons } from './lexicon-state.js'
import { motionRested, watchMotion } from './motion.js'
import { glyphUnits, tokenize } from './text.js'

/** Re-assigns an instance property that was set before the element upgraded, so it reaches the class accessor instead of shadowing it. */
export function upgradeProperty(el: HTMLElement, name: string): void {
  if (Object.prototype.hasOwnProperty.call(el, name)) {
    const value = (el as unknown as Record<string, unknown>)[name]
    delete (el as unknown as Record<string, unknown>)[name]
    ;(el as unknown as Record<string, unknown>)[name] = value
  }
}

const SR_ONLY = `
  position: absolute; width: 1px; height: 1px; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap;
`

/**
 * Per-glyph kinetic text -- the web port of convey's `ConveyKineticText`. Every other element
 * in this library carries the grammar; type is the one exception most UI treats as inert
 * content. This closes that gap: each character gets its own continuous idle motion
 * (`ConveyLife`), phase-offset by its index so a word's letters move as a colony, not one
 * puppet -- the same "animate the parts, not the container" argument the rest of this
 * library makes structurally.
 *
 * The text is the element's `text` attribute, or its own light-DOM text when there is none
 * (so the words are in the document with no script, to find-in-page, and to crawlers). The
 * shadow tree holds the text once as plain, visually hidden text -- what assistive technology
 * reads, in one piece -- and paints the animated glyph spans `aria-hidden` beside it.
 * Glyphs are grapheme clusters (an emoji or a letter with its accents never splits); a word in
 * a joining script such as Arabic animates whole, because separate letter elements cannot join.
 *
 * ```html
 * <convey-kinetic-text text="KINETIC" stagger-ms="90"></convey-kinetic-text>
 * <convey-kinetic-text>Words in the light DOM work too</convey-kinetic-text>
 * <script>
 *   const el = document.querySelector('convey-kinetic-text')
 *   el.idle = ConveyLife.Wobble({ period: 4500 })
 *   el.addEventListener('click', () => el.triggerBurst())
 * </script>
 * ```
 *
 * `idle` (a `ConveyLifeProfile`) and `grammar` are JS properties, not attributes -- neither
 * can be expressed as an attribute string. `triggerBurst()` plays `burst-meaning` across all
 * glyphs, staggered by `stagger-ms` (a wave passing left to right) -- the imperative
 * equivalent of the Kotlin original's `triggerKey`-change detection, since there's no
 * composition lifecycle here to hook a key comparison into.
 *
 * Motion is opt-out and policy-aware: `motion="off"` holds the element still, and so does
 * `ConveyMotionPolicy` at `rest` (which `prefers-reduced-motion` sets). A `clickable` element
 * is a button for the keyboard and assistive technology too.
 */
export class ConveyKineticTextElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['text', 'stagger-ms', 'burst-meaning', 'peak-burst-scale', 'clickable', 'motion']
  }

  #shadow: ShadowRoot
  #row: HTMLElement
  #sr: HTMLElement
  #idle: ConveyLifeProfile = ConveyLife.None
  #grammar: ConveyGrammar = ConveyGrammar.Default
  #lifeHandles: { stop(): void }[] = []
  #burstTimers: ReturnType<typeof setTimeout>[] = []
  #stopWatching: (() => void) | undefined
  #lightObserver: MutationObserver | undefined
  #addedRole = false
  #addedTabindex = false

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: inline-block; position: relative; }
        .row { display: inline-flex; }
        .row[data-clickable="true"] { cursor: pointer; }
        .glyph { display: inline-block; white-space: pre; }
        .sr { ${SR_ONLY} }
      </style>
      <span class="sr" part="text"></span>
      <div class="row" part="row" aria-hidden="true"></div>
    `
    this.#row = this.#shadow.querySelector('.row')!
    this.#sr = this.#shadow.querySelector('.sr')!
    this.#row.addEventListener('click', () => {
      if (this.hasAttribute('clickable')) this.dispatchEvent(new CustomEvent('convey-click'))
    })
    this.addEventListener('keydown', (event) => {
      if (!this.hasAttribute('clickable') || (event.key !== 'Enter' && event.key !== ' ')) return
      event.preventDefault()
      this.dispatchEvent(new CustomEvent('convey-click'))
    })
  }

  connectedCallback(): void {
    upgradeProperty(this, 'idle')
    upgradeProperty(this, 'grammar')
    this.#applyClickable()
    this.#render()
    this.#stopWatching = watchMotion(() => this.#render())
    this.#lightObserver = new MutationObserver(() => {
      if (!this.hasAttribute('text')) this.#render()
    })
    this.#lightObserver.observe(this, { childList: true, characterData: true, subtree: true })
  }

  disconnectedCallback(): void {
    this.#stopLife()
    this.#clearBurst()
    this.#stopWatching?.()
    this.#stopWatching = undefined
    this.#lightObserver?.disconnect()
    this.#lightObserver = undefined
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'clickable') {
      this.#applyClickable()
      return
    }
    this.#render()
  }

  get idle(): ConveyLifeProfile {
    return this.#idle
  }

  set idle(value: ConveyLifeProfile) {
    this.#idle = value
    if (this.isConnected) this.#render()
  }

  get grammar(): ConveyGrammar {
    return this.#grammar
  }

  set grammar(value: ConveyGrammar) {
    this.#grammar = value
  }

  #applyClickable(): void {
    const clickable = this.hasAttribute('clickable')
    this.#row.dataset.clickable = String(clickable)
    if (clickable) {
      if (!this.hasAttribute('role')) {
        this.setAttribute('role', 'button')
        this.#addedRole = true
      }
      if (!this.hasAttribute('tabindex')) {
        this.setAttribute('tabindex', '0')
        this.#addedTabindex = true
      }
    } else {
      if (this.#addedRole) this.removeAttribute('role')
      if (this.#addedTabindex) this.removeAttribute('tabindex')
      this.#addedRole = false
      this.#addedTabindex = false
    }
  }

  #staggerMs(): number {
    const raw = this.getAttribute('stagger-ms')
    const n = raw === null ? NaN : Number.parseInt(raw, 10)
    return Number.isFinite(n) && n >= 0 ? n : 90
  }

  #text(): string {
    if (this.hasAttribute('text')) return this.getAttribute('text') ?? ''
    return (this.textContent ?? '').replace(/\s+/g, ' ').trim()
  }

  #stopLife(): void {
    for (const handle of this.#lifeHandles) handle.stop()
    this.#lifeHandles = []
  }

  #clearBurst(): void {
    for (const timer of this.#burstTimers) clearTimeout(timer)
    this.#burstTimers = []
  }

  #render(): void {
    this.#stopLife()
    this.#clearBurst()
    const text = this.#text()
    this.#sr.textContent = text
    this.#row.replaceChildren()
    const staggerMs = this.#staggerMs()
    const rested = motionRested(this)

    glyphUnits(text).forEach((unit, i) => {
      const span = document.createElement('span')
      span.className = 'glyph'
      span.textContent = unit
      this.#row.appendChild(span)
      if (!rested) this.#lifeHandles.push(applyConveyLife(span, this.#idle, { phaseOffsetMs: i * staggerMs }))
    })
  }

  /** Plays a burst across all glyphs, staggered left-to-right by `stagger-ms`. Does nothing while motion is at rest. */
  triggerBurst(): void {
    if (motionRested(this)) return
    this.#clearBurst()
    const staggerMs = this.#staggerMs()
    const burstMeaning = this.getAttribute('burst-meaning') ?? 'delight'
    const parsed = Number.parseFloat(this.getAttribute('peak-burst-scale') ?? '')
    const peakScale = Number.isFinite(parsed) && parsed > 0 ? parsed : 1.4
    const glyphs = Array.from(this.#row.querySelectorAll<HTMLElement>('.glyph'))
    glyphs.forEach((glyph, i) => {
      this.#burstTimers.push(
        setTimeout(() => {
          triggerConveyLifeBurst(glyph, { meaning: burstMeaning, peakScale, grammar: this.#grammar })
        }, i * staggerMs),
      )
    })
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-kinetic-text')) {
  customElements.define('convey-kinetic-text', ConveyKineticTextElement)
}

/**
 * Per-word motion driven by verb classification -- the web port of convey's
 * `ConveyKineticSentence`. Each word is classified independently via `ConveyVerbLexicon`
 * (the whole sentence is passed as WSD context for every word, and each word is looked up
 * without its surrounding punctuation); its `ConveyVerbClass` maps to a `ConveyLife` idle
 * profile via `toConveyLife()`, and each word renders as its own `<convey-kinetic-text>` (so
 * within-word glyph stagger still applies).
 *
 * Requires `ConveyVerbLexicon`'s data to be loaded (`loadConveyVerbData()`/
 * `ConveyVerbLexicon.loadData()`). Until it is, every word renders as `fallback` (default
 * `ConveyLife.None`); the sentence re-renders by itself once the data arrives. The sentence
 * is the `text` attribute or the element's light-DOM text, and is exposed to assistive
 * technology once, whole, while the animated words are `aria-hidden`.
 *
 * Deliberately does not implement syntactic coercion: every word classifies from its own
 * WordNet/VerbNet senses in isolation via context-word-overlap only -- there is no parser
 * to detect a caused-motion construction overriding a verb's ordinary sense, same
 * limitation as the Kotlin original.
 */
export class ConveyKineticSentenceElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['text', 'stagger-ms', 'word-spacing', 'motion']
  }

  #shadow: ShadowRoot
  #row: HTMLElement
  #sr: HTMLElement
  #grammar: ConveyGrammar = ConveyGrammar.Default
  #fallback: ConveyLifeProfile = ConveyLife.None
  #unsubscribe: (() => void) | undefined
  #lightObserver: MutationObserver | undefined

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        .row { display: flex; flex-wrap: wrap; align-items: baseline; }
        .sr { ${SR_ONLY} }
      </style>
      <span class="sr" part="text"></span>
      <div class="row" part="row" aria-hidden="true"></div>
    `
    this.#row = this.#shadow.querySelector('.row')!
    this.#sr = this.#shadow.querySelector('.sr')!
  }

  connectedCallback(): void {
    upgradeProperty(this, 'grammar')
    upgradeProperty(this, 'fallback')
    this.#render()
    this.#unsubscribe = subscribeLexicons(() => this.#render())
    this.#lightObserver = new MutationObserver(() => {
      if (!this.hasAttribute('text')) this.#render()
    })
    this.#lightObserver.observe(this, { childList: true, characterData: true, subtree: true })
  }

  disconnectedCallback(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#lightObserver?.disconnect()
    this.#lightObserver = undefined
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'text' || name === 'motion' || name === 'stagger-ms') this.#render()
    else this.#applyGeometry()
  }

  get grammar(): ConveyGrammar {
    return this.#grammar
  }

  set grammar(value: ConveyGrammar) {
    this.#grammar = value
  }

  get fallback(): ConveyLifeProfile {
    return this.#fallback
  }

  set fallback(value: ConveyLifeProfile) {
    this.#fallback = value
    if (this.isConnected) this.#render()
  }

  #wordSpacing(): string {
    return this.getAttribute('word-spacing') ?? '6px'
  }

  #staggerMs(): string {
    return this.getAttribute('stagger-ms') ?? '90'
  }

  #applyGeometry(): void {
    this.#row.style.gap = this.#wordSpacing()
  }

  #text(): string {
    if (this.hasAttribute('text')) return this.getAttribute('text') ?? ''
    return (this.textContent ?? '').replace(/\s+/g, ' ').trim()
  }

  #render(): void {
    this.#applyGeometry()
    const text = this.#text()
    this.#sr.textContent = text
    this.#row.replaceChildren()

    for (const token of tokenize(text)) {
      const el = document.createElement('convey-kinetic-text') as ConveyKineticTextElement
      el.setAttribute('text', token.text)
      el.setAttribute('stagger-ms', this.#staggerMs())
      if (this.getAttribute('motion') === 'off') el.setAttribute('motion', 'off')
      el.grammar = this.#grammar
      // classify() throws until the lexicon data has loaded -- show the fallback profile
      // meanwhile; the subscription re-renders with real classifications on arrival.
      try {
        const verbClass = token.lookup === '' ? 'Unclassified' : classifyVerb(token.lookup, text)
        el.idle = verbClass === 'Unclassified' ? this.#fallback : toConveyLife(verbClass)
      } catch {
        el.idle = this.#fallback
      }
      this.#row.appendChild(el)
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-kinetic-sentence')) {
  customElements.define('convey-kinetic-sentence', ConveyKineticSentenceElement)
}
