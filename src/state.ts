import { ConveyGrammar, librarySpec } from './grammar.js'
import type { ConveyMotionLevel } from './tokens/motion.js'

/**
 * The one vocabulary of states every stateful element speaks: the web port of convey's
 * `ConveyState` (`foundation/ConveyState.kt`). An element declares which of these it can be in;
 * motion, labels and tests read the same nine words, in the same order as convey's enum.
 *
 * Nothing here is "disabled". A control that cannot act is `blocked`, which leans toward its
 * gate and refuses when pressed; a control that is working is `yielding`, which deforms in place.
 *
 * - `rest`: waiting, and obviously so. Nothing moves.
 * - `pressed`: under the finger. Squeezes, springs back on release.
 * - `focused`: keyboard or switch focus. A ring breathes out from the element.
 * - `selected`: chosen. The fill morphs to the tone; no second highlight appears.
 * - `blocked`: cannot act yet. Leans toward its gate; never greyed out.
 * - `yielding`: working. Compresses and fills in place; no spinner.
 * - `settled`: done. One spring overshoot, then rest.
 * - `refused`: was pressed while `blocked`, or the work failed. Shakes once and says why, in place.
 * - `residue`: was removed. A flat, recoverable trace remains, with undo in it.
 */
export const ConveyState = {
  Rest: 'rest',
  Pressed: 'pressed',
  Focused: 'focused',
  Selected: 'selected',
  Blocked: 'blocked',
  Yielding: 'yielding',
  Settled: 'settled',
  Refused: 'refused',
  Residue: 'residue',
} as const

export type ConveyState = (typeof ConveyState)[keyof typeof ConveyState]

/** Every state, in convey's declaration order (`ConveyState.entries`). */
export const ConveyStates: readonly ConveyState[] = Object.freeze(Object.values(ConveyState))

/** Whether `value` is one of the nine state words. */
export function isConveyState(value: unknown): value is ConveyState {
  return typeof value === 'string' && (ConveyStates as readonly string[]).includes(value)
}

/** `raw` as a state (case-insensitive, trimmed), or `fallback` when it is not one of the nine. */
export function parseConveyState(raw: string | null | undefined, fallback: ConveyState = ConveyState.Rest): ConveyState {
  const word = raw?.trim().toLowerCase()
  return isConveyState(word) ? word : fallback
}

/** States an element passes through on its own and does not stay in: pressed, refused, settled. */
export function isTransient(state: ConveyState): boolean {
  return state === ConveyState.Pressed || state === ConveyState.Refused || state === ConveyState.Settled
}

/**
 * Whether a press does the element's act (as opposed to refusing, resisting, or being done):
 * rest, focused, selected and pressed. Blocked, yielding, refused, settled and residue do not.
 */
export function acceptsAct(state: ConveyState): boolean {
  return (
    state === ConveyState.Rest ||
    state === ConveyState.Focused ||
    state === ConveyState.Selected ||
    state === ConveyState.Pressed
  )
}

/**
 * The words an element shows in each state (convey's `ConveyLabels`). Labels name the
 * consequence ("Send", never "Continue"), so every state carries its own. An absent or `null`
 * label means "keep showing whatever the element shows at rest".
 */
export interface ConveyLabels {
  readonly rest?: string | null
  readonly selected?: string | null
  readonly blocked?: string | null
  readonly yielding?: string | null
  readonly settled?: string | null
  readonly refused?: string | null
  readonly residue?: string | null
}

const LABEL_KEYS = ['rest', 'selected', 'blocked', 'yielding', 'settled', 'refused', 'residue'] as const

/**
 * The label for `state`, falling back to `rest`. `pressed` and `focused` read as `rest`;
 * `refused` falls back to `blocked` first, then to `rest`. Null when nothing applies.
 */
