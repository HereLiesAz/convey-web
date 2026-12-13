/**
 * Shape vocabulary for the Conveyance system — the web port of convey's `ConveyShape`.
 *
 * Shape is not decoration. Shape is a signal.
 *
 * The Manifesto says: "Use varied corner radii and forms to direct focus without literal
 * arrows." This is the implementation of that principle as CSS tokens.
 *
 * Hierarchy of shape signals (most to least interactive-seeming):
 *   Circle (50%) > Squircle (35%) > ExtraLarge (28px) > Large (16px) > Medium (12px)
 *   > Small (8px) > None (0px) > Cut (mechanical)
 *
 * A circle invites touch more than a rounded rectangle.
 * A rounded rectangle invites touch more than a sharp rectangle.
 * A cut corner signals precision and structure over warmth.
 *
 * Use these as semantic tokens, not as numeric radius preferences. "I want 14px radius"
 * is not a design decision. "This element should feel approachable but not primary" —
 * that's a design decision. The answer might be Medium.
 *
 * `radius` values port `RoundedCornerShape`'s px values 1:1 (Compose's dp is already a
 * density-independent px). `Cut`/`CutSmall` port `CutCornerShape` as a `clip-path`
 * polygon, since CSS `border-radius` cannot express a chamfered corner.
 */

export interface ConveyShapeToken {
  readonly name: string
  /** A valid CSS `border-radius` value, or `undefined` when `clipPath` is used instead. */
  readonly borderRadius?: string
  /** A valid CSS `clip-path` value, for shapes `border-radius` cannot express (chamfers). */
  readonly clipPath?: string
}

function rounded(name: string, borderRadius: string): ConveyShapeToken {
  return { name, borderRadius }
}

/** A 45° chamfer of `size` on every corner, as a CSS `clip-path: polygon(...)`. */
function cutCorners(name: string, size: string): ConveyShapeToken {
  return {
    name,
    clipPath: `polygon(${size} 0, calc(100% - ${size}) 0, 100% ${size}, 100% calc(100% - ${size}), calc(100% - ${size}) 100%, ${size} 100%, 0 calc(100% - ${size}), 0 ${size})`,
  }
}

export const ConveyShape = {
  /**
   * 50% radius.
   * Maximum interactivity signal. "Touch me."
   * Use for: FABs, icon buttons, avatar indicators, the single most touchable element.
   * Do not use for anything that is not strongly interactive.
   */
  Circle: rounded('Circle', '50%'),

  /**
   * Fully rounded ends: a 999px radius, which CSS clamps to half the shorter side.
   * `Circle`'s 50% is a percentage of each axis, so on a box that is not square it draws an
   * ellipse; a pill (segmented control, navigation indicator, chip) needs this instead. Not part
   * of `shapeScale`: it has no Compose counterpart and is a different shape, not a larger radius.
   */
  Pill: rounded('Pill', '999px'),

  /**
   * ~35% radius. Superellipse approximation.
   * Friendly and approachable without commanding primary attention.
   * Use for: chips, tags, status badges, pill-shaped secondary actions.
   */
  Squircle: rounded('Squircle', '35%'),

  /**
   * 28px radius.
   * Prominent cards and large interactive surfaces.
   * Use for: bottom sheets, dialogs, hero cards, feature tiles.
   */
  ExtraLarge: rounded('ExtraLarge', '28px'),

  /**
   * 16px radius.
   * Standard cards and most containers.
   * Use for: list cards, input containers, navigation items.
   */
  Large: rounded('Large', '16px'),

  /**
   * 12px radius.
   * Medium interactive elements.
   * Use for: chips, filters, segmented buttons, small cards.
   */
  Medium: rounded('Medium', '12px'),

  /**
   * 8px radius.
   * Small elements and compact surfaces.
   * Use for: badges, small chips, snackbars.
   */
  Small: rounded('Small', '8px'),

  /**
   * 4px radius.
   * Near-sharp elements that still feel slightly finished.
   * Use for: dense data tables, compact list items, code blocks.
   */
  XSmall: rounded('XSmall', '4px'),

  /**
   * 0px radius.
   * Full-bleed and structural.
   * Use for: edge-to-edge surfaces, structural dividers, backgrounds.
   * Not for interactive elements — sharp corners signal "this is not for touching."
   */
  None: rounded('None', '0px'),

  /**
   * Cut corners (45° chamfer, 12px).
   * Mechanical, precise, systematic. Not warm.
   * Use for: settings panels, developer tools, system UI, anything that signals
   * "this is infrastructure, not content." If your product is warm and human,
   * you probably do not need this.
   */
  Cut: cutCorners('Cut', '12px'),

  /**
   * Cut corners, small chamfer (6px).
   * Subtle mechanical signal.
   */
  CutSmall: cutCorners('CutSmall', '6px'),

  /**
   * Top-rounded only. For elements attached to a bottom edge.
   * Use for: bottom sheets before they fully expand, sticky bottom panels.
   */
  TopLarge: rounded('TopLarge', '16px 16px 0 0'),
  TopExtraLarge: rounded('TopExtraLarge', '28px 28px 0 0'),

  /**
   * Bottom-rounded only. For elements attached to a top edge.
   */
  BottomLarge: rounded('BottomLarge', '0 0 16px 16px'),
} as const satisfies Record<string, ConveyShapeToken>

