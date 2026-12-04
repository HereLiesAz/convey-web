import { ConveyElementBase } from './base.js'
import { upgradeProperties } from './upgrade.js'
import { grammarOf, whenContextReady } from './context.js'
import { ConveyMotionPolicy, animateChange, safeAnimate, toCss } from './tokens/motion.js'
import { ConveyAct } from './act.js'
import { nearestActRegistry, type ConveyActEntry, type ConveyActRegistry } from './act-registry.js'
import { bringIntoView, playRefuseShake } from './escort.js'
import { ConveyPracticeRegistry } from './practice.js'
import { nearestEmploymentRegistry, type ConveyEmploymentRegistry, type ConveyJob } from './employment.js'

/**
 * The framework's replacement for the command palette, the help centre and "No results".
 * Invented in this library; `convey` ports it as `ConveySummons`.
 *
 * A command palette is a second, floating copy of the page's acts, in a list that stands in front
 * of the page and teaches nothing about where those acts live. A help article describes the
 * control instead of showing it. In a summons the screen itself is the result list
 * (`one-element.identity`): typing lifts every matching Act where it already lives on the page and
 * recedes the rest, so the answer to "how do I…" is the control, in its place.
 *
 * - **What is searched is derived, not typed again.** Every `<convey-offer>` with an `act` inside
 *   the same `<convey-system>` registers into the system's `ConveyActRegistry`; the summons reads
 *   it. An act is found by its verb, the words of its id and consequence (subject, destination,
 *   collection, property) and the offer's `purpose` and invite text (`summonsTermsOf`). Every word
 *   typed must begin one of an act's terms (`summonsMatch`). An offer that is not on the page to
 *   be seen (`hidden`, `inert`, or not rendered) is not matched: there is nowhere to lift it.
 * - **Lift and recede.** A match is raised a little toward the person (the `reveal` meaning); the
 *   rest sink back and fade (`dismiss`); clearing returns them (`morph`). Under `rest` nothing
 *   moves: a match gains a hairline outline and the rest fade, statically
 *   (`grammar.reduced`: remove traversal, keep meaning). The active match (arrow keys) carries a
 *   2px outline under every policy, since focus stays in the field.
 * - **Choosing escorts, until practice says otherwise.** Enter (or a `choose()` call) on a match
 *   does not run it: the summons clears, the control is scrolled into view and focused, and it
 *   shows itself with one Tell (`tell`), so the person learns where the act lives and does it
 *   there. Once the person has operated that act `fluent-after` times (default 3, counted in a
 *   `ConveyPracticeRegistry` from each real `convey-invoke` of a registered offer,
 *   `practice.decay`), choosing it presses the real control instead: the lesson has been learnt,
 *   and teaching it again is noise. Pressing is the offer's own path, so a gated act still
 *   refuses and escorts to its gate.
 * - **No "No results".** When nothing matches, nothing on the page changes and the field itself
 *   resists once (the `refuse` meaning), and a polite live region says so in words. An unknown word
 *   can be resolved to the nearest verb the page does know through an optional `resolver`: the
 *   `@hereliesaz/convey-web/kinetic` entry point ships `conveyVerbResolver`, which uses WordNet
 *   ("erase" finds Delete, "mail" finds Send). The main bundle never loads that data itself.
 *
 * Accessibility: the field is a labelled `type="search"` input (`label`, default "Find an act").
 * The polite live region announces the match count and the first names after each change ("2
 * acts: Delete account, Delete draft"), the active match as the arrow keys move ("2 of 2: Delete
 * draft"), and the absence of a match. ArrowDown/ArrowUp move between matches in page order,
 * Enter chooses, Escape clears the query and restores the page. Pressing a lifted control
 * directly works too, and also restores the page.
 *
 * Opening it from anywhere: `shortcut` (default `/`) is a space-separated list of key combinations
 * in `aria-keyshortcuts` syntax (`/`, `Control+K`, `Meta+K`; modifiers `Control`, `Meta`, `Alt`,
 * `Shift`), and `shortcut="none"` turns it off. Pressing one anywhere in the document focuses the
 * field and selects its text (`open()`), scrolled into view. A combination with no `Control`,
 * `Meta` or `Alt` is ignored while the person is typing in an editable element, so `/` stays a
 * slash in a text box. The field publishes the combinations as `aria-keyshortcuts`, which is how
 * assistive technology learns them; nothing is printed on the page. A summons that is `hidden`,
 * `inert` or inside one does not answer, and a key another listener already took
 * (`defaultPrevented`) is left alone, so two summonses on a page do not fight over it. When the
 * field was opened by the shortcut, Escape on an empty field returns focus to where it was.
 *
 * ```html
 * <convey-system>
 *   <convey-summons label="Find an act"></convey-summons>
 *   ... <convey-offer purpose="Delete account">…</convey-offer> elsewhere on the page ...
 * </convey-system>
 * <script type="module">
 *   import { conveyVerbResolver } from '@hereliesaz/convey-web/kinetic'
 *   document.querySelector('convey-summons').resolver = conveyVerbResolver
 * </script>
 * ```
 *
 * Attributes: `label`, `placeholder`, `fluent-after`, `shortcut`. Properties: `query` (read/write),
 * `results` (the matched `ConveyActEntry`s, in page order), `active`, `resolver`, `practice`.
 * Methods: `choose(entry?)`, `clear()`, `open()`. Events: `convey-summons-change` (`ConveySummonsChangeDetail`,
 * after each new result) and `convey-summon` (`ConveySummonEventDetail`, cancelable, before a
 * choice escorts or invokes; `preventDefault()` keeps the summons from doing either).
 *
 * The summons writes presentation onto the offers it lifts or recedes, and restores it after:
 * inline `transform`, `opacity`, `outline` and `outline-offset`, and `data-convey-summons`
 * (`lifted` or `receded`) for styling.
 *
 * Jobs (`employment.jobs`): Locate (each match is shown where it lives), Identify (matched from
 * not), Separate (the rest recede), Navigate (choosing escorts to the control), Report (the count,
 * in words).
 */

