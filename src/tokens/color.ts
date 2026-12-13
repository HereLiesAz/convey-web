import type { ConveyWeight } from '../weight.js'

/**
 * Semantic color system for the Conveyance design system — the web port of convey's
 * `ConveyColor`.
 *
 * The Manifesto says: "Dynamic color implicitly prioritizes. Primary/secondary/tertiary
 * contrast implicitly prioritizes actions without literal arrows."
 *
 * This is the implementation. Every color has a ROLE, not a value. You do not pick colors
 * because they are beautiful. You pick them because they communicate a position in the
 * hierarchy.
 *
 * The three-level role system:
 *
 * PRIMARY — The most important interactive role on the surface.
 *   Elements in Primary demand attention. There should be few of them.
 *   The eye should immediately identify Primary elements as "what to do next."
 *
 * SECONDARY — Supporting interactive role.
 *   Elements in Secondary are available but not insistent. "You could also do this."
 *
 * TERTIARY — Accent and emphasis.
 *   Tertiary is not a third primary. It is the emotional color — used for hero moments,
 *   delight states, key achievements. It should appear rarely. When it appears, it should
 *   feel special because it has been rare.
 *
 * Container colors (PrimaryContainer, etc.) are for lower-emphasis surfaces that are
 * associated with the role — not the action itself, but its context.
 *
 * The values below are the real Material Design 3 baseline dark color scheme (the published
 * tonal palette generated from seed color `#6750A4`), not invented — deliberate parity with
 * [conveyance-expressive](https://github.com/HereLiesAz/conveyance-expressive)'s own
 * `ExpressiveRole` container colors, one of the Conveyance ecosystem's actual style systems,
 * rather than an arbitrary from-scratch hue choice, ported 1:1 from `ConveyColor.kt`.
 * `ConveyColor` is a REFERENCE PALETTE — a semantic vocabulary you implement in your
 * product's actual color scheme via the CSS custom properties in `cssVariables` below.
 * Match your brand colors to these roles, not to arbitrary hex values.
 */

