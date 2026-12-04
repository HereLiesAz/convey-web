import { ConveyGate } from './escort.js'
import { ConveyViolationError, demoteConveyWeight, isConveyWeight, type ConveyWeight } from './weight.js'

/**
 * Something a person can do — the web port of `conveyance-core`'s `Act` (`Act.kt`,
 * `Consequence.kt`, `Gate.kt`, `Grammar.kt`, `Weight.kt`, `Reversal.kt`, `Place.kt`,
 * `ActEmphasis.kt` in the Conveyance repository). An act is not a button: it carries its own
 * consequence (what visibly changes, and where), its own conditions (gates, each with an
 * address) and, where reality permits, its own reversal. Everything else is derived from those
 * facts, so a binding never asks the developer to type an answer the model already knows
 * (`foundation.derive`):
 *
 * - `verb` and `signature` from the consequence (`grammar.verbs`), and from the verb the
 *   meaning in this library's motion grammar, where it has one (`meaning`);
 * - `reversible` from the inverse and the consequence class;
 * - `weight` — canon's weight, the *inertia* of the motion (`weight.inertia`), from the
 *   consequence, the scope and reversibility. Not this library's `ConveyWeight`, which is the
 *   emphasis outline and is the act's `emphasis` here;
 * - `blockingGate()` / `escortTarget()` — the first unmet gate and its address (`gate.address`);
 * - `reversalWindowMillis(act)` — how long a destruction stays recoverable
 *   (`behavior.ghost-window`).
 *
 * `crossesNetwork`: whether the act is only complete once a remote party has it (default `true`
 * for `send`, `false` otherwise; every factory takes it as an option), core's `Act.crossesNetwork`
 * since conveyance-core 0.5.6. `<convey-tether>` reads it.
 *
 * There is no public constructor. Acts are made through the factories, each taking what its
 * verb needs and nothing else: `reveal`, `enter`, `create`, `destroy`, `destroyIrreversibly`,
 * `alter`, `send` — the same names and the same invariants as core's:
 *
 * - `destroy` requires an `inverse` (`reversibility.inverse`). Leaving it out is a TypeScript
 *   compile error, and so is passing an inverse that is not a `create` or `alter`; at runtime
 *   (for untyped callers) a missing inverse, an inverse of the wrong kind, or an inverse of a
 *   different subject throws `ConveyViolationError`. A destruction that genuinely has no
 *   inverse is declared through `destroyIrreversibly` (`reversibility.irreversible-opt-out`).
 * - `create`'s optional inverse must be a `destroy` of the same subject.
 * - `enter` takes a `ConveyPlace` made with `ConveyPlace.from`; a root place is not entered.
 * - every id, subject and element address is non-blank; a gate has an address.
 *
 * Not ported: core's `perform`/`engage()`/`ActState`. On the web the caller owns the act's
 * work and the phase an offer shows (`<convey-offer phase>`), as it always has.
 *
 * ```ts
 * const restore = ConveyAct.create({ id: 'message.restore', subject: 'message.41', into: 'inbox' })
 * const remove = ConveyAct.destroy({
 *   id: 'message.delete', subject: 'message.41', target: 'inbox', inverse: restore,
 * })
 * remove.verb      // 'destroy'
 * remove.weight    // 'heavy'
 * reversalWindowMillis(remove) // 10000 (item scope)
 * ```
 */

/** How much of the person's world an act touches. A fact about the domain, not a style. */
export type ConveyActScope = 'detail' | 'item' | 'collection' | 'everything'

/** Core's `ActEmphasis` — the same five levels as this library's `ConveyWeight`. */
export type ConveyActEmphasis = ConveyWeight

/**
 * What visibly changes when an act completes, and where. `target` is the element that
 * changes — an address, the same string a `<convey-gate-location identity>` or a
 * `<convey-origin key>` would carry.
 */
export type ConveyConsequence = ConveyConsequences[keyof ConveyConsequences]

/** Each consequence class by its `kind`. */
export interface ConveyConsequences {
  readonly reveal: { readonly kind: 'reveal'; readonly target: string }
  readonly enter: { readonly kind: 'enter'; readonly place: ConveyPlace; readonly target: string }
  readonly create: { readonly kind: 'create'; readonly subject: string; readonly into: string; readonly target: string }
  readonly destroy: { readonly kind: 'destroy'; readonly subject: string; readonly target: string }
  readonly alter: {
    readonly kind: 'alter'
    readonly subject: string
    readonly property: string
    readonly target: string
  }
  readonly send: { readonly kind: 'send'; readonly subject: string; readonly to: string; readonly target: string }
}