/** The jobs a summons does (`employment.jobs`). */
export const ConveySummonsJobs: readonly ConveyJob[] = Object.freeze(['locate', 'identify', 'separate', 'navigate', 'report'])

/**
 * Resolves a word the page does not know to one of the `known` terms of its registered acts, or
 * `null`. May be asynchronous (the WordNet resolver loads its data on first use).
 */
export type ConveySummonsResolver = (
  word: string,
  known: readonly string[],
) => string | null | undefined | Promise<string | null | undefined>

/** `convey-summons-change`'s `detail`. */
export interface ConveySummonsChangeDetail {
  readonly query: string
  readonly matches: readonly ConveyActEntry[]
  /** Unknown words resolved to a known term, word to term. */
  readonly resolved: Readonly<Record<string, string>>
}

/** `convey-summon`'s `detail`. */
export interface ConveySummonEventDetail {
  readonly act: ConveyAct
  readonly element: HTMLElement
  /** `escort` until practice says the person is fluent with the act, then `invoke`. */
  readonly mode: 'escort' | 'invoke'
  readonly query: string
}

/** A candidate for `summonsMatch`: the terms an act can be found by. */
export interface ConveySummonsCandidate {
  readonly terms: readonly string[]
}

/** What `summonsMatch` found. */
export interface ConveySummonsMatch {
  /** Indices of the matching candidates, in the order given. */
  readonly matches: readonly number[]
  /** Query words that begin no term of any candidate, even through `aliases`. */
  readonly unknown: readonly string[]
}

const WORD = /[\p{L}\p{N}]+/gu

/** The lower-cased words of `text`, split on anything that is not a letter or digit. */
export function summonsWords(text: string): string[] {
  return (text.normalize('NFC').toLowerCase().match(WORD) ?? []).filter((w) => w !== '')
}

/**
 * The terms `act` can be found by: its verb, the words of its id and of its consequence's
 * subject, destination, collection, property and target, then the words of `label` (the offer's
 * purpose and invite text). Deduplicated, in that order.
 */