/** Per-channel hex color lerp — mirrors `ConveyColor.kt`'s use of Compose's `lerp(Color, Color, Float)`. */
function lerpHex(from: string, to: string, t: number): string {
  const f = parseInt(from.slice(1), 16)
  const T = parseInt(to.slice(1), 16)
  const mix = (shift: number) => {
    const a = (f >> shift) & 0xff
    const b = (T >> shift) & 0xff
    return Math.round(a + (b - a) * t)
  }
  const r = mix(16)
  const g = mix(8)
  const b = mix(0)
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`
}

const BaseSurface = '#1C1B1F'
const BasePrimary = '#D0BCFF'

/** `BasePrimary` alpha-blended over `BaseSurface` -- M3's own dark-theme elevation-overlay technique. */
function elevatedSurface(overlayAlpha: number): string {
  return lerpHex(BaseSurface, BasePrimary, overlayAlpha)
}

export const ConveyColor = {
  Primary: BasePrimary,
  OnPrimary: '#381E72',
  PrimaryContainer: '#4F378B',
  OnPrimaryContainer: '#EADDFF',
  PrimaryFixed: '#EADDFF',
  PrimaryFixedDim: '#D0BCFF',

  Secondary: '#CCC2DC',
  OnSecondary: '#332D41',
  SecondaryContainer: '#4A4458',
  OnSecondaryContainer: '#E8DEF8',

  Tertiary: '#EFB8C8',
  OnTertiary: '#492532',
  TertiaryContainer: '#633B48',
  OnTertiaryContainer: '#FFD8E4',

  Error: '#F2B8B5',
  OnError: '#601410',
  ErrorContainer: '#8C1D18',
  OnErrorContainer: '#F9DEDC',

  // M3's baseline scheme has no separate Warning/Success roles (product-specific extensions);
  // kept here as an amber/green pair mixed the same way a real M3 dynamic-color extension
  // would derive them, not an unrelated hue pulled from nowhere.
  Warning: '#FFCA85',
  OnWarning: '#4A2F00',
  WarningContainer: '#6B4700',
  OnWarningContainer: '#FFDDB3',

  Success: '#A6D6A6',
  OnSuccess: '#0F3D14',
  SuccessContainer: '#255128',
  OnSuccessContainer: '#C2F0C2',

  Surface: BaseSurface,
  SurfaceDim: '#141218',
  SurfaceBright: '#3B383E',
  OnSurface: '#E6E1E5',
  SurfaceVariant: '#49454F',
  OnSurfaceVariant: '#CAC4D0',
  SurfaceContainerLowest: '#0F0D13',
  SurfaceContainerLow: elevatedSurface(0.05),
  SurfaceContainer: elevatedSurface(0.08),
  SurfaceContainerHigh: elevatedSurface(0.11),
  SurfaceContainerHighest: elevatedSurface(0.12),

  Outline: '#938F99',
  OutlineVariant: '#49454F',

  InverseSurface: '#E6E1E5',
  InverseOnSurface: '#313033',
  InversePrimary: '#6750A4',

  Scrim: '#000000',
  Shadow: '#000000',
} as const

/** `ConveyColor` keys as the CSS custom property they map to (`--convey-*`). */
export const cssVariables: Readonly<Record<keyof typeof ConveyColor, string>> = Object.fromEntries(
  (Object.keys(ConveyColor) as (keyof typeof ConveyColor)[]).map((key) => [key, cssVariableOf(key)]),
) as Readonly<Record<keyof typeof ConveyColor, string>>

/** The role names of `ConveyColor` (and of `ConveyPalette`), PascalCase. */
export type ConveyColorRole = keyof typeof ConveyColor

/**
 * One colour per role: the web port of convey's `ConveyPalette`. `ConveyColor` is the default
 * (the reference palette); a partial one overrides single roles (see `resolvePalette`).
 */
export type ConveyPalette = Readonly<Record<ConveyColorRole, string>>

/**
 * Every role as a CSS `var()` that falls back to the reference value: `ConveyColorVar.Primary` is
 * `var(--convey-primary, #D0BCFF)`. This is what the components draw with, so the palette can be
 * overridden by setting `--convey-primary` (and the rest) on `<convey-system>` or any ancestor,
 * and costs nothing when it is not: with no override the fallback is the reference colour.
 */
export const ConveyColorVar: ConveyPalette = Object.fromEntries(
  (Object.keys(ConveyColor) as ConveyColorRole[]).map((key) => [key, `var(${cssVariableOf(key)}, ${ConveyColor[key]})`]),
) as ConveyPalette

function cssVariableOf(key: string): string {
  return `--convey-${key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`
}

/** `"onSurface"`, `"OnSurface"`, `"on-surface"` or `"on_surface"` to the role `OnSurface`; `undefined` if it is none. */
export function colorRoleOf(name: string): ConveyColorRole | undefined {
  const flat = name.replace(/[-_\s]/g, '').toLowerCase()
  return (Object.keys(ConveyColor) as ConveyColorRole[]).find((role) => role.toLowerCase() === flat)
}

/**
 * The reference palette with `overrides` applied: the web port of `ConveyPalette.Default.copy(...)`.
 * Keys may be written in any case or kebab-case (`onSurface`, `on-surface`); an unknown key or an
 * empty value is ignored (and reported to `onUnknown`).
 */
export function resolvePalette(
  overrides: Readonly<Record<string, string | undefined>> = {},
  onUnknown?: (key: string) => void,
): ConveyPalette {
  const out: Record<string, string> = { ...ConveyColor }
  for (const [key, value] of Object.entries(overrides)) {
    const role = colorRoleOf(key)
    if (role === undefined) onUnknown?.(key)
    else if (value !== undefined && value.trim() !== '') out[role] = value.trim()
  }
  return out as ConveyPalette
}

/** A `:root { ... }` CSS text block defining every `ConveyColor` token as a custom property. */
export function toCssVariableBlock(palette: ConveyPalette = ConveyColor): string {
  const lines = (Object.keys(ConveyColor) as (keyof typeof ConveyColor)[]).map(
    (key) => `  ${cssVariables[key]}: ${palette[key]};`,
  )
  return `:root {\n${lines.join('\n')}\n}`
}

/**
 * The container color appropriate for an element of the given `ConveyWeight`.
 *
 * Heroic and Primary Acts use `Primary` and `PrimaryContainer`.
 * Secondary Acts use `SecondaryContainer`, Tertiary `TertiaryContainer`.
 * Supporting elements — the demotion floor, including anything explicitly inert or
 * decorative — use `SurfaceContainer`.
 *
 * This is a starting point. Your product will override this mapping.
 */
export function containerFor(weight: ConveyWeight, palette: ConveyPalette = ConveyColor): string {
  switch (weight) {
    case 'heroic':
      return palette.Primary
    case 'primary':
      return palette.PrimaryContainer
    case 'secondary':
      return palette.SecondaryContainer
    case 'tertiary':
      return palette.TertiaryContainer
    case 'supporting':
      return palette.SurfaceContainer
  }
}

export function contentFor(weight: ConveyWeight, palette: ConveyPalette = ConveyColor): string {
  switch (weight) {
    case 'heroic':
      return palette.OnPrimary
    case 'primary':
      return palette.OnPrimaryContainer
    case 'secondary':
      return palette.OnSecondaryContainer
    case 'tertiary':
      return palette.OnTertiaryContainer
    case 'supporting':
      return palette.OnSurfaceVariant
  }
}