/** The six consequence classes. */
export type ConveyConsequenceKind = ConveyConsequence['kind']

/** The nine verbs of the consequence grammar: one per consequence class, plus return, refuse and yield. */
export type ConveyActVerb = 'reveal' | 'enter' | 'return' | 'create' | 'destroy' | 'alter' | 'send' | 'refuse' | 'yield'

/** Where a motion begins or ends, resolved to real bounds by a binding. */
export type ConveyActAnchor =
  | 'touchpoint'
  | 'engaged'
  | 'origin'
  | 'collection'
  | 'destination'
  | 'gate'
  | 'place'
  | 'in-place'

/** One verb's motion, described structurally: relationships, not timings (`grammar.signature-structural`). */
export interface ConveyActSignature {
  readonly verb: ConveyActVerb
  readonly from: ConveyActAnchor
  readonly to: ConveyActAnchor
  /** Something crosses space. */
  readonly translates: boolean
  /** One identity becomes another — the continuity morph. */
  readonly morphs: boolean
  /** The engaged element distorts while remaining itself. */
  readonly deforms: boolean
  /** A recoverable residue is left behind. */
  readonly leavesResidue: boolean
  /** Neighbours move to make room, or close it. */
  readonly displaces: boolean
}

/** Canon's weight: the inertia of an act's motion (`weight.inertia`). Derived, never chosen. */
export type ConveyActWeight = 'light' | 'medium' | 'heavy'

const SCOPES: readonly ConveyActScope[] = ['detail', 'item', 'collection', 'everything']
const WEIGHTS: readonly ConveyActWeight[] = ['light', 'medium', 'heavy']

function sig(
  verb: ConveyActVerb,
  from: ConveyActAnchor,
  to: ConveyActAnchor,
  translates: boolean,
  morphs: boolean,
  deforms: boolean,
  leavesResidue: boolean,
  displaces: boolean,
): ConveyActSignature {
  return Object.freeze({ verb, from, to, translates, morphs, deforms, leavesResidue, displaces })
}

/** Core's `Grammar` table, one signature per verb. Not extensible. */
export const ConveyActSignatures: Readonly<Record<ConveyActVerb, ConveyActSignature>> = Object.freeze({
  reveal: sig('reveal', 'touchpoint', 'in-place', false, false, false, false, true),
  enter: sig('enter', 'origin', 'place', true, true, false, false, false),
  return: sig('return', 'place', 'origin', true, true, false, false, false),
  create: sig('create', 'origin', 'collection', true, false, false, false, true),
  destroy: sig('destroy', 'in-place', 'in-place', false, false, false, true, true),
  alter: sig('alter', 'in-place', 'in-place', false, false, false, false, false),
  send: sig('send', 'origin', 'destination', true, false, false, false, false),
  refuse: sig('refuse', 'engaged', 'gate', true, false, true, false, false),
  yield: sig('yield', 'engaged', 'engaged', false, false, true, false, false),
})

/**
 * The verb → meaning bridge into this library's `ConveyGrammar` vocabulary. Only verbs whose
 * meaning the default grammar already states are mapped; the rest are `undefined`, not
 * approximated, because a borrowed signature is a false statement in the language
 * (`grammar.exclusivity`):
 *
 * - `reveal` → `'reveal'`, `enter` and `return` → `'navigate'`.
 * - `create`, `destroy`, `alter`, `send`: no meaning in the default grammar describes them
 *   (`'dismiss'` is an exit that earned itself, not a destruction leaving a residue; `'morph'` is
 *   one identity becoming another, which `alter`'s signature says does not happen).
 * - `refuse` → `'refuse'`, `yield` → `'yield'`: the default grammar declares both, as `convey`'s
 *   (Kotlin) does (`'load'` is a different meaning and is not used for `yield`).
 */
