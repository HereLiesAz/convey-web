# Inventions, group C5

Six of convey's invention elements, ported as custom elements (parity tranche C, group C5). Each has its
pure functions ported with convey's numbers (32-bit float where convey uses `Float`), a state class with
`onChange` where convey has one, and an element that paints with `ConveyColorVar`, follows `followShape`,
animates through the system grammar, honours `ConveyMotionPolicy` (`prefers-reduced-motion`) and registers
its `employment.jobs`. The shared helpers (`f32`, `alpha`, `employ`, `Emitter`, the Refuse shake) are in
`src/invention-support.ts`, not exported. Live: [`demo/inventions-c5.html`](../demo/inventions-c5.html).

| Tag | File | Convey | Jobs |
| --- | --- | --- | --- |
| `<convey-sieve>` | `src/sieve.ts` | `ConveySieve`, `ConveySieveState` | report, group, warn, confirm, invite, locate |
| `<convey-tug>` | `src/tug.ts` | `ConveyTug` host, `conveyTugSource`, `conveyDependent` | warn, report, group, locate, identify, receive |
| `<convey-chemistry>` | `src/chemistry.ts` | `ConveyChemistryHost`, `conveyReagent` | report, confirm, warn, invite, identify, receive |
| `<convey-prose>` | `src/prose.ts` | `ConveyProse` | report, progress, confirm, invite, identify |
| `<convey-attention-grid>` | `src/attention-grid.ts` | `ConveyAttentionGrid` | none (convey declares none) |
| `<convey-topographical-layout>` | `src/topographical-layout.ts`, `src/kinetic/topographical.ts` | `ConveyTopographicalLayout`, `ConveyTopographicalPaths` | none |

Jobs: this port derives none, so the derived ones convey lists are declared here (see `employment.ts`).

## What exists already, and was reused

`<convey-design>` and `src/kinetic/*` are other pieces; `topographicalCategory` (kinetic `verb.ts`) is the
verb lookup the topographical layout uses, not a second copy. `<convey-yield>` draws the prose verb's
Yield. `conveyScaleOnPress` is the attention grid's press scale. Nothing here duplicates them.

## Pure functions and where the tests are

`conveySieveYield`, `ConveySieveState`; `conveyTugOffset`, `conveyTugAnnouncement`, `ConveyTugState`
(including `importThreadLinks`, taking any `{ fromId, toId }` list, which is what `ConveyThreadState`'s
links are); `ConveyChemistryState`, `conveyChemistryAnnouncement`; `conveyProseStepQuantity`,
`conveyProsePlainText`, the token constructors; `ConveyAttentionGridState`; `ConveyTopographicalPaths`,
`placeTopographicalWords`. Unit tests `test/{sieve,tug,chemistry,prose,attention-grid,topographical-layout,invention-support}.test.ts`
include convey's `ConveySieveTest`, `ConveyTugTest` and `ConveyChemistryHabitProseTest` cases (the habit
test belongs to `ConveyHabitState`, which is not in this group). Browser tests: `test-browser/c5.test.ts`
(full motion) and `c5.reduced.test.ts` (reduced motion).

## Parity differences

- **Properties, not composables.** Facets, items, reactions and tokens carry functions, so they are script
  properties; markup attributes name sources, dependents and reagents (`data-tug-source`, `data-tug-dependent`
  with `data-tug-of`, `data-reagent` with `data-kind`).
- **Sieve.** The chip has a `role="checkbox"` and convey's name and state text; a polite status region says
  what an escort or a pivot did, where convey marks the chip itself a live region. The Ghost timer is the
  element's, as in convey (`ghost-window-ms`). The chip radius follows the control corner family.
- **Tug.** Off-screen means a dependent with no element, or one whose box does not overlap the host's. A
  pill press dispatches `convey-tug-jump` and calls `onJumpToOffscreen`. The `rest` outline is an inset
  shadow (it takes no room), not a border. Enter and Space press a focused source (convey has hover, focus
  and pointer press only).
- **Chemistry.** convey shakes the dragged reagent on a mismatch (its doc says the target repels; the code
  shakes the source, and so does this). It has no non-pointer path; this adds one (Enter or Space picks up,
  arrows or Tab choose a target, Enter drops, Escape lets go). Coordinates are viewport coordinates.
- **Prose.** A Compose caller recomposes with the new value; the element keeps the value it was told of unless
  `controlled` is set. Quantities also step with arrow keys. The drag step is 18 px (`18.dp`).
- **Attention grid.** Tiles render once and the attended state is the `data-attended` attribute (a re-render
  on every hover would lose the press that follows it). The escalation grows from the tile's own box and
  shrinks back to it, on `morph`; convey's cuts in full-bleed and animates only the way out (its comment
  says the origin rect is kept for a future precise start). `spanFor` is applied as a row span; convey
  declares it and does not use it. Focus counts as attention (the kdoc says "cursor or focus"); Escape
  collapses; the grid behind the surface is `inert`; the surface is a labelled region, not a dialog.
- **Topographical layout.** Words are measured with `getBoundingClientRect` and rounded up to whole pixels (a
  Compose placeable's size). `auto` needs the kinetic entry point imported (it installs the resolver) and
  `loadConveyVerbData()`; until the data lands the sentence flows as text and then takes its shape.
- **Not in this group:** `ConveyHabitState`, `ConveyThreadState` (other groups).

Not checked: a real touch long press or multi-touch drag, a screen reader, a real display at 390 px by eye.
