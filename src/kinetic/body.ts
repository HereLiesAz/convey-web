import { ConveyElementBase } from '../base.js'
import { classify as classifyVerb, toConveyLife } from './verb.js'
import type { ConveyVerbClass } from './verb.js'
import { classify as classifyNoun } from './noun.js'
import type { ConveyNounAnimacy, ConveyNounCountability } from './noun.js'
import { loadConveyLexicons } from './lexicons.js'
import { lexiconsLoaded, subscribeLexicons } from './lexicon-state.js'
import { motionRested, watchMotion } from './motion.js'
import { tokenize } from './text.js'
import { upgradeProperty } from './kinetic-text.js'
import { ConveyLife, applyConveyLife, type ConveyLifeProfile } from '../life.js'
import { ConveyScrollParallaxController, type ConveyParallaxDirection } from '../scroll-parallax.js'
import { ConveyType, fontVariationSettings } from '../tokens/type.js'
import { ConveyColorVar } from '../tokens/color.js'
import { ConveyGrammar } from '../grammar.js'
import { toCss } from '../tokens/motion.js'

/**
 * Body-level prose with verb-and-noun-aware weight and motion -- `ConveyDesign`'s sibling for
 * paragraphs and block quotes. The web port of convey's `ConveyBody`/`ConveyBodyClassifier`.
 *
 * This component is a reference-binding profile, not part of the Conveyance model: the clauses
 * `body.premise`, `body.classification`, `body.emotive-motion`, `body.fluid-weight`,
 * `body.scroll-entrance` and `body.limits` in `docs/SPEC-CLAUSES.md` (`HereLiesAz/Conveyance`)
 * restore the earlier "Part XII, The Body Block" (commit 27339e6) under stable ids.
 * `docs/CONVEYANCE-FRAMEWORK.md` at HEAD does not describe it.
 *
 * **Structure is preserved.** Each line renders as a real `<p>` (paragraph) or `<blockquote>`
 * (quote) holding ordinary words separated by ordinary spaces, so the text wraps, selects, is
 * found by find-in-page and reads as prose to assistive technology. Content comes from the
 * `lines` property or, when that is unset, from the element's own light-DOM `<p>`/
 * `<blockquote>` children (which are also what shows with no script).
 *
 * **One classification, two outputs.** [ConveyBodyClassifier] runs the same verb/noun
 * classification built for kinetic typography (`classifyVerb`/`classifyNoun`) once per word, on
 * the word without its punctuation. That single result drives an idle motion (via the
 * `toConveyLife` mapping `<convey-kinetic-sentence>` uses) and a font weight. Motion is per
 * word, not per letter, so words keep their shaping and their wrapping.
 *
 * **Motion is offered, not forced.** `motion="off"` stills every word and entrance; so does
 * `ConveyMotionPolicy` at `rest` (which `prefers-reduced-motion` sets). The weights stay, since
 * they are type, not movement. Lines enter as they come into view: scroll-linked when the
 * component is its own scroll container (give `<convey-body>` a CSS height smaller than its
 * text), a one-shot entrance as each line scrolls into the page otherwise. Role sets the
 * direction: `paragraph` horizontal, `quote` vertical. Resizing does not replay a line that
 * has already entered; a resize that makes the block start or stop scrolling changes which
 * kind of entrance it uses, for the lines that have not entered yet.
 *
 * **Data.** The component loads the lexicons itself on connect (`load="connect"`, the
 * default), when it first scrolls into view (`load="visible"`), or not at all (`load="manual"`,
 * for pages that load them elsewhere). Until the data lands the words render plain; they
 * re-render by themselves when it does. A failed load leaves the text as it was, fires
 * `convey-lexicon-error`, and `retry()` tries again. `data-lexicon` on the element reads
 * `idle | loading | ready | failed`.
 */
export type ConveyBodyRole = 'paragraph' | 'quote'

const ROLE_DIRECTION: Record<ConveyBodyRole, ConveyParallaxDirection> = {
  paragraph: 'horizontal',
  quote: 'vertical',
}

export interface ConveyBodyLine {
  text: string
  role?: ConveyBodyRole
}

export interface ConveyBodyWordClassification {
  word: string
  idle: ConveyLifeProfile
  weight: number
}

const HEAVY_VERB_CLASSES = new Set<ConveyVerbClass>([
  'Competition', 'MannerAgent', 'Contact', 'Punctual', 'Body', 'SubtleBody', 'Motion',
])
const LIGHT_VERB_CLASSES = new Set<ConveyVerbClass>([
  'Cognition', 'Perception', 'Possession', 'Stative', 'PurePath', 'Scalar',
])

