# Style: corner families, palette, typeface and the chip outline

The web port of convey's style levers (`ConveyStyle.shape`, `.palette`, `.fontFamily`) and of
`ConveyChip`'s `outline`. Reference: convey's
[`docs/SHAPES-AND-WIGGLE.md`](https://github.com/HereLiesAz/convey/blob/main/docs/SHAPES-AND-WIGGLE.md)
(corner families only; the slider wiggle is not part of this library yet) and
[`docs/PALETTE.md`](https://github.com/HereLiesAz/convey/blob/main/docs/PALETTE.md). Shown live in
[`demo/style.html`](../demo/style.html).

The levers are set on `<convey-system>`, as `ConveySystem(style = ...)` sets them for the content below it.
They are published as CSS custom properties, so they inherit through shadow roots and can also be set in a
stylesheet, on any ancestor, to restyle a part of a page.

~~~html
<convey-system shape="soft" palette='{"surface":"#0b0b0b","onSurface":"#ececec"}' font-family="Georgia, serif">
  ...
</convey-system>
~~~

~~~ts
const system = document.querySelector('convey-system') as ConveySystemElement
system.shape = ConveyShapeSets.Organic          // or a string: 'large, none'
system.palette = { Surface: '#0b0b0b' }         // overrides by role; undefined returns to the attribute
system.fontFamily = 'Georgia, serif'            // null returns to the page's own
~~~

An attribute and its property are two sources for one value: setting a property wins until it is set to
`undefined` (or the attribute changes again). Nothing is set on the element until you ask: a
`<convey-system>` with no `shape`, `palette` or `font-family` writes no styles at all, and every element
looks as it did before these levers existed.

## Corner families

A family is two shapes: `control` for things you press, `surface` for things you read. The presets are
convey's, with the same pairs:

| `shape=` | Control | Surface |
| --- | --- | --- |
| `pill` (default) | `Circle` | `ExtraLarge` (28px) |
| `soft` | `Large` (16px) | `Large` (16px) |
| `organic` | `Squircle` (35%) | `Squircle` (35%) |
| `rectangle` | `None` (0) | `None` (0) |

Or any two shapes, control first, separated by a comma or a slash: a token name (`circle`, `pill`,
`squircle`, `extra-large`, `large`, `medium`, `small`, `x-small`, `none`, `cut`, `cut-small`) or a CSS
radius (`8px`, `0.5rem`, `35%`, `4px 12px`). One shape alone is used for both: `shape="cut-small, 8px"`,
`shape="large"`. Text that is none of these logs a warning and leaves the family at `pill`. From script:
`shapeSet(control, surface)`, `parseShapeSet(text)`, `ConveyShapeSets.Soft`.

Published as `--convey-shape-control` and `--convey-shape-surface` (a `border-radius`), and
`--convey-shape-control-clip` / `--convey-shape-surface-clip` (a `clip-path`, `none` unless the shape is a
chamfer, which `border-radius` cannot draw). The `pill` family publishes nothing: each element falls back to its
own radius, which is what makes Pill exactly the look it always was. An element draws
`border-radius: var(--convey-shape-control, <its own>)`; `followShape('control', '999px')` produces that
declaration for your own components.

### Which elements follow it

Checked against each one's Kotlin counterpart.

| Element | Follows | Fallback (Pill) | Notes |
| --- | --- | --- | --- |
| `<convey-avatar>` | control | `50%` | |
| `<convey-badge>` | control | `50%` | |
| `<convey-chip>` | control | `999px` | the remove target too (`50%`) |
| `<convey-switch>` | control | `999px` track, `50%` thumb | |
| `<convey-segmented-control>` | control | `999px` track and indicator | |
| `<convey-navigation-bar>` | control | `999px` | the selected destination's pill |
| `<convey-card>` | surface | `12px` (Medium) | convey's card also keeps its own default under Pill |
| `<convey-field>` | surface; its masked show/hide control follows control | `28px` (ExtraLarge); `999px` | the box and its fill; convey clips the field with `shape.surface`; the 48px eye of a `masked` field is `shape.control` (see [MASKED-FIELD.md](MASKED-FIELD.md)) |
| `<convey-menu>`, `<convey-menu-item>` | control; the rail's label pill follows surface | `999px`; `28px` | see [MENU.md](MENU.md) |
| `<convey-list-item>` | surface | `0` | see the parity notes |
| `<convey-top-bar>` | none | | convey's top bar reads no family either |
| `<convey-scrub-field>` | none | | its own `shape` (`circle`, `square`, `rounded`), as `ConveyScrubShape` |

`resolveShape(explicit, legacy, set, pick)` is convey's rule for a component with its own shape: an
explicit shape wins; otherwise the family decides, and `pill` keeps the component's own default.

### Parity notes

- **`Circle` as a control is `999px`.** Compose's `CircleShape` is a stadium on a wide box; CSS `50%` is an
  ellipse there. A family whose control is `Circle` and which is not exactly Pill (for example
  `circle, none`) publishes `999px`. Avatar and badge keep their own `50%` under Pill, which is a circle on a
  square box.
- **Percentages are per axis.** `Squircle` is `35%`; Compose's `RoundedCornerShape(percent = 35)` is 35% of
  the *shorter* side. CSS takes 35% of each axis, so on a box wider than tall the corners are elliptical:
  the `organic` family reads as intended on avatars and switches but flattens a wide card or segmented control.
  For a wide box give `shape` a pixel pair instead (`shape="12px, 16px"`).
- **A chamfer clips the element's own focus ring.** `clip-path` clips everything drawn on the element,
  outline included, and the web has no way to clip only the background. Chamfered controls
  (`cut`, `cut-small`) therefore lose their keyboard focus outline on the clipped element itself; use a
  radius shape where keyboard users matter, or restore the ring in your own CSS on `::part(...)`.
- **A list item draws no state fill here, so its shape is not visible by default.** convey's `ConveyListItem`
  fills a pressed, selected or residue row and clips the fill to `shape.surface` (28dp under Pill). This
  element has no such fill; it follows the family (`0` under Pill, so the page looks as before), and the radius
  shows when you fill the row yourself (`::part(row)`).

## Palette

`ConveyColor` is the reference palette, one colour per role. Every role is a CSS custom property,
`--convey-<role in kebab-case>` (`cssVariables.OnSurfaceVariant` is `--convey-on-surface-variant`), and every
element paints with `ConveyColorVar.<Role>`: `var(--convey-on-surface-variant, #CAC4D0)`, the property with the
reference colour as fallback. So nothing needs to be set for the default, and setting a role recolours every
element below it, including a nested `<convey-system>`'s.

Three ways to override, all live:

- the `palette` attribute, a JSON object of role to colour: `palette='{"surface":"#111","onSurface":"#eee"}'`.
  Role names are matched ignoring case, dashes and underscores (`onSurface`, `OnSurface`, `on-surface`); an
  unknown role is ignored with a warning, and a value that is not a JSON object leaves the reference palette.
- the `palette` property, a partial record by role (`{ Surface: '#111' }`); the getter returns the full
  resolved palette, one colour per role (`resolvePalette(overrides)` is the same function).
- the custom properties themselves, in CSS: `convey-system { --convey-surface: #111; }`.

Only roles that differ from the reference are written. Contrast is the caller's job: pair every container
with its on-colour (4.5:1 for text).

The roles are convey's `ConveyPalette`: primary, secondary, tertiary, error, warning and success with their
on-colours and containers; `PrimaryFixed`/`PrimaryFixedDim`; the surface family (`Surface`, `SurfaceDim`,
`SurfaceBright`, `OnSurface`, `SurfaceVariant`, `OnSurfaceVariant`, `SurfaceContainerLowest` through
`SurfaceContainerHighest`); `Outline`, `OutlineVariant`; `InverseSurface`, `InverseOnSurface`,
`InversePrimary`; `Scrim`, `Shadow`.

What reads it: every element in `components/` (avatar, badge, card, chip, list-item, navigation-bar,
segmented-control, switch, top-bar, scrub-field's defaults, the expressive badge, tile and offer), `<convey-body>`
and `<convey-design>` text. `containerFor(weight)` and `contentFor(weight)` still return the reference colours;
pass `ConveyColorVar` as the second argument to get the `var()` form the elements use.

### Parity notes

- **The reference values match convey 0.8.9.** Every role in `tokens/color.ts` is convey's `ConveyColor.kt` value
  (the published Material 3 baseline dark steps: `Surface` `#141218`, the surface containers `#1D1B20`, `#211F26`,
  `#2B2930`, `#36343B`, `OnSurface` `#E6E0E9`, `InverseOnSurface` `#322F35`). This replaced the values this library
  drew before (`Surface` `#1C1B1F`, containers derived from it by an alpha blend, `OnSurface` `#E6E1E5`,
  `InverseOnSurface` `#313033`), so **the default look of every element changed**: surfaces are darker and
  slightly bluer, text a touch warmer. Overriding is unchanged (custom properties, `palette`, `resolvePalette`).
  Convey states that every container/on pair of `containerFor`/`contentFor` meets WCAG AA (4.5:1); a unit test asserts it.
- **No tone.** convey's `ConveyTone.Mono`/`Accent` has no counterpart here; selected fills use the palette's
  `SecondaryContainer` and `Primary` as they did. The one exception is the new `selected` *state* of the chip, card
  and avatar ([STATES.md](STATES.md)): convey wears its tone there, and the default tone (Mono) is `OnSurface` with
  `Surface` on it, so that is what they wear.
- **Canvas and SVG.** An element that paints to a canvas or an SVG attribute cannot read a custom property;
  none in this library does today.

## Typeface

`font-family` on `<convey-system>` (property `fontFamily`; `null` or unset is today's look) is written as the
element's own `font-family` and as `--convey-font-family`, so the text inside inherits it through every shadow
root. An element that sets its own family keeps it, as in convey: kinetic text and `<convey-body>` use
Azrienoch (`ConveyType.FontFamily`) and are unaffected.

## Chip outline and touch target

`<convey-chip outline-color="..." outline-width="...">` draws an outline (default `1px`) on the visible chip,
inside its corners, taking no room. It is an `inset` box-shadow on the chip, not a border on the element, because
an interactive chip sits inside a touch-target box that is larger than it:

~~~
<convey-chip>                      host (inline-block)
  .target   (part="target")        at least 48dp x 48dp when clickable or removable; clicks here activate the chip
    .collapse (part="collapse")    wraps the chip; it is what narrows to nothing in the `residue` state
      .chip   (part="chip")        the visible chip: fill, corners, outline, focus ring, and the lean, squeeze,
                                   shake and yield fill of its state (the touch target never moves)
    .undo   (part="undo")          the Undo button, shown only while `residue`
~~~

A border you put on `<convey-chip>` itself rings the host, which is the box, not the chip. The same
properties are available in CSS as `--convey-chip-outline-color` and `--convey-chip-outline-width`.

`min-touch-target` (default `3rem`, convey's `MinTouchTarget`; `none` to opt out, like `Dp.Unspecified`)
sets that box. Behaviour change: an interactive chip is now at least 48px tall and wide, as convey's is, where
it was about 35px tall before; a chip that is neither `clickable` nor `removable` is unchanged in width.

The visible chip is 32px tall (`ButtonSmall`: 8dp padding around a 16dp line, as convey's), not the 36px it was; the
48px touch target is unchanged and holds the chip centred, so only the drawn height shrank.
