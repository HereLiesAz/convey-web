# Inventions, tranche C2: master-detail

Five mechanisms from convey's `foundation` package for Master-Detail collections: `<convey-pleat>`,
`<convey-bench>`, `<convey-return-pin>`, `<convey-baton>` and `<convey-thread>`. Source:
`ConveyPleat.kt`, `ConveyBench.kt`, `ConveyReturnPin.kt`, `ConveyBaton.kt`, `ConveyThread.kt`, and the
tests `ConveyMasterDetailTest.kt` and `ConveyBatonTest.kt`, which `test/pleat.test.ts`,
`test/bench.test.ts`, `test/return-pin.test.ts`, `test/baton.test.ts` and `test/thread.test.ts` repeat
case for case and then extend. Shown live in [`demo/inventions-c2.html`](../demo/inventions-c2.html).

Every colour, corner and font reads the style custom properties `<convey-system>` publishes
([STYLE.md](STYLE.md)): colours through `ConveyColorVar`, corners through `followShape`. Each element's
Kotlin radius is its fallback, so the default look is Kotlin's.

## The shape of the port

Kotlin's state holders (`ConveyPleatState`, `ConveyBenchState<T>`, `ConveyReturnPinState`,
`ConveyBatonState`, `ConveyThreadState`) are plain classes here, with the same methods and rules and a
`subscribe(listener)` where Compose has snapshot state. The elements draw one and report through
events. Kotlin's `IllegalArgumentException` from `require(...)` is `ConveyViolationError`. Enum cases are
kebab strings (`'in-place'`, `'handing-off'`). Where Kotlin returns `null`, so do these (`release`, `item`).
Nothing derives jobs in this port (`employment.ts`), so each element declares all of its Kotlin job set,
once, for the host element; Kotlin registers per row, per pill or per tab.

## `<convey-pleat>`

Continuous in-place depth: `folded -> peek -> full -> folded` (`conveyPleatNextDepth`). With `singleFull`
(default) setting one item to `full` demotes any other `full` item to `peek`. Items share a state
through `providePleatState(root, state)` (the web's `CompositionLocal`); one with none provided keeps its
own, and `single-full="false"` lifts the rule for it. The host reflects `depth`; setting the attribute or
property goes through the state. Slots `header`, `peek`, `full`. Event `convey-pleat-change`.

Reduced motion: under `rest` regions appear and go at once; otherwise they grow and shrink in height on
the grammar's `reveal` and `dismiss`.

**Parity.** Kotlin makes the whole column one `Role.Button` with merged descendants and a
`stateDescription`. A web `button`'s children are presentational and a pleat's point is the live item
inside, so the header is the button (`aria-expanded`, `aria-description` = `folded`/`peek`/`full`), and a
press on the item's surface still cycles it unless it begins on a control inside. Corners follow the
surface family (`12px` fallback).

## `<convey-bench>`

Up to `capacity` (default 3, whole number, at least 1) items side by side; placing one when full evicts the
oldest; placing one already there does nothing; an empty bench renders nothing. A slot is a button
("PR #1 on bench. Press to return to list"); pressing it, or Enter/Space, releases it
(`convey-bench-release`). The bench is a named group ("Working bench with 2 items") with a polite status
saying the same. `renderItem(item, release)` returns a `Node` or string. Height changes animate on `morph`
(Kotlin's `animateContentSize`), and not under `rest`.

## `<convey-return-pin>`

The rail of tabs: `pin(id, label, scrollFraction)` (clamped `0..1`, label trimmed, blank id or label
refused, re-pinning updates in place), `flatten(id)`, tabs ordered by fraction (stable). A tab is a button
"Return to X" and fires `convey-return`; as in Kotlin the caller flattens. Each tab carries
`--convey-return-pin-fraction` for a stylesheet that wants to place the rail along an edge.

**Parity.** `NaN` is refused (Kotlin's `coerceIn` would let it through). A flattened tab goes at once, as
in Kotlin.

## `<convey-baton>`

The durable-process handoff. `ConveyBatonState` is Kotlin's: `start` (blank id, label or origin key
refused; same id replaces; the act's id kept as `detail`), `handoff` (`in-place` only), `finishHandoff`
(`handing-off` only), `progress` (clamped, `null` indeterminate), `complete` (an `in-place` item is removed,
otherwise `done` with progress 1), `fail` (reason required, trimmed), `dismiss`. Pure functions:
`conveyBatonInterpolatedRect(origin, dock, t)` (`t` clamped), `conveyBatonAnnouncement(item)`
(the exact strings, ported from the tests).

The element hands off after `handoff-after-ms` (default 1200; `none` never), flies a capsule from the
origin's recorded bounds (`<convey-origin key>`) to the dock on `morph`, docks the item as a pill with a
trailing-edge `<convey-yield>`, shakes a pill that fails (`refuse`), and announces the latest item.
Events: `convey-baton-open` (then dismisses), `-retry`, `-cancel` (only with `cancellable`, Kotlin's
non-null `onCancel`), `-change`.

**Parity.** The percent in `Export PDF running 57 percent` is truncated from a 32-bit float product,
as Kotlin's `(it * 100f).toInt()`; a double product gives 56 for `0.57`. `Infinity` stands for
`Long.MAX_VALUE`, and any delay past the 2^31-1 ms a timer keeps means never (not "at once", which is what
`setTimeout` does with it). Kotlin's `conveyBatonDock()` modifier is an empty marker and `ConveyBatonDock`
the real slot; here the dock is one `part="dock"` in the host's shadow tree. With no recorded origin the item
still waits the flight's time before docking, as Kotlin does. Under `rest` the flight and shake do not play
and the item docks at once. The dock keeps `2.25rem` of room while an item is handing off.

## `<convey-thread>`

`ConveyThreadState(links)`: `gather(id)`, `release()`, `relatedTo(id)` (links count in both directions),
`postureOf(id)` = `neutral | anchor | related | receded` with the scales `1 / 1.015 / 1.005 / 0.985`
(`conveyThreadScale`). Rows are the descendants with `data-id`; each carries `thread-posture`, an outline
inside the row (2px primary anchor, 1px at 60% related) and a `scale`. Focus gathers, leaving releases,
holding a press for `hold-ms` (default 400, Compose's long-press time) gathers until it ends; `manual`
turns both off. Reduced motion: scale stays `1`, the outline stays.

**Parity.** Kotlin's modifier is applied per row and hosts no state; the element owns one and watches its
rows. The border is an outline (so it is drawn over the row's own background); a row carrying one gets
`10px` corners, Kotlin's border shape.

## Not run or not checked

Checked in headless Chromium by the browser tests and by a script against a build of the demo page: not
a real display, a screen reader, a touch device (the hold gesture was driven with synthetic pointer events
in unit tests) or a pointer drag.
