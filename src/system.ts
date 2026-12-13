import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { ConveyGrammar } from './grammar.js'
import { ConveyWeightRegistry, provideWeightRegistry } from './weight.js'
import { ConveyEscortRegistry, provideEscortRegistry } from './escort.js'
import { ConveyOriginRegistry, provideOriginRegistry } from './enter.js'
import { ConveyEmploymentRegistry, provideEmploymentRegistry } from './employment.js'
import { ConveyActRegistry, provideActRegistry } from './act-registry.js'
import { ConveyPracticeRegistry, providePracticeRegistry } from './practice.js'
import { ConveyWiggleRegistry, provideWiggleRegistry } from './wiggle.js'
import { ConveyShapeSets, parseShapeSet, shapeSetVariables, type ConveyShapeSet } from './tokens/shape.js'
import { cssVariables, resolvePalette, colorRoleOf, ConveyColor, type ConveyColorRole } from './tokens/color.js'

/**
 * The convey-web system root — the web port of convey's `ConveyProvider`/`ConveySystem`.
 *
 * Activates enforcement for everything nested inside it: a `ConveyWeightRegistry` any
 * descendant `<convey-weight>` element (or a framework adapter reading `.weightRegistry`)
 * registers into, a `ConveyEscortRegistry` any descendant `<convey-gate-location>`/
 * `<convey-escorted>` pair uses, a `ConveyOriginRegistry` any descendant `<convey-origin>`/
 * `<convey-enter>` pair uses, a `ConveyEmploymentRegistry` every descendant
 * `<convey-employment>` shares (so its counts are per surface; an unprovided element otherwise
 * gets a registry of its own), a `ConveyActRegistry` every descendant `<convey-offer act>`
 * registers into (what `<convey-summons>` searches), and
 * a `ConveyGrammar` descendant components resolve motion meanings against.
 *
 * Works whether the elements are created after the module loads or parsed before it: a
 * descendant that connects before `<convey-system>` has upgraded waits for it (see
 * `whenContextReady`).
 *
 * Attributes (all reactive):
 * - `enforce` — `"false"` turns the weight and employment registries' throwing off (they keep
 *   counting). Changing it takes effect immediately.
 * - `shape` — the corner family, convey's `ConveyShapeSet`: `pill` (the default, and exactly the
 *   look before families existed), `soft`, `organic`, `rectangle`, or any two shapes, control then
 *   surface (`"large, none"`, `"cut-small / 8px"`; see `parseShapeSet`). Published as
 *   `--convey-shape-control` / `--convey-shape-surface` (and `-clip` for chamfers). `control` is for
 *   things you press, `surface` for things you read.
 * - `palette` — a JSON object of colour overrides by role (`{"surface": "#111", "onSurface":
 *   "#eee"}`), convey's `ConveyPalette.copy(...)`. Published as `--convey-<role>` custom properties
 *   (`cssVariables`). Unset, every role is the reference colour. You can also set the custom
 *   properties yourself, in CSS, on this element or any ancestor.
 * - `font-family` — a CSS font-family for the text inside; published as `--convey-font-family` and
 *   applied as this element's `font-family`. Unset leaves the page's own typeface.
 *
 * ```html
 * <convey-system>
 *   <convey-weight weight="heroic"><button>Send</button></convey-weight>
 * </convey-system>
 * ```
 *
 * ```ts
 * const system = document.querySelector('convey-system') as ConveySystemElement
 * system.grammar = myCustomGrammar
 * system.weightRegistry.snapshot() // for debug logging
 * ```
 *
 * Unlike Compose's `CompositionLocal`, there is no ambient "current" system outside the
 * DOM tree — a descendant looks up its nearest `<convey-system>` ancestor exactly the way
 * it looks up any other inherited context on the web (compare `closest()`).
 */