export function summonsTermsOf(act: ConveyAct, label = ''): string[] {
  const c = act.consequence as unknown as Record<string, unknown>
  const parts = [act.verb, act.id]
  for (const key of ['subject', 'to', 'into', 'property', 'target']) {
    if (typeof c[key] === 'string') parts.push(c[key] as string)
  }
  parts.push(label)
  return [...new Set(parts.flatMap(summonsWords))]
}

/**
 * Which `candidates` the `query` finds: a candidate matches when every word of the query begins
 * one of its terms, directly or through `aliases` (a resolved word, matched as its whole term).
 * An empty query matches nothing. Pure: the element applies it.
 */
export function summonsMatch(
  query: string,
  candidates: readonly ConveySummonsCandidate[],
  aliases: ReadonlyMap<string, string> = new Map(),
): ConveySummonsMatch {
  const words = summonsWords(query)
  if (words.length === 0) return { matches: [], unknown: [] }
  const hits = (term: string, word: string) => term.startsWith(word) || aliases.get(word) === term
  const matches: number[] = []
  candidates.forEach((candidate, i) => {
    if (words.every((w) => candidate.terms.some((t) => hits(t, w)))) matches.push(i)
  })
  const unknown = words.filter((w) => !candidates.some((c) => c.terms.some((t) => hits(t, w))))
  return { matches, unknown: [...new Set(unknown)] }
}

/** The keys that open a summons when its `shortcut` attribute is absent. */
export const SUMMONS_DEFAULT_SHORTCUT = '/'

/** The modifier state `summonsShortcutMatches` reads from a key event. */
export interface ConveySummonsKey {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
}

/**
 * Whether `event` presses one of `shortcut`'s combinations (space-separated, `aria-keyshortcuts`
 * syntax: `/`, `Control+K`, `Meta+Shift+P`). `Control`, `Meta` and `Alt` must match exactly. `Shift`
 * must match exactly for a letter or a named key; for a symbol it is ignored unless declared,
 * because the layout decides whether typing `/` or `?` needs it. Keys compare case-insensitively.
 * `none` or an empty string matches nothing.
 */
export function summonsShortcutMatches(shortcut: string, event: ConveySummonsKey): boolean {
  for (const combo of shortcut.trim().split(/\s+/)) {
    if (combo === '' || combo.toLowerCase() === 'none') continue
    const parts = combo.split('+')
    // "Control++" names the plus key.
    // ARIA names the space bar `Space`; `KeyboardEvent.key` reports it as " ".
    const named = combo.endsWith('++') ? '+' : parts[parts.length - 1]!
    const key = named.toLowerCase() === 'space' ? ' ' : named
    const modifiers = new Set((combo.endsWith('++') ? parts.slice(0, -2) : parts.slice(0, -1)).map((m) => m.toLowerCase()))
    if (key === '' || event.key.toLowerCase() !== key.toLowerCase()) continue
    if (event.ctrlKey !== modifiers.has('control')) continue
    if (event.metaKey !== modifiers.has('meta')) continue
    if (event.altKey !== modifiers.has('alt')) continue
    const symbol = key.length === 1 && key.toLowerCase() === key.toUpperCase()
    if (modifiers.has('shift') ? !event.shiftKey : event.shiftKey && !symbol) continue
    return true
  }
  return false
}

/** True when the key event holds Control, Meta or Alt, which typing text never does. */
function usesCommandModifier(event: ConveySummonsKey): boolean {
  return event.ctrlKey || event.metaKey || event.altKey
}

/** True when keys pressed in `target` are text being typed. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  const el = target as HTMLElement
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (el as HTMLInputElement).type
  return !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'reset', 'submit'].includes(type)
}

/**
 * True when `el` is on the page to be seen: no composed ancestor (across shadow roots and
 * slots) is `hidden` or `inert`, and, where that can be asked, it is rendered, visible and not
 * fully transparent.
 */
