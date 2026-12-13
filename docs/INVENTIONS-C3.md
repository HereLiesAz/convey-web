# Tranche C, group C3: lens, shortlist, tradeoff, delta, horizon line, strata

Six of convey's invention elements, ported as custom elements. Each is `src/<name>.ts` (the pure
functions, a state class, the element), with `test/<name>.test.ts` (jsdom) and a shared
`test-browser/c3.test.ts` / `c3.reduced.test.ts` (real Chromium, full and reduced motion). Live:
[demo/inventions-c3.html](../demo/inventions-c3.html). Colours, corners and the typeface come from
`<convey-system>` ([STYLE.md](STYLE.md)): `ConveyColorVar` roles, `followShape('control' | 'surface')`
and the inherited `font-family`. Motion is the nearest system's grammar, through `safeAnimate` /
`animateChange`, so `prefers-reduced-motion` (policy `rest`) plays none of it.

Common to all six: jobs are registered with the nearest `<convey-system>`'s employment registry
(`ConveyLensJobs` and the others, convey's `employment.jobs`; this port declares them all, convey
derives some); each state class has `onChange(listener)` returning the unsubscribe (the repo's
`ConveyReversalState` shape, where convey's are Compose `mutableStateOf`); a state is shareable
(assign `el.state`); properties set before the element upgrades are honoured.

| Tag | Replaces | Pure parts (same numbers as convey) | State |
| --- | --- | --- | --- |
| `<convey-lens>` | opening ten detail pages for one spec | `lensScale` (1.08 / 0.94 / 1) | `ConveyLensState` |
| `<convey-shortlist>` | favourites and "Compare" checkboxes | `shortlistDescription`, 10 s Ghost window | `ConveyShortlistState` |
| `<convey-tradeoff>` | the "Sort by" dropdown | `conveyTradeoffRank`, `tradeoffNextWeight` | `ConveyTradeoffState` |
| `<convey-delta>` | a comparison table | `conveyDeltaText`, `conveyDeltaReading`, `conveyDeltaFavorable` | `ConveyDeltaState` |
| `<convey-horizon-line>` | pagination | `conveyHorizonPartition`, `horizonLabel` | `ConveyHorizonLineState` |
| `<convey-strata>` | blind Ctrl+Z and the version drawer | `strataScale`, `strataDescription` | `ConveyStrataState` |

## `<convey-lens>`

`attribute-names="Battery,Weight"` (or the `attributeNames` array) draws the strip; the default slot is
the catalog, whose descendants with `data-lens-attribute="Battery"` are scaled (1.08 highlighted, 0.94
receded, `reveal` / `dismiss` meanings), the highlighted one outlined (1px primary, inset: Compose's
`border` takes no room either) and marked `data-lens="highlighted|receded"`. An inline slot becomes
`inline-block` so a transform applies. `active` is the spotlight; `convey-lens-change`. Buttons are
named "Spotlight X across catalog" / "Clear X spotlight". Reduced motion: no scale; the outline and
the marker remain.

## `<convey-shortlist>`

`el.state.add({ id, label, value })`. Each candidate is a button "A ×" (the last one "A ★"); a knocked-out
one is "Undo A" for `ghost-window-ms` (default 10000). A polite live region says "Shortlist with N
candidates" / "Converged on A". `convey-shortlist-change`. Hidden while empty.

## `<convey-tradeoff>`

`el.axes = [{ id, label, score }]`, `el.rank(items)`. The pill's tint is `weight / 3` of its width
(`morph` meaning); press cycles the weight 1, 2, 3, 0 (on the integer part, as convey). The ranking
runs in 32-bit float (`Math.fround`) so composites equal convey's; `convey-tradeoff-change`.

## `<convey-delta>`

`candidate`, `baseline`, `prefix`, `suffix`, `higher-is-better`. "-$40", "+12 min", "Same" (under 0.005);
no baseline shows the rounded raw value. Primary when favourable, error when not, content colour at 70 %
for "Same"; the text fades in with `morph`.

## `<convey-horizon-line>`

`below-count`, `cutoff`, `step`; press expands the state by `step` and fires `convey-horizon-expand`; the
caller re-partitions (`el.partition(items)`) and updates `below-count`. The bar folds in and out
vertically (`reveal` / `dismiss`).

## `<convey-strata>`

`el.state = new ConveyStrataState(initial)`, `el.render = (stratum) => string | Node`. Header "Strata (i/n)"
fans the stack; a fanned row promotes that stratum, folding the fan and holding the newer ones as
"Restore newer (n)". Scale 0.985 while fanned; content cross-fades.

## Parity notes (where this differs from convey, and why)

- **Rendering is not Compose's.** Compose `Modifier`/`FlowRow`/`AnimatedContent` become shadow-DOM
  flex-wrap, `transform`/`box-shadow`, and a Web Animations fade. Corner radii follow the system's
  family (control for pills, surface for strata) where convey fixes `RoundedCornerShape(10.dp)`; the
  Pill family reproduces convey's 10dp (6dp for the delta, 12dp for strata).
- **Lens** is an element wrapping the catalog (via `data-lens-attribute`), where convey is a `Modifier`
  you put on each slot plus a separate bar.
- **Delta/Strata state of `Item`/`T` equality**: convey's `toggleAnchor` uses `==`; here `Object.is`.
- **Tradeoff** ignores a NaN weight, counts a NaN score as 0 (Kotlin's `coerceIn` would let NaN through);
  `conveyDeltaText` throws `RangeError` on NaN as Kotlin's `roundToInt` throws.
- **Delta** says `higher-is-better` (presence) where convey says `lowerIsBetter = false`: an absent HTML
  boolean cannot default to true. The raw reading rounds half up, as `roundToInt` does.
- **Shortlist** pauses a Ghost's window while its Undo button holds focus, and moves focus to the Undo on a
  knock-out and back on a restore (convey has no keyboard focus to keep). The live region is always present
  and empty when the element is, so the first change is announced.
- **Strata** adds `aria-expanded`/`aria-current` and a separate polite status (convey's `contentDescription`
  on a live region replaces the content for the reader, which a web role cannot do without hiding the
  block). Promoting folds the fan and returns focus to the header button.
- **Horizon line**: convey's kdoc says "draggable"; its composable is the press-to-expand bar, and so is this.
  `ConveyHorizonLineState` throws `RangeError` where Kotlin's `require` throws `IllegalArgumentException`.
- **Not ported**: `remember*State` composables (a state is `new ...State()`, or the element's own).
