import { ConveyElementBase } from './base.js'
import { upgradeProperty } from './upgrade.js'
import { ConveyGrammar } from './grammar.js'
import { ConveyWeightRegistry, provideWeightRegistry } from './weight.js'
import { ConveyEscortRegistry, provideEscortRegistry } from './escort.js'
import { ConveyOriginRegistry, provideOriginRegistry } from './enter.js'
import { ConveyEmploymentRegistry, provideEmploymentRegistry } from './employment.js'
import { ConveyActRegistry, provideActRegistry } from './act-registry.js'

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
 * Attributes: `enforce` — `"false"` turns the weight and employment registries' throwing off
 * (they keep counting). Reactive: changing it takes effect immediately.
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
    return ['enforce']
  }

  #weightRegistry = new ConveyWeightRegistry()
  #escortRegistry = new ConveyEscortRegistry()
  #originRegistry = new ConveyOriginRegistry()
  #employmentRegistry = new ConveyEmploymentRegistry()
  #actRegistry = new ConveyActRegistry()
  #grammar: ConveyGrammar = ConveyGrammar.Default

  connectedCallback(): void {
    upgradeProperty(this, 'grammar')
    provideWeightRegistry(this, this.#weightRegistry)
    provideEscortRegistry(this, this.#escortRegistry)
    provideOriginRegistry(this, this.#originRegistry)
    provideEmploymentRegistry(this, this.#employmentRegistry)
    provideActRegistry(this, this.#actRegistry)
    this.#syncEnforce()
  }

  attributeChangedCallback(): void {
    this.#syncEnforce()
  }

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

  /** Every `<convey-offer act>` on this surface, with its act. */
  get actRegistry(): ConveyActRegistry {
    return this.#actRegistry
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
