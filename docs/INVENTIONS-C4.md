# Authoring elements (tranche C, group C4)

Margin, Fidelity, Scope, Graft, Nucleation and Burn: the web ports of convey's authoring
elements (`ConveyMargin.kt`, `ConveyFidelity.kt`, `ConveyScope.kt`, `ConveyGraft.kt`,
`ConveyNucleation.kt`, `ConveyBurn.kt`). The pure functions and state holders are convey's, with
the same numbers; the composables are custom elements that draw with the palette, corner family
and typeface `<convey-system>` publishes (`ConveyColorVar`, `followShape`; see `STYLE.md`), take
their timing from the nearest `<convey-system>`'s grammar, and honour reduced motion (`rest`
removes the animation, never the change). Live: `demo/inventions-c4.html`.

State holders are plain classes with `onChange(listener)` (returns the unsubscribe), the way
`ConveyReversalState` is; an element has a private state until you set `el.state`, which is how
several elements share one. Every element registers its employment jobs (convey's lists, declared
and derived alike, since this port derives none) into the nearest registry.

| Tag | convey | State | Events |
| --- | --- | --- | --- |
| `<convey-margin>` | `ConveyMargin` | `ConveyMarginState` | `convey-margin-toggle` |
| `<convey-fidelity>` | `ConveyFidelity` | `ConveyFidelityState` | `convey-fidelity-change` |
| `<convey-scope>`, `<convey-scope-block>` | `ConveyScopeBlock` | `ConveyScopeState` | `convey-scope-change` |
| `<convey-graft-seam>`, `<convey-graft>` | `ConveyGraftSeam` | `ConveyGraftState<T>` | `convey-graft` |
| `<convey-nucleation>` | `ConveyNucleationHost` | `ConveyNucleationState<Mode>` | `convey-nucleation-enter`, `-exit` |
| `<convey-burn>` | `ConveyBurnEdge` | `ConveyBurnState<T>` | `convey-burn-restore`, `convey-burn-commit` |

## Pure functions (ported 1:1, unit-tested)

- `conveyGraftRelocate(items, from, to)`: clamps `to` into the list, returns `items` itself for an
  out-of-range `from` or no move, never mutates.
- `conveyNucleationRadius(origin, bounds, t)`: the distance to the farthest corner, times `t`
  clamped to 0..1; 0 at `t <= 0`.
- `conveyBurnPartition(items, now, coldAfterMillis)`: cold when `now - lastTouched >= coldAfterMillis`;
  throws `RangeError` unless the window is positive (Kotlin's `require`).
- `conveyBurnAnnouncement(n)`: `"2 cold items composted. Press to restore"`, `""` for 0 or less.
- State rules: `ConveyFidelityState` clamps to 0..1 and is raw strictly below 0.5;
  `ConveyNucleationState` needs `meltThreshold` in 0.1..1 (`RangeError`), `pullMelt` exits only at
  `>= meltThreshold`, `cancelMelt` only acts while melting; `ConveyBurnState` never composts one id
  twice, needs a positive cold window and a non-negative Ghost window.
- The strings convey uses are functions too (`marginTickLabel`, `fidelityLabelText`,
  `graftSeamText`, `conveyBurnStripText`, ...), so a test can pin them.

## Mapping Compose to the web

| Compose | here |
| --- | --- |
| `AnimatedVisibility(expandVertically / shrinkVertically)` | a WAAPI height animation on a block that toggles `hidden`, with the `reveal` / `dismiss` meaning's timing; `rest`: toggles |
| `AnimatedContent` (Fidelity, Scope) | a cross-fade (`morph` for Fidelity, `reveal` / `dismiss` for Scope); `rest`: swap |
| `Canvas` `drawCircle` (Nucleation) | an SVG `<circle>` whose `transform: scale()` runs 0 to 1 over the `reveal` meaning, with `vector-effect: non-scaling-stroke` so the front's ring stays 2 px; its radius is `conveyNucleationRadius(seed, box, 1)` |
| `Modifier.border` | a `1px` border in `color-mix(currentColor)` (LocalContentColor alpha) or the primary role |
| `clickable` + `semantics { role = Button }` | a native `<button>` |
| `liveRegion = Polite` | `aria-live="polite"` / `role="status"` |
| `LaunchedEffect(count, window) { delay }` (Burn) | a timer restarted whenever the count changes; cleared on disconnect |
| `LocalConveyGrammar` | `grammarOf(el)` |

## Differences from convey, on purpose

- **Scope's semantics.** convey merges a block into one button saying "focused", "landmark" or
  "open". A button cannot hold a field, so here a block is a `role="button"` only while compressed
  (its content hidden, as in Kotlin, named by the landmark); open or focused it is a `role="group"`
  named by the landmark, the focused one `aria-current="true"`, and a polite live region says
  "focused" / "landmark" / "open" when the state changes.
- **Scope's input.** Pressing a block focuses it and pressing the focused block clears the scope
  (convey's `clickable`). Added for the web: a press on a control inside a block only ever
  focuses; focus moving into a block focuses it; Enter and Space operate a landmark; Escape clears.
- **Nucleation's Escape.** convey's `meltImmediately()` says "e.g., Escape key" and wires none; the
  host calls it on Escape while a mode holds. The seed is in viewport coordinates (convey's "root").
  Entry announces "Entered X mode"; convey announces nothing on exit, and neither does this.
- **Graft's ghost and riding body.** convey's doc comment describes a ghost outline at the origin
  and a banner at the viewport edge, but no composable draws either (`ConveyGraftBanner` does not
  exist), so neither is ported. Graft is the state, the pure relocation and the seam. The element is
  registered as `<convey-graft-seam>` (convey's name) and `<convey-graft>` (the same class).
- **Margin** adds `aria-expanded` to the tick, alongside convey's "Open n margin notes" / "Close n
  margin notes" name, and the thread is a labelled `role="region"`.
- **Touch targets.** The tick, Fidelity's switch, Scope's landmark, the seam and the strip reach 44
  px (a pseudo-element hit area for the two small text controls, a `min-height` for the rest);
  convey's `clickable` text has no such floor.
- **Shapes.** convey draws fixed `RoundedCornerShape`s (10, 6, 12, 8 dp); here the surfaces
  (thread, Fidelity frame, Scope block, burn strip) follow the surface family and the small controls
  (tick, seam) the control family, with convey's radii as the Pill-family fallback.
- **Employment** lists the derived jobs too (the registry here derives none).
- **State and immutability.** Kotlin's `ConveyBurnState.compostedItems` and Graft's payload are
  snapshot state; here they are read-only values replaced on change (`compostedItems` is a new
  array after each change), and a payload is frozen.

## Not ported

`rememberConvey...State` (a Compose remember; construct the state), `ConveyGraftState`'s
`mutableStateOf` observation (replaced by `onChange`), and the unimplemented graft ghost above.