export class ConveySystemElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['enforce', 'shape', 'palette', 'font-family']
  }

  #weightRegistry = new ConveyWeightRegistry()
  #escortRegistry = new ConveyEscortRegistry()
  #originRegistry = new ConveyOriginRegistry()
  #employmentRegistry = new ConveyEmploymentRegistry()
  #actRegistry = new ConveyActRegistry()
  #practiceRegistry = new ConveyPracticeRegistry()
  #wiggleRegistry = new ConveyWiggleRegistry()
  #grammar: ConveyGrammar = ConveyGrammar.Default
  #shape: ConveyShapeSet | undefined
  #palette: Readonly<Record<string, string>> | undefined
  #fontFamily: string | null | undefined
  /** The custom properties this element currently sets, so a change removes exactly what it added. */
  #published = new Map<string, string>()

  connectedCallback(): void {
    upgradeProperty(this, 'grammar')
    upgradeProperty(this, 'shape')
    upgradeProperty(this, 'palette')
    upgradeProperty(this, 'fontFamily')
    provideWeightRegistry(this, this.#weightRegistry)
    provideEscortRegistry(this, this.#escortRegistry)
    provideOriginRegistry(this, this.#originRegistry)
    provideEmploymentRegistry(this, this.#employmentRegistry)
    provideActRegistry(this, this.#actRegistry)
    providePracticeRegistry(this, this.#practiceRegistry)
    provideWiggleRegistry(this, this.#wiggleRegistry)
    this.#syncEnforce()
    this.#syncStyle()
  }

  attributeChangedCallback(name: string): void {
    if (name === 'enforce') this.#syncEnforce()
    else {
      // The attribute is the source until a property is set; setting the attribute again hands it back.
      if (name === 'shape') this.#shape = undefined
      else if (name === 'palette') this.#palette = undefined
      else this.#fontFamily = undefined
      this.#syncStyle()
    }
  }

  #syncStyle(): void {
    const next = new Map<string, string>()
    for (const [k, v] of Object.entries(shapeSetVariables(this.shape))) next.set(k, v)
    for (const [role, value] of Object.entries(this.palette)) {
      if (value !== ConveyColor[role as ConveyColorRole]) next.set(cssVariables[role as ConveyColorRole], value)
    }
    const family = this.fontFamily
    if (family !== null) next.set('--convey-font-family', family)
    for (const name of this.#published.keys()) if (!next.has(name)) this.style.removeProperty(name)
    for (const [name, value] of next) this.style.setProperty(name, value)
    this.#published = next
    if (family !== null) this.style.fontFamily = family
    else if (this.style.fontFamily !== '' && this.#publishedFont) this.style.removeProperty('font-family')
    this.#publishedFont = family !== null
  }

  #publishedFont = false

  #syncEnforce(): void {
    const enforce = this.getAttribute('enforce') !== 'false'
    this.#weightRegistry.enforce = enforce
    this.#employmentRegistry.enforce = enforce
  }

  get weightRegistry(): ConveyWeightRegistry {
    return this.#weightRegistry
  }

  get escortRegistry(): ConveyEscortRegistry {
    return this.#escortRegistry
  }

  get originRegistry(): ConveyOriginRegistry {
    return this.#originRegistry
  }

  get employmentRegistry(): ConveyEmploymentRegistry {
    return this.#employmentRegistry
  }

  /** What `<convey-tell>` counts its uses in on this surface (convey's `LocalConveyPracticeRegistry`). */
  get practiceRegistry(): ConveyPracticeRegistry {
    return this.#practiceRegistry
  }

  /** Takes the idle-wiggle turns of the `<convey-slider>`s on this surface (convey's `LocalConveyWiggleRegistry`). */
  get wiggleRegistry(): ConveyWiggleRegistry {
    return this.#wiggleRegistry
  }

  /** Every `<convey-offer act>` on this surface, with its act. */
  get actRegistry(): ConveyActRegistry {
    return this.#actRegistry
  }

  /**
   * The corner family. Read: the property if set, else the `shape` attribute, else `Pill`. Setting
   * it (a `ConveyShapeSet`, or a string `parseShapeSet` reads) takes effect at once; `undefined`
   * returns to the attribute.
   */
  get shape(): ConveyShapeSet {
    if (this.#shape) return this.#shape
    const attr = this.getAttribute('shape')
    if (attr === null || attr.trim() === '') return ConveyShapeSets.Pill
    const parsed = parseShapeSet(attr)
    if (!parsed) console.warn(`convey-system: shape="${attr}" is not a corner family; using pill.`)
    return parsed ?? ConveyShapeSets.Pill
  }

  set shape(value: ConveyShapeSet | string | undefined) {
    this.#shape = typeof value === 'string' ? parseShapeSet(value) : value
    this.#syncStyle()
  }

  /**
   * The palette overrides, by role (`{ Surface: '#111' }`; any case): the reference colour for
   * every role not listed. Read: the full resolved palette, one colour per role. Set a partial
   * record to override; `undefined` returns to the `palette` attribute.
   */
  get palette(): Readonly<Record<ConveyColorRole, string>> {
    const overrides = this.#palette ?? this.#paletteAttribute()
    return resolvePalette(overrides, (k) => console.warn(`convey-system: "${k}" is not a palette role; ignored.`))
  }

  set palette(value: Readonly<Record<string, string>> | undefined) {
    this.#palette = value
    this.#syncStyle()
  }

  #paletteAttribute(): Record<string, string> {
    const attr = this.getAttribute('palette')
    if (attr === null || attr.trim() === '') return {}
    try {
      const parsed: unknown = JSON.parse(attr)
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
      return Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).filter(
          (e): e is [string, string] => typeof e[1] === 'string' && colorRoleOf(e[0]) !== undefined,
        ),
      )
    } catch {
      console.warn('convey-system: palette must be a JSON object of role to colour; using the reference palette.')
      return {}
    }
  }

  /** The typeface of the text inside, or `null` (the default) for the page's own. */
  get fontFamily(): string | null {
    if (this.#fontFamily !== undefined) return this.#fontFamily
    const attr = this.getAttribute('font-family')
    return attr !== null && attr.trim() !== '' ? attr.trim() : null
  }

  set fontFamily(value: string | null | undefined) {
    this.#fontFamily = value === undefined ? undefined : value === null || value.trim() === '' ? null : value.trim()
    this.#syncStyle()
  }

  get grammar(): ConveyGrammar {
    return this.#grammar
  }

  set grammar(value: ConveyGrammar) {
    this.#grammar = value
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-system')) {
  customElements.define('convey-system', ConveySystemElement)
}

export { grammarOf } from './context.js'