function shownOnPage(el: HTMLElement): boolean {
  for (let node: Element | null = el; node !== null; node = composedParent(node)) {
    if (node.hasAttribute('hidden') || node.hasAttribute('inert')) return false
  }
  return typeof el.checkVisibility === 'function' ? el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : true
}

/** `el`'s parent in the flat tree: its slot when slotted, else its parent, else its shadow host. */
function composedParent(el: Element): Element | null {
  if (el.assignedSlot) return el.assignedSlot
  if (el.parentElement) return el.parentElement
  const root = el.getRootNode()
  return root instanceof ShadowRoot ? root.host : null
}

/** The focused element itself, looking through open shadow roots (`activeElement` stops at a host). */
function deepActiveElement(doc: Document): Element | null {
  let active = doc.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active
}

/** The shortest unknown word worth resolving: shorter ones are still being typed. */
const MIN_RESOLVE_LENGTH = 3
/** The lift, in px and as a scale, and how far the rest recede. A posture, not a motion. */
const LIFT = 'translateY(-4px) scale(1.04)'
const RECEDE = 'scale(0.97)'
const RECEDED_OPACITY = '0.35'
/** How many names the live region reads before "and N more". */
const ANNOUNCED_NAMES = 3

interface SavedStyle {
  readonly transform: string
  readonly opacity: string
  readonly outline: string
  readonly outlineOffset: string
}

type Posture = 'lifted' | 'receded'

