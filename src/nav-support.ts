import type { ConveyShapeToken } from './tokens/shape.js'

/**
 * What the navigation elements (tabs, rail, fab, morph control) share. Internal: not exported from the
 * package entry point.
 */

/** A CSS length from an attribute: a bare number is px; a length with a unit is used as written; anything else is `fallback`. */
export function conveyLength(raw: string | null | undefined, fallback: string): string {
  const t = raw?.trim() ?? ''
  if (/^\d*\.?\d+$/.test(t)) return `${t}px`
  if (/^\d*\.?\d+(px|rem|em|vw|vh|%)$/.test(t)) return t
  return fallback
}

/**
 * `shape` with a percentage radius made a share of `size` (a CSS length: the control's short side), not of each
 * axis. Compose's `RoundedCornerShape(percent = 35)` is 35 % of the shorter side, so a wide control gets round
 * ends; CSS `35%` is 35 % of the width and of the height, which on a wide box is an ellipse. Any other shape is
 * returned as it is.
 */
export function conveyShortSideShape(shape: ConveyShapeToken, size: string): ConveyShapeToken {
  const match = /^(\d*\.?\d+)%$/.exec(shape.borderRadius?.trim() ?? '')
  if (match === null) return shape
  return { ...shape, borderRadius: `calc(${size} * ${Number(match[1]) / 100})` }
}