/**
 * The one classification pass and the pure weight-delta math it spends. The weight-delta
 * buckets match `convey`'s own `ConveyBodyClassifier.kt`; the lexicon calls are async to load
 * on this platform and synchronous once loaded.
 */
export const ConveyBodyClassifier = {
  BASE_WEIGHT: 400,

  /**
   * Heavy: classes describing forceful, physical, or competitive action. Light: classes
   * describing mental/perceptual states or possession with no physical force behind it.
   * Everything else stays at `BASE_WEIGHT` -- a deliberate, documented judgment call in three
   * buckets rather than 22 individually tuned deltas, in the same spirit as
   * `ConveyDesignSolver.inkScore`'s own ratio-tool framing.
   */
  verbWeightDelta(verbClass: ConveyVerbClass): number {
    if (HEAVY_VERB_CLASSES.has(verbClass)) return 150
    if (LIGHT_VERB_CLASSES.has(verbClass)) return -100
    return 0
  },

  /** An animate noun reads slightly heavier than an inanimate one; a mass noun slightly lighter than a count noun. Additive, so both can apply. */
  nounWeightDelta(animacy: ConveyNounAnimacy, countability: ConveyNounCountability): number {
    let delta = 0
    if (animacy === 'Animate') delta += 50
    if (countability === 'Mass') delta += -50
    return delta
  },

  /**
   * Classifies one word against `context` (its whole containing line). Surrounding
   * punctuation is ignored for the lookup, so "ran." classifies as "ran". A word that
   * resolves as a verb drives both outputs from its `ConveyVerbClass`; failing that, a word
   * that resolves as a noun drives weight alone (nouns carry no motion mapping); anything
   * neither lexicon can place renders still, at `BASE_WEIGHT`.
   */
  classifyWord(word: string, context: string): ConveyBodyWordClassification {
    const verbClass = classifyVerb(word, context)
    if (verbClass !== 'Unclassified') {
      return { word, idle: toConveyLife(verbClass), weight: ConveyBodyClassifier.BASE_WEIGHT + ConveyBodyClassifier.verbWeightDelta(verbClass) }
    }

    const nounProps = classifyNoun(word, context)
    if (nounProps) {
      return {
        word,
        idle: ConveyLife.None,
        weight: ConveyBodyClassifier.BASE_WEIGHT + ConveyBodyClassifier.nounWeightDelta(nounProps.animacy, nounProps.countability),
      }
    }

    return { word, idle: ConveyLife.None, weight: ConveyBodyClassifier.BASE_WEIGHT }
  },
}

type LexiconState = 'idle' | 'loading' | 'ready' | 'failed'