/** All shapes in ascending radius order. Use for interpolating between shape tokens. */
export const shapeScale: readonly ConveyShapeToken[] = [
  ConveyShape.None,
  ConveyShape.XSmall,
  ConveyShape.Small,
  ConveyShape.Medium,
  ConveyShape.Large,
  ConveyShape.ExtraLarge,
  ConveyShape.Squircle,
  ConveyShape.Circle,
]

/**
 * The shape that sits one level above `shapeValue` in the hierarchy.
 * Returns `Circle` if `shapeValue` is already `Circle` or not in the scale.
 * Used for expanding elements — a card expanding to full-screen should progress
 * from Large toward ExtraLarge, not toward Circle.
 */
export function escalate(shapeValue: ConveyShapeToken): ConveyShapeToken {
  const idx = shapeScale.indexOf(shapeValue)
  const last = shapeScale[shapeScale.length - 1]!
  if (idx < 0 || idx >= shapeScale.length - 1) return last
  return shapeScale[idx + 1]!
}

export function deescalate(shapeValue: ConveyShapeToken): ConveyShapeToken {
  const idx = shapeScale.indexOf(shapeValue)
  if (idx <= 0) return shapeScale[0]!
  return shapeScale[idx - 1]!
}

/** Applies a `ConveyShapeToken` to an element's `border-radius`/`clip-path` as appropriate. */
export function applyShape(el: HTMLElement, shapeValue: ConveyShapeToken): void {
  el.style.borderRadius = shapeValue.borderRadius ?? ''
  el.style.clipPath = shapeValue.clipPath ?? ''
}

// ── Corner families ─────────────────────────────────────────────────────────────────────────────

/**
 * The corner family — the web port of convey's `ConveyShapeSet`. `control` is for things you
 * press; `surface` is for things you read. Neither has to be a circle or any preset: any two
 * `ConveyShapeToken`s (or `shapeOf` any CSS radius) make a family.
 */
export interface ConveyShapeSet {
  readonly control: ConveyShapeToken
  readonly surface: ConveyShapeToken
}

/** A custom family from any two shapes. */
export function shapeSet(control: ConveyShapeToken, surface: ConveyShapeToken): ConveyShapeSet {
  return { control, surface }
}

/** The presets of convey's `ConveyShapeSet` companion, with the same pairs. */
export const ConveyShapeSets = {
  /** Fully round controls, generous cards. The default, and exactly the look before families existed. */
  Pill: shapeSet(ConveyShape.Circle, ConveyShape.ExtraLarge),
  /** Rounded rectangles, tighter than `Pill`. */
  Soft: shapeSet(ConveyShape.Large, ConveyShape.Large),
  /** Squircle controls and cards. */
  Organic: shapeSet(ConveyShape.Squircle, ConveyShape.Squircle),
  /** Plain rectangles: square corners on controls and surfaces alike. */
  Rectangle: shapeSet(ConveyShape.None, ConveyShape.None),
} as const satisfies Record<string, ConveyShapeSet>

/** True when `set` is the `Pill` family (the same two tokens), which leaves every element as it always looked. */
export function isPillSet(set: ConveyShapeSet): boolean {
  return set.control === ConveyShape.Circle && set.surface === ConveyShape.ExtraLarge
}

/** The custom properties a family is published as, on `<convey-system>` or any ancestor. */
export const shapeVariables = {
  control: '--convey-shape-control',
  controlClip: '--convey-shape-control-clip',
  surface: '--convey-shape-surface',
  surfaceClip: '--convey-shape-surface-clip',
} as const