export const ConveyActMeanings: Readonly<Record<ConveyActVerb, string | undefined>> = Object.freeze({
  reveal: 'reveal',
  enter: 'navigate',
  return: 'navigate',
  create: undefined,
  destroy: undefined,
  alter: undefined,
  send: undefined,
  refuse: 'refuse',
  yield: 'yield',
})

/** The verb a consequence speaks. Every consequence class has exactly one. */
export function verbOf(consequence: ConveyConsequence): ConveyActVerb {
  return consequence.kind
}

/** The structural signature for `verb`. */
export function signatureOf(verb: ConveyActVerb): ConveyActSignature {
  return ConveyActSignatures[verb]
}

/** `signature` with traversal removed and endpoints kept, for reduced motion (`grammar.reduced`). */
export function reducedSignature(signature: ConveyActSignature): ConveyActSignature {
  return Object.freeze({ ...signature, translates: false })
}

/** The meaning in this library's grammar vocabulary for `verb`, or `undefined` when it has none. */
export function meaningOf(verb: ConveyActVerb): string | undefined {
  return ConveyActMeanings[verb]
}

/** The floor weight for a consequence class, before scope or reversibility. */
export function baseWeightOf(consequence: ConveyConsequence): ConveyActWeight {
  switch (consequence.kind) {
    case 'reveal':
    case 'alter':
      return 'light'
    case 'create':
    case 'send':
      return 'medium'
    case 'enter':
    case 'destroy':
      return 'heavy'
  }
}

/**
 * Core's `Weight.of`: the class sets the base, a collection is one step heavier, everything is
 * heavy, and reversibility lightens by at most one step and never below the base.
 */
export function actWeightOf(consequence: ConveyConsequence, scope: ConveyActScope, reversible: boolean): ConveyActWeight {
  const base = WEIGHTS.indexOf(baseWeightOf(consequence))
  const scoped =
    scope === 'everything' ? WEIGHTS.length - 1 : scope === 'collection' ? Math.min(base + 1, WEIGHTS.length - 1) : base
  const weight = reversible ? Math.max(scoped - 1, base) : scoped
  return WEIGHTS[weight]!
}

/**
 * Core's `ActEmphasis.resolve`: zero or one Heroic claim leaves the declaration as it is; two or
 * more demote every level one rung (`emphasis.hero-of-the-hill`). `ConveyWeightRegistry` applies
 * the same ladder to what is placed on screen.
 */
export function resolveActEmphasis(declared: ConveyActEmphasis, heroicClaims: number): ConveyActEmphasis {
  return heroicClaims >= 2 ? demoteConveyWeight(declared) : declared
}

function requireText(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ConveyViolationError(`${what} must be a non-blank string; got ${JSON.stringify(value)}.`)
  }
  return value
}

/**
 * Somewhere a person can be — core's `Place`. `from` names the element it grows out of and
 * returns toward (`continuity.antecedent`); `root` names a genuine beginning, which is never
 * entered (`place.from-or-root`).
 */
export class ConveyPlace {
  readonly id: string
  /** The element this place grows out of, or `null` for a root. */
  readonly origin: string | null
  readonly subject: string | null

  private constructor(id: string, origin: string | null, subject: string | null) {
    this.id = id
    this.origin = origin
    this.subject = subject
  }

  get isRoot(): boolean {
    return this.origin === null
  }

  /** A place reached from `origin`, which becomes its antecedent. */
  static from(id: string, origin: string, subject?: string): ConveyPlace {
    return new ConveyPlace(
      requireText(id, 'A place id'),
      requireText(origin, `Place "${id}"'s origin`),
      subject === undefined ? null : requireText(subject, `Place "${id}"'s subject`),
    )
  }

  /** A genuine entry point with no visual antecedent. */
  static root(id: string): ConveyPlace {
    return new ConveyPlace(requireText(id, 'A place id'), null, null)
  }
}

/**
 * A condition standing between a person and an act, and an address — core's `Gate(id, livesAt,
 * condition)`. It is a `ConveyGate` whose `identity` is `livesAt`, so `<convey-escorted>`,
 * `<convey-offer>`'s `gate` and `ConveyEscortRegistry.escortTo` take it as they are: the escort
 * goes to the `<convey-gate-location identity>` equal to `livesAt`.
 *
 * A condition that throws is unmet, not an error (core's `Gate.satisfied`): a world that cannot
 * be read is not ready, and the person is escorted to `livesAt` instead.
 */
