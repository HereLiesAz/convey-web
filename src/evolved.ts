import { ConveyState, type ConveyLabels } from './state.js'

/**
 * What the five "evolved" elements (chip, switch, card, badge, avatar) share. Internal: not exported
 * from the package entry point. Convey's `evolvedStateLabel` and the small drawn glyphs.
 */

/**
 * The words `labels` holds for `state`, for the states whose label is a reason or an outcome: `blocked`,
 * `refused` (falling back to `blocked`), `yielding`, `settled` and `residue`. Null for the rest, and when the
 * words are missing or blank. Unlike `labelForState` it never falls back to `rest`: a reason is either said
 * or it is not (convey's `evolvedStateLabel`).
 */
export function evolvedStateLabel(state: ConveyState, labels: ConveyLabels): string | null {
  let text: string | null | undefined
  switch (state) {
    case ConveyState.Blocked:
      text = labels.blocked
      break
    case ConveyState.Refused:
      text = labels.refused ?? labels.blocked
      break
    case ConveyState.Yielding:
      text = labels.yielding
      break
    case ConveyState.Settled:
      text = labels.settled
      break
    case ConveyState.Residue:
      text = labels.residue
      break
    default:
      text = null
  }
  return text != null && text.trim() !== '' ? text : null
}

/** The line a card opens while `blocked` or `refused`: the reason it cannot act (convey's `cardGateText`). */
export function evolvedGateText(state: ConveyState, labels: ConveyLabels): string | null {
  return state === ConveyState.Blocked || state === ConveyState.Refused ? evolvedStateLabel(state, labels) : null
}

/** The side of a chip's tick or lock: the small icon plus 2 (convey's `IconSmall + 2.dp`). */
export const EVOLVED_GLYPH_SIZE = 'calc(1rem + 2px)'

const GLYPH_OPEN = `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false">`

/** The tick a selected chip grows (convey's `EvolvedGlyphKind.Check`), drawn in `currentColor`. */
export const EVOLVED_CHECK_GLYPH = `${GLYPH_OPEN}<path d="M3.78 9.36L7.56 12.96L14.22 5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`

/** The lock a blocked chip shows (convey's `EvolvedGlyphKind.Lock`), drawn in `currentColor`. */
export const EVOLVED_LOCK_GLYPH = `${GLYPH_OPEN}<rect x="3.6" y="8.28" width="10.8" height="7.2" rx="1.44" fill="currentColor"/><path d="M5.76 6.12A3.24 3.6 0 0 1 12.24 6.12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`

/**
 * Hides `el` from assistive technology and the tab order and shows it again: what a collapsed or closed part
 * of an element is while another takes its place. `inert` carries both.
 */
export function setInert(el: Element, inert: boolean): void {
  el.toggleAttribute('inert', inert)
}
