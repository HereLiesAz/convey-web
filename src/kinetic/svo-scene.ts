import { ConveyElementBase } from '../base.js'
import { ConveyGrammar } from '../grammar.js'
import { classify as classifyVerb, lemmatize as lemmatizeVerb, toConveyLife, toEventTimeline } from './verb.js'
import { classify as classifyNoun } from './noun.js'
import { Vec2, attraction, ConveyRigidBody, ConveySpringMassBody, ConveyGaitOscillator } from './force-dynamics.js'
import { subscribeLexicons } from './lexicon-state.js'
import { motionRested, watchMotion } from './motion.js'
import { tokenize } from './text.js'
import './kinetic-text.js'
import { upgradeProperty, type ConveyKineticTextElement } from './kinetic-text.js'

/** The web port of convey's `ConveySvoParts`. */
export interface ConveySvoParts {
  readonly subject: string
  readonly verb: string
  readonly obj: string
}

/** Stands in for a comma, semicolon or colon so a noun phrase cannot run across it. */
const CLAUSE_BREAK = ','

const DETERMINERS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'its', 'our',
  'their', 'some', 'any', 'no', 'every', 'each', 'another', 'both', 'all',
])
const PREPOSITIONS = new Set([
  'of', 'in', 'on', 'at', 'to', 'for', 'with', 'from', 'by', 'over', 'under', 'into', 'onto',
  'upon', 'about', 'across', 'through', 'along', 'around', 'toward', 'towards', 'between',
  'against', 'behind', 'beside', 'near', 'past', 'beyond', 'within', 'without', 'and', 'or',
  'but', 'while', 'as', CLAUSE_BREAK,
])
const AUXILIARIES = new Set([
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am', 'has', 'have', 'had', 'do', 'does',
  'did', 'will', 'would', 'can', 'could', 'shall', 'should', 'may', 'might', 'must',
])
const NEVER_THE_VERB = new Set([...DETERMINERS, ...PREPOSITIONS, ...AUXILIARIES])

/** Whether `word` is a verb form that is not just a plural/third-person `-s`: "chased", "running", "ran". */
function isStrongInflection(word: string): boolean {
  const lower = word.toLowerCase()
  const lemma = lemmatizeVerb(lower)
  return lemma !== null && lemma !== lower && !lower.endsWith('s')
}

function isWeakInflection(word: string): boolean {
  const lower = word.toLowerCase()
  const lemma = lemmatizeVerb(lower)
  return lemma !== null && lemma !== lower
}

/** The head of the first noun phrase in `words`: the last word before a preposition, skipping an empty phrase. */
function firstPhraseHead(words: readonly string[]): string | undefined {
  let phrase: string[] = []
  for (const word of words) {
    if (PREPOSITIONS.has(word.toLowerCase())) {
      if (phrase.length > 0) break
      continue
    }
    phrase.push(word)
  }
  return phrase.filter((w) => !DETERMINERS.has(w.toLowerCase())).at(-1)
}

/**
 * A heuristic subject/verb/object chunker -- the web port of convey's `parseSvoHeuristic`,
 * explicitly not a real syntactic parser.
 *
 * Verb: scanning from the second word, a word cannot be the verb if it is a determiner,
 * preposition, conjunction or auxiliary, or if it directly follows a determiner (that makes it
 * part of a noun phrase: "The *dog* chased"). Of the words `ConveyVerbLexicon` still classifies
 * as verbs, a form inflected beyond a plural `-s` ("chased", "ran") wins, then a plain `-s`
 * form ("jumps"), then the first. Subject and object are the heads of the first noun phrase
 * before and after the verb (phrases end at a preposition or a comma). A sentence whose nouns look like
 * verbs and whose verb is uninflected ("The big dogs chase cats") can still split wrongly.
 * Requires `ConveyVerbLexicon`'s data to already be loaded.
 */