/**
 * `border-radius` and `clip-path` declarations that make an element follow the family, with
 * `legacy` as what it draws when no family is provided (the look before families existed).
 *
 * ```css
 * border-radius: var(--convey-shape-control, 999px);
 * clip-path: var(--convey-shape-control-clip, none);
 * ```
 */
export function followShape(kind: 'control' | 'surface', legacy: string): string {
  const radius = kind === 'control' ? shapeVariables.control : shapeVariables.surface
  const clip = kind === 'control' ? shapeVariables.controlClip : shapeVariables.surfaceClip
  return `border-radius: var(${radius}, ${legacy}); clip-path: var(${clip}, none);`
}

/**
 * The custom properties for `set`. The `Pill` family sets none, so every element falls back to
 * its own look and "Pill" stays exactly what it was; any other family sets all four.
 *
 * One web-only translation: `Circle` in the control slot is published as `Pill`'s 999px, not 50%.
 * Compose's `CircleShape` is a stadium on a wide box; CSS `50%` is an ellipse there.
 */
export function shapeSetVariables(set: ConveyShapeSet): Record<string, string> {
  if (isPillSet(set)) return {}
  const control = set.control === ConveyShape.Circle ? ConveyShape.Pill : set.control
  return {
    [shapeVariables.control]: control.borderRadius ?? '0px',
    [shapeVariables.controlClip]: control.clipPath ?? 'none',
    [shapeVariables.surface]: set.surface.borderRadius ?? '0px',
    [shapeVariables.surfaceClip]: set.surface.clipPath ?? 'none',
  }
}

const TOKEN_NAMES: Readonly<Record<string, ConveyShapeToken>> = {
  circle: ConveyShape.Circle,
  pill: ConveyShape.Pill,
  squircle: ConveyShape.Squircle,
  extralarge: ConveyShape.ExtraLarge,
  large: ConveyShape.Large,
  medium: ConveyShape.Medium,
  small: ConveyShape.Small,
  xsmall: ConveyShape.XSmall,
  none: ConveyShape.None,
  rectangle: ConveyShape.None,
  cut: ConveyShape.Cut,
  cutsmall: ConveyShape.CutSmall,
}

const PRESET_NAMES: Readonly<Record<string, ConveyShapeSet>> = {
  pill: ConveyShapeSets.Pill,
  soft: ConveyShapeSets.Soft,
  organic: ConveyShapeSets.Organic,
  rectangle: ConveyShapeSets.Rectangle,
}

/** A CSS `border-radius` length or percentage that is safe to publish: `8px`, `0.5rem`, `35%`, `4px 12px`. */
const RADIUS = /^\d*\.?\d+(px|rem|em|%)(\s+\d*\.?\d+(px|rem|em|%)){0,3}$/

/** One shape: a token name (`large`, `extra-large`, `cut-small`) or a CSS radius (`8px`, `35%`). */
export function parseShape(text: string): ConveyShapeToken | undefined {
  const t = text.trim().toLowerCase()
  const named = TOKEN_NAMES[t.replace(/[-_\s]/g, '')]
  if (named) return named
  if (RADIUS.test(t)) return { name: t, borderRadius: t }
  return undefined
}

/**
 * A family from text: a preset name (`pill`, `soft`, `organic`, `rectangle`), or two shapes,
 * control then surface, separated by a comma or a slash (`large, none`, `cut-small / 8px`).
 * One shape alone is used for both. `undefined` when the text is not one of these.
 */
export function parseShapeSet(text: string): ConveyShapeSet | undefined {
  const t = text.trim().toLowerCase()
  const preset = PRESET_NAMES[t]
  if (preset) return preset
  const parts = t.split(/[,/]/)
  if (parts.length > 2) return undefined
  const control = parseShape(parts[0]!)
  const surface = parts.length === 2 ? parseShape(parts[1]!) : control
  return control && surface ? shapeSet(control, surface) : undefined
}

/**
 * The shape a component draws given an explicit one (which always wins), its own default, and
 * the family: convey's `resolveShape`. Only the default case reads the family, and the Pill family
 * keeps `legacy`. Exposed for code that applies shapes from script; the elements themselves do the
 * same in CSS with `followShape`.
 */
export function resolveShape(
  explicit: ConveyShapeToken | undefined,
  legacy: ConveyShapeToken,
  set: ConveyShapeSet,
  pick: (s: ConveyShapeSet) => ConveyShapeToken,
): ConveyShapeToken {
  if (explicit !== undefined && explicit !== legacy) return explicit
  return isPillSet(set) ? legacy : pick(set)
}
