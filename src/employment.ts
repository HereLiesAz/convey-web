import { ConveyElementBase } from './base.js'
import { lookupProvided, whenContextReady } from './context.js'
import { ConveyViolationError } from './weight.js'

/**
 * The jobs an element can do, per the Conveyance clause `employment.jobs` — the web port of
 * convey's `ConveyJob`. The clause now lists twelve jobs (it adds Receive, where an Act's
 * visible consequence lands); this list still has the original eleven and does not accept
 * `receive`.
 */
export const ConveyJobs = [
  'invite',
  'locate',
  'progress',
  'report',
  'identify',
  'group',
  'separate',
  'warn',
  'confirm',
  'navigate',
  'interrupt',
] as const

export type ConveyJob = (typeof ConveyJobs)[number]

/** True when `value` names one of the jobs. Anything else is not a job and earns no credit. */
export function isConveyJob(value: unknown): value is ConveyJob {
  return typeof value === 'string' && (ConveyJobs as readonly string[]).includes(value)
}

/**
 * Employment — the Conveyance clause `employment.four-jobs`: "Every element does at least four jobs. Elements with fewer get merged;
 * elements with none get deleted." The web port of convey's `ConveyEmploymentRegistry`.
 *
 * This is resourceful minimalism made checkable, the same way `ConveyWeightRegistry` makes
 * hierarchy checkable. Jobs are enumerable (`ConveyJob`) and every declared element names at
 * least the registry's minimum, or is honestly `ambient` instead of padded to fit.
 *
 * `invite`, `progress`, and `interrupt` travel together in spirit for an element that offers
 * an act — see `<convey-offer>`, which already carries all three for you — but registering
 * jobs never infers them: a job the registry credits without the code behind it existing is
 * exactly the failure this rule exists to catch, not a shortcut past declaring it. (Canon now
 * credits jobs a live registry can prove, `employment.derivation`; this port derives none, and
 * no particular job is required.)
 *
 * An element that honestly can't carry the minimum may be declared `ambient` instead —
 * deliberately exempt rather than padded (`employment.ambient`). The per-surface cap on those
 * (`ambientBudget`) is a rule canon has retired (`employment.ambient-budget`); it is still
 * enforced here, as it is in `convey`.
 */
export class ConveyEmploymentRegistry {
  private readonly registry = new Map<unknown, { jobs: ReadonlySet<ConveyJob>; ambient: boolean }>()
  private readonly minimumJobs: number
  readonly ambientBudget: number

  /** Whether an under-employed element or an exhausted ambient budget throws. Settable at runtime. */
  enforce: boolean

  constructor(options: { minimumJobs?: number; ambientBudget?: number; enforce?: boolean } = {}) {
    this.minimumJobs = options.minimumJobs ?? 4
    this.ambientBudget = options.ambientBudget ?? 3
    this.enforce = options.enforce ?? true
  }

  /**
   * See `ConveyWeightRegistry.register()`'s doc for the same caveat: the registration is
   * recorded before validation runs, and a thrown error is *reported*, not propagated, when
   * called from a custom element's `connectedCallback`.
   */
  register(id: unknown, jobs: ReadonlySet<ConveyJob>, ambient = false): void {
    // A name outside `ConveyJobs` is not a job: crediting it would be padding the list with
    // imaginary work, the exact thing this law exists to catch. Only real jobs are recorded.
    const unknown = [...jobs].filter((job) => !isConveyJob(job))
    const real: ReadonlySet<ConveyJob> = unknown.length === 0 ? jobs : new Set([...jobs].filter(isConveyJob))
    this.registry.set(id, { jobs: real, ambient })
    if (!this.enforce) return

    let thrown: unknown
    try {
      this.validate(real, ambient)
    } catch (e) {
      thrown = e
    }
    if (unknown.length > 0) {
      throw new ConveyViolationError(
        `CONVEY EMPLOYMENT VIOLATION: ${unknown.map((u) => JSON.stringify(u)).join(', ')} ` +
          `${unknown.length === 1 ? 'is' : 'are'} not ${unknown.length === 1 ? 'a job' : 'jobs'}. ` +
          `The jobs are ${ConveyJobs.join(', ')}.` +
          (thrown instanceof Error ? `\n${thrown.message}` : ''),
      )
    }
    if (thrown) throw thrown
  }

  unregister(id: unknown): void {
    this.registry.delete(id)
  }