export class ConveyActGate extends ConveyGate {
  readonly id: string

  constructor(id: string, livesAt: string, condition: () => boolean) {
    requireText(id, 'A gate id')
    requireText(livesAt, `Gate "${id}"'s livesAt`)
    if (typeof condition !== 'function') throw new ConveyViolationError(`Gate "${id}" needs a condition function.`)
    super(livesAt, () => {
      try {
        return Boolean(condition())
      } catch {
        return false
      }
    })
    this.id = id
  }

  /** Where the condition can be resolved: the escort target. */
  get livesAt(): string {
    return this.identity
  }

  /** Whether the world currently meets this condition. */
  get satisfied(): boolean {
    return this.isSatisfied()
  }
}

type ConsequenceOf<K extends ConveyConsequenceKind> = ConveyConsequences[K]

/** What every factory accepts besides its consequence. */
interface ActOptions {
  readonly id: string
  readonly requires?: readonly ConveyActGate[]
  readonly emphasis?: ConveyActEmphasis
  /**
   * Whether completing the act crosses the network: its consequence is only true once a remote
   * party has it. Default: `true` for `send`, `false` for every other verb, as core's
   * `Act.crossesNetwork` (conveyance-core 0.5.6). `<convey-tether>` is what reads it.
   */
  readonly crossesNetwork?: boolean
}

export class ConveyAct<out K extends ConveyConsequenceKind = ConveyConsequenceKind> {
  /** Nominal: an object literal of the same shape is not an act. */
  readonly #act = true
  readonly id: string
  readonly consequence: ConsequenceOf<K>
  readonly scope: ConveyActScope
  readonly requires: readonly ConveyActGate[]
  /** The act that undoes this one, when one exists in the world being modelled. */
  readonly inverse: ConveyAct | null
  /** Semantic expressive importance. Default `'supporting'`, as in core. */
  readonly emphasis: ConveyActEmphasis
  /**
   * True when completing the act needs the network (a remote party must receive it): declared
   * with the factories' `crossesNetwork` option, defaulting to `true` for a `send` and `false`
   * otherwise, as core's `Act.crossesNetwork` (conveyance-core 0.5.6). `<convey-tether>` reads
   * it: it holds a network act that is accepted while offline.
   */
  readonly crossesNetwork: boolean

  private constructor(
    id: string,
    consequence: ConsequenceOf<K>,
    scope: ConveyActScope,
    options: ActOptions,
    inverse: ConveyAct | null,
  ) {
    this.id = requireText(id, 'An act id')
    if (!SCOPES.includes(scope)) throw new ConveyViolationError(`Act "${id}": "${String(scope)}" is not a scope.`)
    const emphasis = options.emphasis ?? 'supporting'
    if (!isConveyWeight(emphasis)) {
      throw new ConveyViolationError(`Act "${id}": "${String(emphasis)}" is not an emphasis level.`)
    }
    const requires = [...(options.requires ?? [])]
    for (const gate of requires) {
      if (!(gate instanceof ConveyActGate)) {
        throw new ConveyViolationError(`Act "${id}": every gate in requires must be a ConveyActGate, with an address.`)
      }
    }
    if (inverse !== null && !ConveyAct.isAct(inverse)) {
      throw new ConveyViolationError(`Act "${id}": its inverse must be a ConveyAct.`)
    }
    this.consequence = Object.freeze(consequence) as ConsequenceOf<K>
    this.scope = scope
    this.requires = Object.freeze(requires)
    this.inverse = inverse
    this.emphasis = emphasis
    const crosses = options.crossesNetwork
    if (crosses !== undefined && typeof crosses !== 'boolean') {
      throw new ConveyViolationError(`Act "${id}": crossesNetwork must be a boolean.`)
    }
    this.crossesNetwork = crosses ?? consequence.kind === 'send'
  }

  /** True when `value` is an act made by one of the factories. */
  static isAct(value: unknown): value is ConveyAct {
    return typeof value === 'object' && value !== null && #act in value
  }

  /** Which verb this act speaks. */
  get verb(): ConveyActVerb {
    return verbOf(this.consequence)
  }

  /** The consequence-motion signature this act produces. */
  get signature(): ConveyActSignature {
    return signatureOf(this.verb)
  }