export function labelForState(labels: ConveyLabels, state: ConveyState): string | null {
  const rest = labels.rest ?? null
  switch (state) {
    case ConveyState.Rest:
    case ConveyState.Pressed:
    case ConveyState.Focused:
      return rest
    case ConveyState.Selected:
      return labels.selected ?? rest
    case ConveyState.Blocked:
      return labels.blocked ?? rest
    case ConveyState.Yielding:
      return labels.yielding ?? rest
    case ConveyState.Settled:
      return labels.settled ?? rest
    case ConveyState.Refused:
      return labels.refused ?? labels.blocked ?? rest
    case ConveyState.Residue:
      return labels.residue ?? rest
  }
}

/**
 * Labels from an attribute's JSON text or an object. Anything that is not an object of strings
 * (bad JSON, arrays, numbers) yields no labels; unknown keys and non-string values are dropped,
 * so a typo cannot make a state say something unintended.
 */
export function parseConveyLabels(raw: string | Record<string, unknown> | null | undefined): ConveyLabels {
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return {}
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const key of LABEL_KEYS) {
    const word = (value as Record<string, unknown>)[key]
    if (typeof word === 'string') out[key] = word
  }
  return out
}

/**
 * The reason an element in `state` says in place: the `blocked` label while `blocked`, the
 * `refused` label (falling back to `blocked`) while `refused`, and null otherwise or when the
 * label is missing or blank. Shared by the field, slider and choice, which all say why the same
 * way (convey's `conveyInPlaceReason`).
 */
export function conveyInPlaceReason(state: ConveyState, labels: ConveyLabels): string | null {
  let text: string | null | undefined
  if (state === ConveyState.Blocked) text = labels.blocked
  else if (state === ConveyState.Refused) text = labels.refused ?? labels.blocked
  else text = null
  return text != null && text.trim() !== '' ? text : null
}

/**
 * The words a screen reader gets for a field's state (convey's `conveyFieldStateDescription`). A
 * supplied label wins; the fallbacks keep an element with no labels from being silent about
 * being locked, working, accepted or refused. Null at rest, where nothing needs saying.
 */
export function conveyStateDescription(state: ConveyState, labels: ConveyLabels): string | null {
  const given = (text: string | null | undefined): string | null => (text != null && text.trim() !== '' ? text : null)
  switch (state) {
    case ConveyState.Blocked:
      return conveyInPlaceReason(state, labels) ?? 'locked'
    case ConveyState.Refused:
      return conveyInPlaceReason(state, labels) ?? 'refused'
    case ConveyState.Yielding:
      return given(labels.yielding) ?? 'checking'
    case ConveyState.Settled:
      return given(labels.settled) ?? 'accepted'
    default:
      return null
  }
}

/** What a submit does in a state: `submit`, `refuse` (blocked) or `ignore` (already working). */
export type ConveyFieldSubmit = 'submit' | 'refuse' | 'ignore'

/** Convey's `conveyFieldSubmit`: a blocked element refuses, a yielding one ignores, the rest submit. */
export function conveyFieldSubmit(state: ConveyState): ConveyFieldSubmit {
  if (state === ConveyState.Blocked) return 'refuse'
  if (state === ConveyState.Yielding) return 'ignore'
  return 'submit'
}

/** The duration of this grammar's `refuse` motion in milliseconds. A snap is 0; a spring, 260. */
export function refuseMillis(grammar: ConveyGrammar): number {
  const spec = librarySpec(grammar, 'refuse')
  if (spec.kind === 'tween') return spec.durationMillis
  if (spec.kind === 'snap') return 0
  return REFUSE_FALLBACK_MS
}

/** The period of this grammar's `yield` motion in milliseconds. A snap falls back to the library's 1100. */
export function yieldPeriodMillis(grammar: ConveyGrammar): number {
  const spec = librarySpec(grammar, 'yield')
  return spec.kind === 'tween' ? Math.max(1, spec.durationMillis) : YIELD_FALLBACK_MS
}

/** The motion ceiling a `yield` loop driven by this grammar gets: a snap `yield` may not loop. */
export function yieldMaxMotion(grammar: ConveyGrammar): ConveyMotionLevel {
  return librarySpec(grammar, 'yield').kind === 'snap' ? 'rest' : 'full'
}