export function parseSvoHeuristic(sentence: string): ConveySvoParts | null {
  const tokens = tokenize(sentence).filter((t) => t.lookup.length > 0)
  const words: string[] = []
  tokens.forEach((token, i) => {
    words.push(token.lookup)
    if (i < tokens.length - 1 && /[,;:]$/.test(token.text)) words.push(CLAUSE_BREAK)
  })
  if (words.length < 3) return null

  const candidates: number[] = []
  for (let i = 1; i < words.length - 1; i++) {
    const lower = words[i]!.toLowerCase()
    if (NEVER_THE_VERB.has(lower)) continue
    if (DETERMINERS.has(words[i - 1]!.toLowerCase())) continue
    if (classifyVerb(words[i]!, sentence) !== 'Unclassified') candidates.push(i)
  }

  let verbIndex =
    candidates.find((i) => isStrongInflection(words[i]!)) ??
    candidates.find((i) => isWeakInflection(words[i]!)) ??
    candidates[0]
  if (verbIndex === undefined) {
    // Nothing classified: the second word is the most common verb slot.
    verbIndex = words.findIndex((w, i) => i >= 1 && w !== CLAUSE_BREAK)
    if (verbIndex < 0) return null
  }
  if (verbIndex >= words.length - 1) return null

  const before = words.slice(0, verbIndex)
  const firstPrep = before.findIndex((w) => PREPOSITIONS.has(w.toLowerCase()))
  const subjectPhrase = firstPrep > 0 ? before.slice(0, firstPrep) : before
  const subject = firstPhraseHead(subjectPhrase.length > 0 ? subjectPhrase : before) ?? before.at(-1)
  const obj = firstPhraseHead(words.slice(verbIndex + 1))
  if (subject === undefined || obj === undefined) return null

  return { subject, verb: words[verbIndex]!, obj }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

const PAD_PX = 8
const MIN_GAP_PX = 24
const FALLBACK_WIDTH_PX = 320
const SR_ONLY = `
  position: absolute; width: 1px; height: 1px; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap;
`

type Timeline = ReturnType<typeof toEventTimeline>
type NounProps = ReturnType<typeof classifyNoun>

interface Simulation {
  readonly subjectEl: HTMLElement
  readonly objectEl: HTMLElement
  readonly timeline: Timeline
  readonly animate: boolean
  readonly rigid: ConveyRigidBody
  readonly spring: ConveySpringMassBody
  readonly gait: ConveyGaitOscillator
  readonly isSubjectAnimate: boolean
  hasContacted: boolean
  reached: boolean
  done: boolean
  lastTimestamp: number | undefined
}

/**
 * The orchestrating element: splits a sentence into subject/verb/object
 * (`parseSvoHeuristic`), classifies the nouns and verb, and drives the pure-math physics
 * primitives in `force-dynamics.ts` to animate the subject toward the object (translate,
 * collide, squash/stretch, gait bob/tilt for an animate subject) -- the web port of convey's
 * `ConveySvoScene`.
 *
 * The stage is the element's own width (`scene-width` pins it to a pixel width, `scene-height`
 * defaults to 96). The object rests against the stage's far edge, measured from the real box,
 * so the collision always happens on stage; a `ResizeObserver` keeps that true as the box or
 * the fonts change. The simulation starts when the element scrolls into view, pauses while it
 * is off screen or the tab is hidden, and ends once the impact has settled, firing
 * `convey-svo-settled`. `replay()` runs it again.
 *
 * Falls back to `<convey-kinetic-sentence>` when the heuristic can't split the sentence, or
 * when the classified verb has no spatial component (`timeline.approaches === false`) --
 * there is no SVO physics to show, so it renders as ordinary per-word kinetic text instead.
 * With motion at rest (`ConveyMotionPolicy` `rest`, or `motion="off"`) the scene draws its
 * final composition and runs nothing. The whole sentence is the accessible text; the stage is
 * `aria-hidden`.
 *
 * Requires `ConveyVerbLexicon` data to be loaded (`loadConveyVerbData()`); noun data is
 * optional and only refines the animation. The scene renders the sentence plainly until data
 * arrives and builds itself when it does. Word-as-image morphing / real variable-font axis
 * interpolation are out of scope, same as the Kotlin original -- only position/scale/rotation
 * are simulated; subject and object render as plain unmorphed kinetic text.
 */
export class ConveySvoSceneElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['sentence', 'scene-width', 'scene-height', 'motion']
  }

  #shadow: ShadowRoot
  #box: HTMLElement
  #sr: HTMLElement
  #grammar: ConveyGrammar = ConveyGrammar.Default
  #rafHandle: number | undefined
  /** Bumped whenever the running simulation is replaced or stopped; every frame callback checks it. */
  #generation = 0
  #sim: Simulation | undefined
  #visible = false
  #resizeObserver: ResizeObserver | undefined
  #intersectionObserver: IntersectionObserver | undefined
  #unsubscribeLexicons: (() => void) | undefined
  #unwatchMotion: (() => void) | undefined
  #widths = { box: 0, subject: 0, object: 0 }

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; position: relative; }
        .box { position: relative; overflow: hidden; }
        .subject, .object { position: absolute; top: 50%; left: 0; will-change: transform; }
        .verb { position: absolute; left: 50%; bottom: 4px; transform: translateX(-50%); }
        .sr { ${SR_ONLY} }
      </style>
      <span class="sr" part="text"></span>
      <div class="box" part="box" aria-hidden="true"></div>
    `
    this.#box = this.#shadow.querySelector('.box')!
    this.#sr = this.#shadow.querySelector('.sr')!
  }

  connectedCallback(): void {
    upgradeProperty(this, 'grammar')
    this.#applyGeometry()
    this.#observeVisibility()
    this.#unsubscribeLexicons = subscribeLexicons(() => this.#render())
    this.#unwatchMotion = watchMotion(() => this.#render())
    document.addEventListener('visibilitychange', this.#onVisibilityChange)
    this.#render()
  }

  disconnectedCallback(): void {
    this.#stopLoop()
    this.#sim = undefined
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = undefined
    this.#intersectionObserver?.disconnect()
    this.#intersectionObserver = undefined
    this.#unsubscribeLexicons?.()
    this.#unsubscribeLexicons = undefined
    this.#unwatchMotion?.()
    this.#unwatchMotion = undefined
    document.removeEventListener('visibilitychange', this.#onVisibilityChange)
  }

  attributeChangedCallback(name: string): void {
    if (!this.isConnected) return
    if (name === 'sentence' || name === 'motion') this.#render()
    else {
      this.#applyGeometry()
      this.#measure()
      this.#layoutFinal()
    }
  }

  get grammar(): ConveyGrammar {
    return this.#grammar
  }

  set grammar(value: ConveyGrammar) {
    this.#grammar = value
  }

  /** Runs the scene again from the start (it begins immediately if on screen, otherwise when it scrolls into view). */
  replay(): void {
    if (this.isConnected) this.#render()
  }

  #sceneWidthAttr(): number | undefined {
    const raw = this.getAttribute('scene-width')
    const n = raw === null ? NaN : Number.parseFloat(raw)
    return Number.isFinite(n) && n > 0 ? n : undefined
  }

  #sceneHeightPx(): number {
    const raw = this.getAttribute('scene-height')
    const n = raw === null ? NaN : Number.parseFloat(raw)
    return Number.isFinite(n) && n > 0 ? n : 96
  }

  #applyGeometry(): void {
    const width = this.#sceneWidthAttr()
    this.#box.style.width = width === undefined ? '100%' : `${width}px`
    this.#box.style.height = `${this.#sceneHeightPx()}px`
  }

  #observeVisibility(): void {
    if (typeof IntersectionObserver === 'undefined') {
      this.#visible = true
      return
    }
    this.#intersectionObserver = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1]
      if (entry === undefined) return
      this.#visible = entry.isIntersecting
      this.#pumpOrHalt()
    }, { threshold: 0.35 })
    this.#intersectionObserver.observe(this)
  }

  #onVisibilityChange = (): void => {
    this.#pumpOrHalt()
  }

  /** Runs the frame loop only while the scene is on screen, the tab is visible and there is something left to simulate. */
  #pumpOrHalt(): void {
    const sim = this.#sim
    const shouldRun = sim !== undefined && sim.animate && !sim.done && this.#visible && !document.hidden
    if (!shouldRun) {
      this.#cancelFrame()
      return
    }
    if (this.#rafHandle === undefined) {
      sim.lastTimestamp = undefined
      this.#schedule(this.#step)
    }
  }

  #cancelFrame(): void {
    if (this.#rafHandle !== undefined) {
      cancelAnimationFrame(this.#rafHandle)
      this.#rafHandle = undefined
    }
  }

  #stopLoop(): void {
    this.#generation++
    this.#cancelFrame()
  }

  #schedule(callback: (timestampMs: number) => void): void {
    const generation = this.#generation
    this.#rafHandle = requestAnimationFrame((timestampMs) => {
      this.#rafHandle = undefined
      if (generation !== this.#generation) return
      callback(timestampMs)
    })
  }

  #renderFallback(sentence: string): void {
    this.#sim = undefined
    this.#box.replaceChildren()
    const el = document.createElement('convey-kinetic-sentence')
    el.setAttribute('text', sentence)
    if (this.getAttribute('motion') === 'off') el.setAttribute('motion', 'off')
    // Centred in the stage rather than stranded in its top-left corner.
    el.style.cssText = 'position:absolute;inset:0;display:grid;align-content:center;padding:0 16px;box-sizing:border-box'
    this.#box.appendChild(el)
  }

  #render(): void {
    this.#stopLoop()
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = undefined
    const sentence = this.getAttribute('sentence') ?? ''
    this.#sr.textContent = sentence

    // The lexicons throw until their data has loaded; show the sentence plainly meanwhile.
    // subscribeLexicons re-renders when data arrives.
    let parts: ConveySvoParts | null
    try {
      parts = parseSvoHeuristic(sentence)
    } catch {
      this.#renderFallback(sentence)
      return
    }
    if (parts === null) {
      this.#renderFallback(sentence)
      return
    }

    const verbClass = classifyVerb(parts.verb, sentence)
    const timeline = toEventTimeline(verbClass)
    if (!timeline.approaches) {
      // No spatial component to this verb -- nothing for the physics simulation to show.
      this.#renderFallback(sentence)
      return
    }

    let subjectProps: NounProps
    let objectProps: NounProps
    try {
      subjectProps = classifyNoun(parts.subject, sentence)
      objectProps = classifyNoun(parts.obj, sentence)
    } catch {
      subjectProps = null
      objectProps = null
    }

    this.#box.replaceChildren()
    const subjectEl = document.createElement('convey-kinetic-text') as ConveyKineticTextElement
    subjectEl.className = 'subject'
    subjectEl.setAttribute('text', parts.subject)
    subjectEl.grammar = this.#grammar

    const objectEl = document.createElement('convey-kinetic-text') as ConveyKineticTextElement
    objectEl.className = 'object'
    objectEl.setAttribute('text', parts.obj)
    objectEl.grammar = this.#grammar

    const verbEl = document.createElement('convey-kinetic-text') as ConveyKineticTextElement
    verbEl.className = 'verb'
    verbEl.setAttribute('text', parts.verb)
    verbEl.idle = toConveyLife(verbClass)
    verbEl.grammar = this.#grammar
    if (this.getAttribute('motion') === 'off') {
      for (const el of [subjectEl, objectEl, verbEl]) el.setAttribute('motion', 'off')
    }

    this.#box.append(subjectEl, objectEl, verbEl)

    this.#sim = {
      subjectEl,
      objectEl,
      timeline,
      animate: !motionRested(this),
      rigid: new ConveyRigidBody(Vec2.of(PAD_PX, 0), 1, 0.92),
      spring: new ConveySpringMassBody(220, objectProps?.countability === 'Mass' ? 0.12 : 0.9),
      gait: new ConveyGaitOscillator(),
      isSubjectAnimate: subjectProps?.animacy === 'Animate',
      hasContacted: false,
      reached: false,
      done: false,
      lastTimestamp: undefined,
    }

    this.#measure()
    this.#observeSizes([subjectEl, objectEl])
    this.#layoutFinal()
    if (!this.#sim.animate) {
      this.#finish(timeline.contactAtEnd)
      return
    }
    this.#layoutStart()
    this.#pumpOrHalt()
  }

  #observeSizes(elements: HTMLElement[]): void {
    if (typeof ResizeObserver === 'undefined') return
    this.#resizeObserver = new ResizeObserver(() => {
      this.#measure()
      if (this.#sim?.done) this.#layoutFinal()
    })
    this.#resizeObserver.observe(this.#box)
    for (const el of elements) this.#resizeObserver.observe(el)
  }

  /** Reads layout sizes once; `offsetWidth` ignores the transforms the simulation applies. */
  #measure(): void {
    const sim = this.#sim
    if (sim === undefined) return
    const attr = this.#sceneWidthAttr()
    this.#widths = {
      box: this.#box.offsetWidth || attr || FALLBACK_WIDTH_PX,
      subject: sim.subjectEl.offsetWidth,
      object: sim.objectEl.offsetWidth,
    }
  }

  /** Where the object's left edge rests: against the far edge of the stage, never closer than a gap beyond the subject. */
  #objectX(): number {
    const { box, subject, object } = this.#widths
    return Math.max(box - object - PAD_PX, PAD_PX + subject + MIN_GAP_PX)
  }

  #layoutStart(): void {
    const sim = this.#sim
    if (sim === undefined) return
    sim.subjectEl.style.transform = `translate(${PAD_PX}px, -50%)`
    sim.objectEl.style.transform = `translate(${this.#objectX()}px, -50%)`
  }

  /** The composition the scene ends in, also what a reduced-motion visitor sees from the start. */
  #layoutFinal(): void {
    const sim = this.#sim
    if (sim === undefined || (sim.animate && !sim.done)) return
    const objectX = this.#objectX()
    const subjectX = sim.timeline.contactAtEnd
      ? objectX - this.#widths.subject
      : objectX - this.#widths.subject - this.#widths.subject * 0.15
    sim.subjectEl.style.transform = `translate(${Math.max(PAD_PX, subjectX)}px, -50%)`
    sim.objectEl.style.transform = `translate(${objectX}px, -50%)`
  }

  #finish(contact: boolean): void {
    const sim = this.#sim
    if (sim === undefined) return
    sim.done = true
    this.#cancelFrame()
    this.#layoutFinal()
    this.dispatchEvent(new CustomEvent('convey-svo-settled', { detail: { contact } }))
  }

  #step = (timestampMs: number): void => {
    const sim = this.#sim
    if (sim === undefined || sim.done) return
    if (sim.lastTimestamp === undefined) {
      sim.lastTimestamp = timestampMs
      this.#schedule(this.#step)
      return
    }
    const dt = clamp((timestampMs - sim.lastTimestamp) / 1000, 0, 0.05)
    sim.lastTimestamp = timestampMs

    const { subject: subjectWidth } = this.#widths
    const objectX = this.#objectX()
    const flushX = objectX - subjectWidth
    const stopX = sim.timeline.contactAtEnd ? flushX : flushX - subjectWidth * 0.15
    const travel = Math.max(1, stopX - PAD_PX)

    if (!sim.hasContacted && !sim.reached) {
      // The pull scales with the distance to cover, so crossing a phone and a wide desktop take about as long.
      const force = attraction(sim.rigid.position, Vec2.of(stopX, 0), Math.max(600, travel * 3))
      sim.rigid.applyForce(force, dt)
      if (sim.rigid.position.x >= stopX) {
        if (sim.timeline.contactAtEnd) {
          sim.hasContacted = true
          const impactSpeed = Vec2.length(sim.rigid.velocity)
          sim.rigid.snapTo(Vec2.of(stopX, 0))
          sim.rigid.stop()
          sim.spring.impulse(clamp(impactSpeed * 0.02, 3, 9))
        } else {
          sim.reached = true
          sim.rigid.snapTo(Vec2.of(stopX, 0))
          sim.rigid.stop()
        }
      }
    }

    sim.spring.step(dt)
    const speed = Vec2.length(sim.rigid.velocity)
    sim.gait.step(dt, speed)

    const bob = sim.isSubjectAnimate ? sim.gait.bobPx(speed) : 0
    const tilt = sim.isSubjectAnimate ? sim.gait.tiltDegrees(speed) : 0
    sim.subjectEl.style.transform =
      `translate(${sim.rigid.position.x}px, calc(-50% + ${sim.rigid.position.y - bob}px)) rotate(${tilt}deg)`

    const squash = sim.spring.displacement
    const scaleX = clamp(1 + squash * 0.35, 0.6, 1.6)
    const scaleY = clamp(1 - squash * 0.5, 0.4, 1.6)
    const recoil = clamp(squash * 18, -16, 16)
    sim.objectEl.style.transform = `translate(${objectX + recoil}px, -50%) scale(${scaleX}, ${scaleY})`

    if ((sim.hasContacted || sim.reached) && sim.spring.isAtRest()) {
      this.#finish(sim.hasContacted)
      return
    }
    this.#schedule(this.#step)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-svo-scene')) {
  customElements.define('convey-svo-scene', ConveySvoSceneElement)
}