  /** Elements declared job-under-resourced (fewer than the minimum, and not ambient). */
  get underEmployedCount(): number {
    let n = 0
    for (const entry of this.registry.values()) {
      if (!entry.ambient && entry.jobs.size < this.minimumJobs) n++
    }
    return n
  }

  /** Elements declared ambient — deliberately exempt from the minimum. */
  get ambientCount(): number {
    let n = 0
    for (const entry of this.registry.values()) if (entry.ambient) n++
    return n
  }

  private validate(jobs: ReadonlySet<ConveyJob>, ambient: boolean): void {
    if (ambient) {
      if (this.ambientCount > this.ambientBudget) {
        throw new ConveyViolationError(
          `CONVEY EMPLOYMENT VIOLATION: ${this.ambientCount} Ambient elements (budget ${this.ambientBudget}).\n` +
            'Ambient is an exemption, not a default. If most elements need it, the budget is wrong ' +
            'for this surface -- raise it deliberately in the ConveyEmploymentRegistry, don\'t let it drift.',
        )
      }
      return
    }
    if (jobs.size < this.minimumJobs) {
      throw new ConveyViolationError(
        `CONVEY EMPLOYMENT VIOLATION: element declares only ${jobs.size} job(s) (min ${this.minimumJobs}): ${[...jobs].join(', ')}.\n` +
          `Below ${this.minimumJobs} means merge this with its neighbor. Zero means delete it.\n` +
          "If it honestly can't carry the minimum, register with ambient = true instead of padding the list.",
      )
    }
  }

  snapshot(): string {
    return (
      `ConveyEmployment Snapshot:\n` +
      `  Under-employed: ${this.underEmployedCount}  (min ${this.minimumJobs} jobs)\n` +
      `  Ambient:        ${this.ambientCount}  (budget ${this.ambientBudget})`
    )
  }
}

const registryOfElement = new WeakMap<Element, ConveyEmploymentRegistry>()

/** Associates `registry` with `root` so descendant `<convey-employment>` elements can find it. */
export function provideEmploymentRegistry(root: Element, registry: ConveyEmploymentRegistry): void {
  registryOfElement.set(root, registry)
}

/**
 * The nearest ancestor `ConveyEmploymentRegistry` for `el`, walking up through shadow-DOM
 * boundaries, or `undefined` if none was provided. `<convey-system>` provides one, so every
 * `<convey-employment>` inside it shares the surface's ambient budget (the Kotlin original's
 * `ConveySystem` does not, and each unprovided reader there gets its own default instance —
 * a budget no element can ever exhaust). Outside a `<convey-system>`, an unprovided element
 * falls back to a fresh, unshared registry.
 */
export function nearestEmploymentRegistry(el: Element): ConveyEmploymentRegistry | undefined {
  return lookupProvided(registryOfElement, el)
}

/**
 * Framework-free HTML usage:
 * ```html
 * <convey-employment jobs="invite,progress,confirm,interrupt">
 *   <button>Submit</button>
 * </convey-employment>
 *
 * <convey-employment ambient><hr /></convey-employment>
 * ```
 * An autonomous wrapper, the same shape as `<convey-weight>`. Self-registers into the nearest
 * ancestor registry (or a fresh, unshared one — see `nearestEmploymentRegistry`) on
 * `connectedCallback`, unregisters on `disconnectedCallback`.
 */
export class ConveyEmploymentElement extends ConveyElementBase {
  static get observedAttributes(): string[] {
    return ['jobs', 'ambient']
  }

  #registry: ConveyEmploymentRegistry | undefined
  #cancelPending: (() => void) | undefined

  connectedCallback(): void {
    this.#cancelPending = whenContextReady(this, () => {
      this.#registry = nearestEmploymentRegistry(this) ?? new ConveyEmploymentRegistry()
      this.#registerCurrent()
    })
  }

  disconnectedCallback(): void {
    this.#cancelPending?.()
    this.#registry?.unregister(this)
    this.#registry = undefined
  }

  attributeChangedCallback(): void {
    if (this.#registry !== undefined) this.#registerCurrent()
  }

  #jobs(): Set<ConveyJob> {
    const raw = this.getAttribute('jobs')
    if (raw === null) return new Set()
    // Unknown names pass through on purpose: the registry reports them.
    return new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0) as ConveyJob[],
    )
  }

  #registerCurrent(): void {
    this.#registry?.register(this, this.#jobs(), this.hasAttribute('ambient'))
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('convey-employment')) {
  customElements.define('convey-employment', ConveyEmploymentElement)
}