const REFUSE_FALLBACK_MS = 260
const YIELD_FALLBACK_MS = 1100

/** How long `settled` shows before the controller returns to rest, in milliseconds. */
export const SETTLE_MILLIS = 500

/**
 * Drives the transient parts of the state vocabulary so an app does not hand-write the timers
 * (convey's `ConveyStateController`). It owns one `state` and three moves; the two async ones
 * return promises, and `cancel()` stops a pending one where it is.
 *
 * - `refuse()`: show `refused` for the grammar's `refuse` duration, then return to where the
 *   element was (`blocked` if it was already refused).
 * - `yieldWhile(work)`: show `yielding` while the work runs, then `settled` for the settle time
 *   and back to `rest` on success, or refuse on failure.
 *
 * ```ts
 * const send = new ConveyStateController()
 * send.onChange((state) => (field.state = state))
 * await send.yieldWhile(async () => (await api.send()).ok)
 * ```
 */
export class ConveyStateController {
  #state: ConveyState
  #generation = 0
  readonly #listeners = new Set<(state: ConveyState) => void>()
  readonly refuseMillis: number
  readonly settleMillis: number

  constructor(initial: ConveyState = ConveyState.Rest, refuseMs = REFUSE_FALLBACK_MS, settleMs = SETTLE_MILLIS) {
    this.#state = initial
    this.refuseMillis = refuseMs
    this.settleMillis = settleMs
  }

  /** A controller whose refuse duration is `grammar`'s `refuse` meaning (convey's `rememberConveyStateController`). */
  static forGrammar(grammar: ConveyGrammar, initial: ConveyState = ConveyState.Rest): ConveyStateController {
    return new ConveyStateController(initial, refuseMillis(grammar))
  }

  get state(): ConveyState {
    return this.#state
  }

  /** Sets `state` directly: for the states the caller owns (selected, blocked, residue). */
  set(next: ConveyState): void {
    this.#write(next)
  }

  /** Calls `listener` with each new state. Returns the unsubscribe function. */
  onChange(listener: (state: ConveyState) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Stops any pending `refuse`/`yieldWhile` where it is: the state is left as it is now. */
  cancel(): void {
    this.#generation++
  }

  /**
   * Shows `refused`, then `returnTo` (default: where it was, or `blocked` if it was already
   * refused). Resolves when it has returned, or at once when cancelled.
   */
  async refuse(returnTo: ConveyState = this.#state === ConveyState.Refused ? ConveyState.Blocked : this.#state): Promise<void> {
    const mine = ++this.#generation
    this.#write(ConveyState.Refused)
    if (!(await this.#wait(this.refuseMillis, mine))) return
    this.#write(returnTo)
  }

  /**
   * Runs `work` as `yielding`. A `true` result settles then rests; `false` refuses (ending at
   * `failedTo`). A throw counts as `false`. Resolves with the result; a cancelled run resolves
   * with whatever `work` returned and leaves the state alone.
   */
  async yieldWhile(work: () => Promise<boolean> | boolean, failedTo: ConveyState = ConveyState.Rest): Promise<boolean> {
    const mine = ++this.#generation
    this.#write(ConveyState.Yielding)
    let ok: boolean
    try {
      ok = await work()
    } catch {
      ok = false
    }
    if (mine !== this.#generation) return ok
    if (ok) {
      this.#write(ConveyState.Settled)
      if (!(await this.#wait(this.settleMillis, mine))) return ok
      this.#write(ConveyState.Rest)
    } else {
      this.#write(ConveyState.Refused)
      if (!(await this.#wait(this.refuseMillis, mine))) return ok
      this.#write(failedTo)
    }
    return ok
  }

  #write(next: ConveyState): void {
    if (next === this.#state) return
    this.#state = next
    for (const listener of [...this.#listeners]) listener(next)
  }

  /** Waits `ms`; false when cancelled (or superseded by a newer move) meanwhile. */
  async #wait(ms: number, generation: number): Promise<boolean> {
    await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)))
    return generation === this.#generation
  }
}