export class ConveySummonsElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['label', 'placeholder', 'shortcut']
  }

  #shadow: ShadowRoot
  #field: HTMLElement
  #input: HTMLInputElement
  #status: HTMLElement
  #registry: ConveyActRegistry | undefined
  #unsubscribeRegistry: (() => void) | undefined
  #unsubscribePolicy: (() => void) | undefined
  #employment: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined
  #resolver: ConveySummonsResolver | null = null
  #practice = new ConveyPracticeRegistry()
  /** Resolved words (word to term, or `null` for none), until the registered acts change. */
  #resolved = new Map<string, string | null>()
  /** The visible terms `#resolved` was answered against; another set clears it. */
  #resolvedFor = ''
  #resolving = new Set<string>()
  #entries: ConveyActEntry[] = []
  #matches: ConveyActEntry[] = []
  #active = -1
  #postures = new Map<HTMLElement, Posture>()
  #saved = new Map<HTMLElement, SavedStyle>()
  #listening = new Map<HTMLElement, (e: Event) => void>()
  #announced: string | undefined
  #refused = false
  /** Where focus was when the shortcut opened the field, to return it on Escape. */
  #returnFocus: HTMLElement | null = null
  #onDocumentKeyDown = (e: KeyboardEvent): void => this.#onShortcut(e)

  constructor() {
    super()
    this.#shadow = this.attachShadow({ mode: 'open' })
    this.#shadow.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        .field { display: block; }
        input { box-sizing: border-box; width: 100%; font: inherit; color: inherit; background: transparent;
          border: none; border-bottom: 1px solid currentColor; padding: 0.25em 0; border-radius: 0; }
        input:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; }
        input::-webkit-search-cancel-button { display: none; }
        .status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      </style>
      <div class="field" part="field"><input part="input" type="search" autocomplete="off" spellcheck="false" enterkeyhint="go"></div>
      <div class="status" role="status" aria-live="polite"></div>
    `
    this.#field = this.#shadow.querySelector('.field')!
    this.#input = this.#shadow.querySelector('input')!
    this.#status = this.#shadow.querySelector('.status')!
    this.#input.addEventListener('input', () => this.#update())
    this.#input.addEventListener('keydown', (e) => this.#onKeyDown(e))
    this.#input.addEventListener('blur', () => {
      this.#returnFocus = null
    })
  }

  connectedCallback(): void {
    upgradeProperties(this, ['resolver', 'practice', 'query', 'shortcut'])
    this.#labelField()
    this.#cancelPending = whenContextReady(this, () => {
      this.#employment = nearestEmploymentRegistry(this)
      this.#employment?.register(this, new Set(ConveySummonsJobs))
      this.#registry = nearestActRegistry(this)
      this.#unsubscribeRegistry = this.#registry?.subscribe(() => this.#onRegistryChange())
      this.#onRegistryChange()
    })
    this.#unsubscribePolicy = ConveyMotionPolicy.subscribe(() => this.#present(false))
    this.ownerDocument.addEventListener('keydown', this.#onDocumentKeyDown)
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.ownerDocument.removeEventListener('keydown', this.#onDocumentKeyDown)
    this.#returnFocus = null
    this.#employment?.unregister(this)
    this.#employment = undefined
    this.#unsubscribeRegistry?.()
    this.#unsubscribeRegistry = undefined
    this.#unsubscribePolicy?.()
    this.#unsubscribePolicy = undefined
    this.#registry = undefined
    for (const [el, listener] of this.#listening) el.removeEventListener('convey-invoke', listener)
    this.#listening.clear()
    this.#restoreAll(false)
  }

  attributeChangedCallback(): void {
    this.#labelField()
  }

  /** The text in the field. Setting it searches, as typing does. */
  get query(): string {
    return this.#input.value
  }

  set query(value: string) {
    this.#input.value = value ?? ''
    if (this.isConnected) this.#update()
  }

  /** The matched acts, in page order. (`matches` is `Element.matches`.) */
  get results(): readonly ConveyActEntry[] {
    return this.#matches
  }

  /** The match the arrow keys are on (the first by default), or `null`. */
  get active(): ConveyActEntry | null {
    return this.#matches[this.#active] ?? null
  }

  /**
   * Resolves an unknown word to a known term (see `ConveySummonsResolver`), or `null` for none
   * (the default). `conveyVerbResolver` from the kinetic entry point resolves through WordNet.
   */
  get resolver(): ConveySummonsResolver | null {
    return this.#resolver
  }

  set resolver(value: ConveySummonsResolver | null) {
    this.#resolver = typeof value === 'function' ? value : null
    this.#resolved.clear()
    if (this.isConnected) this.#update()
  }

  /**
   * Where operations are counted, keyed by act id. Its own registry by default; share one (or
   * `seed()` it from storage) to carry fluency across surfaces or sessions.
   */
  get practice(): ConveyPracticeRegistry {
    return this.#practice
  }

  set practice(value: ConveyPracticeRegistry) {
    if (!(value instanceof ConveyPracticeRegistry)) throw new TypeError('<convey-summons>.practice must be a ConveyPracticeRegistry.')
    this.#practice = value
  }

  /** Operations of an act after which choosing it invokes instead of escorting. Default 3. */
  get fluentAfter(): number {
    const n = Number.parseInt(this.getAttribute('fluent-after') ?? '', 10)
    return Number.isFinite(n) && n >= 0 ? n : 3
  }

  /** True when the person has operated `act` often enough that choosing it may invoke it. */
  isFluent(act: ConveyAct): boolean {
    return this.#practice.operationCount(act.id) >= this.fluentAfter
  }

  /** The key combinations that open this summons (`shortcut`, default `/`; `none` for none). */
  get shortcut(): string {
    return this.getAttribute('shortcut') ?? SUMMONS_DEFAULT_SHORTCUT
  }

  set shortcut(value: string) {
    this.setAttribute('shortcut', value)
  }

  /** Focuses the field, selects its text and brings it into view. What the shortcut does. */
  open(): void {
    bringIntoView(this.#field)
    this.#input.focus()
    this.#input.select()
  }

  /** Clears the query and restores the page. */
  clear(): void {
    this.#input.value = ''
    this.#update()
  }

  /**
   * Chooses `entry` (the active match by default): escorts to its control, or presses it once the
   * person is fluent with its act. Fires the cancelable `convey-summon` first. Does nothing when
   * there is no match.
   */
  choose(entry: ConveyActEntry | null = this.active): void {
    if (entry === null) return
    // A match that has left the page since it was found is not chosen; the results catch up.
    if (!shownOnPage(entry.element)) {
      this.#revalidate()
      return
    }
    const mode = this.isFluent(entry.act) ? 'invoke' : 'escort'
    const detail: ConveySummonEventDetail = { act: entry.act, element: entry.element, mode, query: this.query }
    const go = this.dispatchEvent(new CustomEvent('convey-summon', { detail, cancelable: true }))
    if (!go) return
    // The chosen control stands as it is at once (its Tell starts from rest); the rest come back.
    this.#restore(entry.element, false)
    this.clear()
    if (mode === 'invoke') {
      entry.element.click()
      return
    }
    bringIntoView(entry.element)
    entry.element.focus()
    // The control shows itself, once.
    const { durationMs, easing } = toCss(grammarOf(this).get('tell'))
    safeAnimate(
      entry.element,
      [{ transform: 'scale(1)' }, { transform: 'scale(1.06)', offset: 0.3 }, { transform: 'scale(1)' }],
      { duration: durationMs, easing },
    )
  }

  // ── Search ────────────────────────────────────────────────────────────────

  #onRegistryChange(): void {
    this.#entries = this.#registry?.entries() ?? []
    for (const [el, listener] of [...this.#listening]) {
      if (!this.#entries.some((e) => e.element === el)) {
        el.removeEventListener('convey-invoke', listener)
        this.#listening.delete(el)
      }
    }
    for (const { element } of this.#entries) {
      if (this.#listening.has(element)) continue
      const listener = (e: Event) => this.#onInvoke(element, e)
      element.addEventListener('convey-invoke', listener)
      this.#listening.set(element, listener)
    }
    // Words resolve to what the page offers now.
    this.#resolved.clear()
    this.#update()
  }

  /** A genuine operation of a registered act: count it, and let the page come back. */
  #onInvoke(element: HTMLElement, e: Event): void {
    const act = (e as CustomEvent<{ act?: ConveyAct }>).detail?.act ?? this.#entries.find((x) => x.element === element)?.act
    if (act !== undefined && ConveyAct.isAct(act)) this.#practice.recordOperation(act.id)
    if (this.query !== '') this.clear()
  }

  #labelOf(entry: ConveyActEntry): string {
    const purpose = entry.element.getAttribute('purpose') ?? ''
    const invite = [...entry.element.children]
      .filter((el) => el.getAttribute('slot') === 'invite')
      .map((el) => el.textContent ?? '')
      .join(' ')
    return `${purpose} ${invite}`
  }

  #nameOf(entry: ConveyActEntry): string {
    const purpose = entry.element.getAttribute('purpose')
    return purpose !== null && purpose.trim() !== '' ? purpose.trim() : entry.act.id
  }

  #aliases(): Map<string, string> {
    const aliases = new Map<string, string>()
    for (const [word, term] of this.#resolved) if (term !== null) aliases.set(word, term)
    return aliases
  }

  #update(): void {
    const query = this.query
    // An act whose control is not on the page (hidden, inert, or not rendered) cannot be lifted
    // where it lives, so it is not a match; it is still receded with the rest.
    const shown = this.#entries.filter((e) => shownOnPage(e.element))
    const candidates = shown.map((e) => ({ terms: summonsTermsOf(e.act, this.#labelOf(e)) }))
    // A resolved word answered against other visible acts may now have a better answer (or one
    // where it had none), so the cache holds for one set of visible terms only.
    const visibleTerms = [...new Set(candidates.flatMap((c) => c.terms))].sort().join(' ')
    if (visibleTerms !== this.#resolvedFor) {
      this.#resolved.clear()
      this.#resolvedFor = visibleTerms
    }
    const aliases = this.#aliases()
    const { matches, unknown } = summonsMatch(query, candidates, aliases)
    const previous = this.active?.element
    this.#matches = matches.map((i) => shown[i]!)
    const keep = this.#matches.findIndex((m) => m.element === previous)
    this.#active = this.#matches.length === 0 ? -1 : keep >= 0 ? keep : 0
    this.#present(true)
    this.#resolve(unknown, candidates)
    const pending = unknown.some((w) => this.#resolving.has(w))
    if (!pending) this.#report(query, aliases)
    // The field resists once when a query finds nothing, not again for each further letter.
    if (summonsWords(query).length === 0 || this.#matches.length > 0) this.#refused = false
    else if (!pending && !this.#refused) {
      this.#refused = true
      void playRefuseShake(this.#field, grammarOf(this))
    }
    const resolved: Record<string, string> = {}
    for (const w of summonsWords(query)) if (aliases.has(w)) resolved[w] = aliases.get(w)!
    const detail: ConveySummonsChangeDetail = { query, matches: this.#matches, resolved }
    this.dispatchEvent(new CustomEvent('convey-summons-change', { detail }))
  }

  #resolve(unknown: readonly string[], candidates: readonly ConveySummonsCandidate[]): void {
    const resolver = this.#resolver
    if (resolver === null) return
    const known = [...new Set(candidates.flatMap((c) => c.terms))]
    for (const word of unknown) {
      if (word.length < MIN_RESOLVE_LENGTH || this.#resolved.has(word) || this.#resolving.has(word)) continue
      this.#resolving.add(word)
      const askedFor = this.#resolvedFor
      const settle = (term: string | null | undefined) => {
        this.#resolving.delete(word)
        if (this.#resolver !== resolver) return
        // Answered against acts no longer the visible ones: not cached, asked again below.
        if (this.#resolvedFor === askedFor) {
          this.#resolved.set(word, typeof term === 'string' && known.includes(term) ? term : null)
        }
        if (summonsWords(this.query).includes(word)) this.#update()
      }
      let result: ReturnType<ConveySummonsResolver>
      try {
        result = resolver(word, known)
      } catch {
        settle(null)
        continue
      }
      if (result !== null && typeof result === 'object' && typeof (result as Promise<unknown>).then === 'function') {
        ;(result as Promise<string | null | undefined>).then(settle, () => settle(null))
      } else {
        settle(result as string | null | undefined)
      }
    }
  }

  #report(query: string, aliases: ReadonlyMap<string, string>): void {
    let text: string
    if (summonsWords(query).length === 0) text = ''
    else if (this.#matches.length === 0) text = `No act matches “${query.trim()}”`
    else {
      const names = this.#matches.map((m) => this.#nameOf(m))
      const shown = names.slice(0, ANNOUNCED_NAMES).join(', ')
      const more = names.length > ANNOUNCED_NAMES ? `, and ${names.length - ANNOUNCED_NAMES} more` : ''
      const n = this.#matches.length
      const via = summonsWords(query)
        .filter((w) => aliases.has(w))
        .map((w) => `“${w}” as ${aliases.get(w)}`)
      text = `${via.length > 0 ? `${via.join(', ')}. ` : ''}${n} ${n === 1 ? 'act' : 'acts'}: ${shown}${more}`
    }
    if (text === this.#announced) return
    this.#announced = text
    this.#status.textContent = text
  }

  // ── Keys ──────────────────────────────────────────────────────────────────

  /** Searches again when a match has left the page (hidden, inert, unrendered) since it was found. */
  #revalidate(): void {
    if (this.#matches.some((m) => !shownOnPage(m.element))) this.#update()
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') this.#revalidate()
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (this.#matches.length === 0) return
        e.preventDefault()
        const step = e.key === 'ArrowDown' ? 1 : -1
        const n = this.#matches.length
        this.#active = (this.#active + step + n) % n
        this.#present(true)
        const entry = this.#matches[this.#active]!
        bringIntoView(entry.element)
        this.#announced = `${this.#active + 1} of ${n}: ${this.#nameOf(entry)}`
        this.#status.textContent = this.#announced
        return
      }
      case 'Enter':
        if (this.#matches.length === 0) return
        e.preventDefault()
        this.choose()
        return
      case 'Escape': {
        if (this.query !== '') {
          e.preventDefault()
          this.clear()
          return
        }
        const back = this.#returnFocus
        this.#returnFocus = null
        if (back?.isConnected) {
          e.preventDefault()
          back.focus()
        }
        return
      }
    }
  }

  #onShortcut(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing || e.repeat) return
    if (!summonsShortcutMatches(this.shortcut, e)) return
    // A summons that is not on the page (hidden or inert from any ancestor, or not rendered)
    // leaves the key alone, so a visible one sharing the shortcut takes it.
    if (!shownOnPage(this.#input)) return
    const from = e.composedPath()[0] ?? e.target
    if (from === this.#input) return
    if (!usesCommandModifier(e) && isEditable(from)) return
    e.preventDefault()
    const active = deepActiveElement(this.ownerDocument)
    this.#returnFocus = active instanceof HTMLElement && active !== this.ownerDocument.body ? active : null
    this.open()
  }

  // ── Presentation ──────────────────────────────────────────────────────────

  #labelField(): void {
    const label = this.getAttribute('label')
    this.#input.setAttribute('aria-label', label !== null && label.trim() !== '' ? label : 'Find an act')
    const placeholder = this.getAttribute('placeholder')
    if (placeholder !== null) this.#input.placeholder = placeholder
    else this.#input.removeAttribute('placeholder')
    const keys = this.shortcut.trim().split(/\s+/).filter((k) => k !== '' && k.toLowerCase() !== 'none')
    if (keys.length > 0) this.#input.setAttribute('aria-keyshortcuts', keys.join(' '))
    else this.#input.removeAttribute('aria-keyshortcuts')
  }

  /** Lifts the matches and recedes the other registered acts; restores everything with no match. */
  #present(animate: boolean): void {
    if (this.#matches.length === 0) {
      this.#restoreAll(animate)
      return
    }
    const lifted = new Set(this.#matches.map((m) => m.element))
    const active = this.active?.element
    const rest = ConveyMotionPolicy.current === 'rest'
    for (const { element } of this.#entries) {
      const posture: Posture = lifted.has(element) ? 'lifted' : 'receded'
      if (!this.#saved.has(element)) {
        const s = element.style
        this.#saved.set(element, { transform: s.transform, opacity: s.opacity, outline: s.outline, outlineOffset: s.outlineOffset })
      }
      const saved = this.#saved.get(element)!
      const outline =
        element === active ? '2px solid currentColor' : posture === 'lifted' && rest ? '1px solid currentColor' : saved.outline
      element.style.outline = outline
      element.style.outlineOffset = outline === saved.outline ? saved.outlineOffset : '4px'
      element.dataset.conveySummons = posture
      const before = this.#postures.get(element)
      this.#postures.set(element, posture)
      const transform = rest ? saved.transform : posture === 'lifted' ? LIFT : RECEDE
      const opacity = posture === 'receded' ? RECEDED_OPACITY : saved.opacity
      if (before === posture && element.style.transform === transform && element.style.opacity === opacity) continue
      const { durationMs, easing } = toCss(grammarOf(this).get(posture === 'lifted' ? 'reveal' : 'dismiss'))
      animateChange(
        element,
        ['transform', 'opacity'],
        () => {
          element.style.transform = transform
          element.style.opacity = opacity
        },
        { duration: durationMs, easing, animate },
      )
    }
    // An act that left the registry while lifted goes back to how it was.
    for (const element of [...this.#saved.keys()]) {
      if (!this.#entries.some((e) => e.element === element)) this.#restore(element, false)
    }
  }

  #restoreAll(animate: boolean): void {
    for (const element of [...this.#saved.keys()]) this.#restore(element, animate)
  }

  #restore(element: HTMLElement, animate: boolean): void {
    const saved = this.#saved.get(element)
    if (saved === undefined) return
    this.#saved.delete(element)
    this.#postures.delete(element)
    delete element.dataset.conveySummons
    element.style.outline = saved.outline
    element.style.outlineOffset = saved.outlineOffset
    const { durationMs, easing } = toCss(grammarOf(this).get('morph'))
    animateChange(
      element,
      ['transform', 'opacity'],
      () => {
        element.style.transform = saved.transform
        element.style.opacity = saved.opacity
      },
      { duration: durationMs, easing, animate },
    )
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-summons')) {
  customElements.define('convey-summons', ConveySummonsElement)
}