  /** The meaning in this library's grammar vocabulary, or `undefined` when it has none (see `ConveyActMeanings`). */
  get meaning(): string | undefined {
    return meaningOf(this.verb)
  }

  /** True when it has an inverse, or is an enter (the binding renders return) or a reveal. */
  get reversible(): boolean {
    return this.inverse !== null || this.consequence.kind === 'enter' || this.consequence.kind === 'reveal'
  }

  /** Canon's weight: the inertia of this act's motion. Not its emphasis. */
  get weight(): ConveyActWeight {
    return actWeightOf(this.consequence, this.scope, this.reversible)
  }

  /** The first unmet gate, or `null` when the world is ready. */
  blockingGate(): ConveyActGate | null {
    return this.requires.find((gate) => !gate.satisfied) ?? null
  }

  /** Where a blocked act escorts the person: the blocking gate's `livesAt`, or `null` when ready. */
  escortTarget(): string | null {
    return this.blockingGate()?.livesAt ?? null
  }

  toString(): string {
    return `ConveyAct(${this.id}, ${this.verb}, ${this.weight}, ${this.emphasis})`
  }

  /** More of what is already here becomes visible. Detail scope. */
  static reveal(
    options: ActOptions & { readonly target: string; readonly inverse?: ConveyAct | null },
  ): ConveyAct<'reveal'> {
    const target = requireText(options?.target, `Act "${options?.id}"'s target`)
    return new ConveyAct(options.id, { kind: 'reveal', target }, 'detail', options, options.inverse ?? null)
  }

  /** The person goes somewhere, and the place already knows the element that becomes it. Item scope. */
  static enter(options: ActOptions & { readonly place: ConveyPlace }): ConveyAct<'enter'> {
    const place = options?.place
    if (!(place instanceof ConveyPlace)) {
      throw new ConveyViolationError(`Act "${options?.id}" enters a ConveyPlace; make one with ConveyPlace.from.`)
    }
    if (place.isRoot) {
      throw new ConveyViolationError(`A root place is not entered; it is where a person begins ("${place.id}").`)
    }
    return new ConveyAct(options.id, { kind: 'enter', place, target: place.origin! }, 'item', options, null)
  }

  /**
   * A new subject exists, in a named collection. `inverse`, when the world can take the
   * creation back, must be a `destroy` of the same subject.
   */
  static create(
    options: ActOptions & {
      readonly subject: string
      readonly into: string
      readonly scope?: ConveyActScope
      readonly inverse?: ConveyAct<'destroy'> | null
    },
  ): ConveyAct<'create'> {
    const subject = requireText(options?.subject, `Act "${options?.id}"'s subject`)
    const into = requireText(options.into, `Act "${options.id}"'s collection (into)`)
    const inverse = options.inverse ?? null
    if (inverse !== null) {
      const undoes = ConveyAct.isAct(inverse) ? inverse.consequence : undefined
      if (undoes?.kind !== 'destroy' || undoes.subject !== subject) {
        throw new ConveyViolationError(
          `The inverse of creating ${subject} must destroy ${subject}; ` +
            `${describe(inverse)}.`,
        )
      }
    }
    return new ConveyAct(options.id, { kind: 'create', subject, into, target: into }, options.scope ?? 'item', options, inverse)
  }

  /**
   * A subject ceases, and can be brought back. `inverse` is required: a `create` or `alter` of
   * the same subject. When reality truly provides no inverse, use `destroyIrreversibly`.
   */
  static destroy(
    options: ActOptions & {
      readonly subject: string
      readonly target: string
      readonly inverse: ConveyAct<'create' | 'alter'>
      readonly scope?: ConveyActScope
    },
  ): ConveyAct<'destroy'> {
    const subject = requireText(options?.subject, `Act "${options?.id}"'s subject`)
    const target = requireText(options.target, `Act "${options.id}"'s target`)
    const inverse: unknown = options.inverse
    if (inverse === undefined || inverse === null) {
      throw new ConveyViolationError(
        `Act "${options.id}" destroys ${subject} without an inverse. Pass the create or alter that brings ` +
          'it back, or declare it with ConveyAct.destroyIrreversibly if reality provides none.',
      )
    }
    const restores = ConveyAct.isAct(inverse) ? inverse.consequence : undefined
    if (restores?.kind !== 'create' && restores?.kind !== 'alter') {
      throw new ConveyViolationError(
        `The inverse of destroying ${subject} must bring it back (create) or restore what changed (alter); ` +
          `${describe(inverse)}.`,
      )
    }
    if (restores.subject !== subject) {
      throw new ConveyViolationError(
        `The inverse of destroying ${subject} must act on ${subject}; ${(inverse as ConveyAct).id} acts on ${restores.subject}.`,
      )
    }
    return new ConveyAct(
      options.id,
      { kind: 'destroy', subject, target },
      options.scope ?? 'item',
      options,
      inverse as ConveyAct,
    )
  }