export class ConveyBodyElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['motion', 'load']
  }

  #shadow: ShadowRoot
  #viewport: HTMLElement
  #column: HTMLElement
  #lines: ConveyBodyLine[] | undefined
  #color: string = ConveyColorVar.OnSurface
  #baseSizeSp = 16
  #parallaxDistancePx = 48
  #entranceZoneFraction = 0.5
  #rows: Array<{ element: HTMLElement; role: ConveyBodyRole }> = []
  #lifeHandles: Array<{ stop(): void }> = []
  #parallax: ConveyScrollParallaxController | undefined
  #unregisterFns: Array<() => void> = []
  #entranceObserver: IntersectionObserver | undefined
  #entranceAnimations: Animation[] = []
  /** Rows that have made their entrance; no later entrance, of either kind, plays them again. */
  #entered = new WeakSet<HTMLElement>()
  #resizeObserver: ResizeObserver | undefined
  #lightObserver: MutationObserver | undefined
  #loadObserver: IntersectionObserver | undefined
  #unsubscribeLexicons: (() => void) | undefined
  #unwatchMotion: (() => void) | undefined
  #lexicon: LexiconState = 'idle'

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        .viewport { height: 100%; overflow-y: auto; }
        /* A held line sits offset by its entrance transform; clipping it would keep it out of the
           viewport observer's sight for good, so a block that does not scroll never clips. */
        .viewport[data-entrance="flow"] { overflow-y: visible; overflow-x: clip; }
        .column { display: flex; flex-direction: column; gap: 12px; }
        .row { margin: 0; }
        blockquote.row { padding-inline-start: 12px; border-inline-start: 2px solid currentColor; }
        .w { display: inline-block; }
      </style>
      <div class="viewport" part="viewport">
        <div class="column" part="column"></div>
      </div>
    `
    this.#viewport = this.#shadow.querySelector('.viewport')!
    this.#column = this.#shadow.querySelector('.column')!
  }

  connectedCallback(): void {
    for (const name of ['lines', 'color', 'baseSizeSp', 'parallaxDistancePx']) upgradeProperty(this, name)
    this.#unsubscribeLexicons = subscribeLexicons(() => {
      if (lexiconsLoaded()) this.#setLexicon('ready')
      this.#render()
    })
    this.#unwatchMotion = watchMotion(() => this.#render())
    this.#lightObserver = new MutationObserver(() => {
      if (this.#lines === undefined) this.#render()
    })
    this.#lightObserver.observe(this, { childList: true, characterData: true, subtree: true })
    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => this.#onResize())
      this.#resizeObserver.observe(this.#viewport)
      this.#resizeObserver.observe(this.#column)
    }
    if (lexiconsLoaded()) this.#lexicon = 'ready'
    this.#render()
    this.#startLoading()
  }

  disconnectedCallback(): void {
    this.#teardownEntrance()
    this.#stopLife()
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = undefined
    this.#lightObserver?.disconnect()
    this.#lightObserver = undefined
    this.#loadObserver?.disconnect()
    this.#loadObserver = undefined
    this.#unsubscribeLexicons?.()
    this.#unsubscribeLexicons = undefined
    this.#unwatchMotion?.()
    this.#unwatchMotion = undefined
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'motion') this.#render()
    else this.#startLoading()
  }

  get lines(): ConveyBodyLine[] {
    return this.#lines ?? this.#readLightDom()
  }
  set lines(value: ConveyBodyLine[]) {
    this.#lines = value
    if (this.isConnected) this.#render()
  }

  get color(): string {
    return this.#color
  }
  set color(value: string) {
    this.#color = value
    if (this.isConnected) this.#render()
  }

  get baseSizeSp(): number {
    return this.#baseSizeSp
  }
  set baseSizeSp(value: number) {
    this.#baseSizeSp = value
    if (this.isConnected) this.#render()
  }

  get parallaxDistancePx(): number {
    return this.#parallaxDistancePx
  }
  set parallaxDistancePx(value: number) {
    this.#parallaxDistancePx = value
    if (this.isConnected) this.#render()
  }

  /** Loads the lexicons again after a failure (a no-op while loading or once loaded). */
  retry(): Promise<void> {
    return this.#load()
  }

  #setLexicon(state: LexiconState): void {
    this.#lexicon = state
    this.dataset['lexicon'] = state
  }

  #startLoading(): void {
    this.#loadObserver?.disconnect()
    this.#loadObserver = undefined
    if (lexiconsLoaded()) {
      this.#setLexicon('ready')
      return
    }
    const mode = this.getAttribute('load') ?? 'connect'
    if (mode === 'manual') {
      this.#setLexicon('idle')
    } else if (mode === 'visible' && typeof IntersectionObserver !== 'undefined') {
      this.#setLexicon('idle')
      this.#loadObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          this.#loadObserver?.disconnect()
          this.#loadObserver = undefined
          void this.#load()
        }
      })
      this.#loadObserver.observe(this)
    } else {
      void this.#load()
    }
  }

  #load(): Promise<void> {
    if (this.#lexicon === 'loading' || lexiconsLoaded()) return Promise.resolve()
    this.#setLexicon('loading')
    return loadConveyLexicons().then(
      () => this.#setLexicon('ready'),
      (error: unknown) => {
        this.#setLexicon('failed')
        this.dispatchEvent(new CustomEvent('convey-lexicon-error', { detail: { error } }))
      },
    )
  }

  #readLightDom(): ConveyBodyLine[] {
    const lines: ConveyBodyLine[] = []
    for (const node of Array.from(this.childNodes)) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (text.length === 0) continue
      const role: ConveyBodyRole = node instanceof Element && node.tagName === 'BLOCKQUOTE' ? 'quote' : 'paragraph'
      lines.push({ text, role })
    }
    return lines
  }

  #stopLife(): void {
    for (const handle of this.#lifeHandles) handle.stop()
    this.#lifeHandles = []
  }

  #render(): void {
    this.#teardownEntrance()
    this.#stopLife()
    this.#column.replaceChildren()
    this.#rows = []
    const rested = motionRested(this)
    const classified = lexiconsLoaded()

    this.#column.style.color = this.#color
    this.#column.style.fontSize = `${this.#baseSizeSp}px`
    this.#column.style.fontFamily = `'${ConveyType.FontFamily}'`

    for (const line of this.lines) {
      const role: ConveyBodyRole = line.role ?? 'paragraph'
      const row = document.createElement(role === 'quote' ? 'blockquote' : 'p')
      row.className = 'row'
      row.setAttribute('part', role)

      const tokens = tokenize(line.text)
      tokens.forEach((token, i) => {
        let classification: ConveyBodyWordClassification = { word: token.text, idle: ConveyLife.None, weight: ConveyBodyClassifier.BASE_WEIGHT }
        if (classified && token.lookup !== '') {
          try {
            classification = ConveyBodyClassifier.classifyWord(token.text, line.text)
          } catch {
            // Data replaced or torn down mid-render: keep the plain word.
          }
        }
        const word = document.createElement('span')
        word.className = 'w'
        word.textContent = token.text
        word.style.setProperty('font-variation-settings', fontVariationSettings({ Weight: classification.weight }))
        row.appendChild(word)
        if (i < tokens.length - 1) row.appendChild(document.createTextNode(' '))
        if (!rested) this.#lifeHandles.push(applyConveyLife(word, classification.idle, { phaseOffsetMs: i * 70 }))
      })

      this.#column.appendChild(row)
      this.#rows.push({ element: row, role })
    }

    this.#syncEntrance()
  }

  /**
   * A resize changes the entrance only when it changes whether the viewport scrolls. Otherwise a
   * scroll-linked entrance re-measures and a flow entrance is left alone: tearing it down and
   * rebuilding it would hide and replay lines the reader has already seen. When it does switch,
   * rows that already entered (`#entered`) are left out of the new entrance.
   */
  #onResize(): void {
    if (this.#rows.length === 0 || motionRested(this)) return
    const mode = this.#viewport.scrollHeight > this.#viewport.clientHeight + 1 ? 'scroll' : 'flow'
    if (mode !== this.#viewport.dataset.entrance) {
      this.#syncEntrance()
      return
    }
    this.#parallax?.recompute()
  }

  #teardownEntrance(): void {
    // A scroll-linked entrance has shown every row whose top has come above the viewport's
    // bottom edge; those count as entered, so switching to a flow entrance does not replay them.
    if (this.#parallax !== undefined) {
      const bottom = this.#viewport.getBoundingClientRect().bottom
      for (const { element } of this.#rows) {
        if (element.getBoundingClientRect().top < bottom) this.#entered.add(element)
      }
    }
    for (const unregister of this.#unregisterFns) unregister()
    this.#unregisterFns = []
    this.#parallax?.destroy()
    this.#parallax = undefined
    this.#entranceObserver?.disconnect()
    this.#entranceObserver = undefined
    for (const anim of this.#entranceAnimations) anim.cancel()
    this.#entranceAnimations = []
    for (const { element } of this.#rows) {
      element.style.opacity = ''
      element.style.transform = ''
    }
  }

  /**
   * Chooses the entrance for the current geometry: scroll-linked when the viewport really
   * scrolls, a one-shot per-line entrance when the text sits in the page's flow (a
   * scroll-linked entrance with nothing to scroll would leave the lower lines faded for good).
   */
  #syncEntrance(): void {
    this.#teardownEntrance()
    if (this.#rows.length === 0 || motionRested(this)) return
    const scrollable = this.#viewport.scrollHeight > this.#viewport.clientHeight + 1
    this.#viewport.dataset.entrance = scrollable ? 'scroll' : 'flow'
    if (scrollable) {
      this.#parallax = new ConveyScrollParallaxController(this.#viewport, this.#entranceZoneFraction)
      for (const { element, role } of this.#rows) {
        if (this.#entered.has(element)) continue
        this.#unregisterFns.push(
          this.#parallax.register({ element, direction: ROLE_DIRECTION[role], distancePx: this.#parallaxDistancePx }),
        )
      }
      this.#parallax.recompute()
      return
    }
    if (typeof IntersectionObserver === 'undefined' || typeof this.#rows[0]!.element.animate !== 'function') return

    const { durationMs, easing } = toCss(ConveyGrammar.Default.get('reveal'))
    const byElement = new Map<Element, Animation>()
    const waiting = this.#rows.filter(({ element }) => !this.#entered.has(element))
    if (waiting.length === 0) return
    for (const { element, role } of waiting) {
      const from = role === 'quote' ? `translateY(${this.#parallaxDistancePx}px)` : `translateX(${this.#parallaxDistancePx}px)`
      const anim = element.animate(
        [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }],
        { duration: durationMs, easing, fill: 'backwards' },
      )
      anim.pause()
      anim.addEventListener('finish', () => anim.cancel())
      byElement.set(element, anim)
      this.#entranceAnimations.push(anim)
    }
    this.#entranceObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        byElement.get(entry.target)?.play()
        this.#entered.add(entry.target as HTMLElement)
        this.#entranceObserver?.unobserve(entry.target)
      }
    }, { threshold: 0.15 })
    for (const { element } of waiting) this.#entranceObserver.observe(element)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-body')) {
  customElements.define('convey-body', ConveyBodyElement)
}