  /**
   * The named opt-out from reversible destruction: the world offers no inverse (a legal
   * submission, a remote side effect). Its reversal window is 0 — there is nothing to recover.
   */
  static destroyIrreversibly(
    options: ActOptions & { readonly subject: string; readonly target: string; readonly scope?: ConveyActScope },
  ): ConveyAct<'destroy'> {
    const subject = requireText(options?.subject, `Act "${options?.id}"'s subject`)
    const target = requireText(options.target, `Act "${options.id}"'s target`)
    return new ConveyAct(options.id, { kind: 'destroy', subject, target }, options.scope ?? 'item', options, null)
  }

  /** A subject changes in place; only the changed property moves. Detail scope by default. */
  static alter(
    options: ActOptions & {
      readonly subject: string
      readonly property: string
      readonly target: string
      readonly scope?: ConveyActScope
      readonly inverse?: ConveyAct | null
    },
  ): ConveyAct<'alter'> {
    const subject = requireText(options?.subject, `Act "${options?.id}"'s subject`)
    const property = requireText(options.property, `Act "${options.id}"'s property`)
    const target = requireText(options.target, `Act "${options.id}"'s target`)
    return new ConveyAct(
      options.id,
      { kind: 'alter', subject, property, target },
      options.scope ?? 'detail',
      options,
      options.inverse ?? null,
    )
  }

  /** A subject leaves the person's control, toward something they can see. */
  static send(
    options: ActOptions & {
      readonly subject: string
      readonly to: string
      readonly scope?: ConveyActScope
      readonly inverse?: ConveyAct | null
    },
  ): ConveyAct<'send'> {
    const subject = requireText(options?.subject, `Act "${options?.id}"'s subject`)
    const to = requireText(options.to, `Act "${options.id}"'s destination (to)`)
    return new ConveyAct(options.id, { kind: 'send', subject, to, target: to }, options.scope ?? 'item', options, options.inverse ?? null)
  }
}

function describe(value: unknown): string {
  if (!ConveyAct.isAct(value)) return `${JSON.stringify(value) ?? String(value)} is not a ConveyAct`
  const c = value.consequence
  return `${value.id} is a ${c.kind}${'subject' in c ? ` of ${c.subject}` : ''}`
}

/** How long a reversible destruction stays recoverable, per scope, in milliseconds. */
export interface ConveyReversalWindows {
  readonly detail: number
  readonly item: number
  readonly collection: number
  readonly everything: number
}

/** Core's `Reversal.Windows.Default`: 4 s, 10 s, 30 s, 60 s. Judgement, not measurement. */
export const defaultReversalWindows: ConveyReversalWindows = Object.freeze({
  detail: 4_000,
  item: 10_000,
  collection: 30_000,
  everything: 60_000,
})

/**
 * Core's `Reversal.windowMillis(act)`: the window for a destruction, from its scope; 0 for one
 * with no inverse (nothing to hold open). Throws for an act that is not a destruction, and for
 * `windows` that are not positive and strictly increasing with scope.
 */
export function reversalWindowMillis(act: ConveyAct, windows: ConveyReversalWindows = defaultReversalWindows): number {
  if (act.consequence.kind !== 'destroy') {
    throw new ConveyViolationError(`Only a destruction leaves a residue: ${act.id} is a ${act.verb}.`)
  }
  const { detail, item, collection, everything } = windows
  if (!(detail > 0 && detail < item && item < collection && collection < everything)) {
    throw new ConveyViolationError(
      `Reversal windows must be positive and longer for a larger scope: ${JSON.stringify(windows)}.`,
    )
  }
  return act.inverse === null ? 0 : windows[act.scope]
}
