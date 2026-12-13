# The commitment elements (tranche C1)

The web port of six of convey's invented elements for multi-step commitment and master-detail work:
`ConveyLedger`, `ConveyCheckpoint`, `ConveyStaging`, `ConveySeal`, `ConveyReceipt` and `ConveySweep`.
Reference: convey's `ConveyLedger.kt`, `ConveyCheckpoint.kt`, `ConveyStaging.kt`, `ConveySeal.kt`,
`ConveyReceipt.kt` and `ConveySweep.kt` under `convey/src/commonMain/.../foundation/`, and its
`ConveyCommitmentTest` and `ConveyMasterDetailTest`. Shown live in
[`demo/inventions-c1.html`](../demo/inventions-c1.html) (the Pages workflow copies it beside `index.html`).

Each is its own module, with the pure rules exported and unit-tested one for one against convey's
numbers:

| Tag | Module | Pure functions and state |
| --- | --- | --- |
| `<convey-ledger>` | `src/ledger.ts` | `conveyLedgerSummary`, `ConveyLedgerState` |
| `<convey-checkpoint>` | `src/checkpoint.ts` | `conveyCheckpointBadge`, `conveyCheckpointStateDescription`, `conveyCheckpointTone`, `ConveyCheckpointState` |
| `<convey-staging>` | `src/staging.ts` | `conveyStagingPartition`, `conveyStagingAnnouncement`, `conveyStagingHeldLabel`, `ConveyStagingState` |
| `<convey-seal>` | `src/seal.ts` | `conveySealDurationMillis`, `conveySealProgress`, `ConveySealState` |
| `<convey-receipt>` | `src/receipt.ts` | `conveyReceiptDescription`, `conveyReceiptShowsUndo`, `ConveyReceiptState` |
| `<convey-sweep>` | `src/sweep.ts` | `conveySweepRowPadding`, `conveySweepFrontRadius`, `ConveySweepState` |

Every state class has `onChange(listener)` returning an unsubscribe, as `ConveyReversalState` does, and every
element takes its state through a `state` property (it makes a private one when given none). Colours, corners and
the typeface come from `<convey-system>` (`ConveyColorVar`, `followShape`; see [STYLE.md](STYLE.md)): the surfaces
that are read (ledger, checkpoint, staging lanes, receipt card) follow the `surface` corner, the seal follows the
`control` corner, and each falls back to convey's own radius, so the default `pill` family is exactly the Kotlin look.
Motion is the grammar's, through `safeAnimate` and `animateChange`, so `rest` (reduced motion) skips all of it.

## `<convey-ledger>`

A live running consequence spine. `state.put(entry)` inserts a line at the end or replaces the one with that `id`
where it stands; `remove(id)`, `entry(id)`. A changed value cross-fades (`confirm`). With no entries the host is
`display: none`. Accessibility is Kotlin's merged node: the visible lines are `aria-hidden` and one
`role="status"` carries `conveyLedgerSummary(entries)` ("Subtotal: $400, Total: $450").

## `<convey-checkpoint>`

Non-linear stages. Attributes `stage-id`, `label`, `satisfied`, `summary` (Kotlin's `committedSummary`),
`missing-reason`; the `stage` property reads and writes them. A shared `ConveyCheckpointState` holds which stage is
open (`open`, `toggle`, `escortToFirstUnmet(stages)`, `allSatisfied(stages)`). The header is a `<button
aria-expanded>`; the badge is the committed fact or the missing reason ("Ready" / "Needed" when there is neither),
and Kotlin's `stateDescription` ("ready: Portland, OR", the reason, "incomplete") is its description. The body
opens with `reveal` and closes with `dismiss`. Event `convey-checkpoint-toggle` `{ id, open }`.

## `<convey-staging>`

Ready and held lanes. `conveyStagingPartition` splits in order; `state.canCommitReady` says whether anything can go
now (the page owns the commit button, as Kotlin's caller does). A held row is a button
("Worker held: Missing secret. Press to resolve"); pressing fires `convey-staging-resolve` `{ item }`. Rows are
reused by `id`, so focus survives an update. A polite live region says "1 ready, 1 held back". There is no motion,
as in Kotlin.

## `<convey-seal>`

The press is derived from the act, never chosen: `light` 0 ms, `medium` 450, `heavy` 900 when reversible and 1600
when not. With no `act` the control is a plain tap. The fill is measured in 30 ms steps from the clock (so a busy
frame does not stretch the press) and follows the `confirm` meaning when it moves for any reason but the press
itself; under `rest` it steps. Letting go early drops the fill and seals nothing. Event `convey-seal` `{ act }`;
`reset()` makes it pressable again; under motion a seal pulses `navigator.vibrate(20)` (the commit voice).

## `<convey-receipt>`

The default slot is the drafting surface; in any other phase (`sealed`, `settled`, `reversed`) it gives way, in
place, to a card. `reversible` shows Undo while `sealed` (Kotlin's `onReverse != null`); pressing it calls
`state.reverse()` and fires `convey-reverse`. The fold animates the host's height and the card's arrival (`morph`).
The `label` attribute is Kotlin's `title` (`title` is a native tooltip on any element).

## `<convey-sweep>`

`posture="triage" | "deep"`, reflected. The host hands its content `--convey-sweep-row-padding` (6px / 16px, from
`conveySweepRowPadding`). Entering triage grows a front (a circle) from the seed, ringed while it grows (`reveal`),
tinted at 8% primary once landed, with a 2px primary outline inside the host; going back to deep melts at once.
`toggle(event)` takes the press as its seed, and with a keyboard-made click the control that was pressed. Event
`convey-sweep-change` `{ posture }`.

## Where this differs from convey

Documented on purpose, here and in the `AGENTS.md` section for these elements.

- **Shape families.** convey hard-codes `RoundedCornerShape(12.dp)` (14 for the receipt) in all six; the web
  elements follow the `surface` corner (the seal the `control` corner) and fall back to the same radius. Only a
  non-default family changes anything.
- **Checkpoint: only the header toggles, and closed content stays in the DOM.** In Kotlin the whole column is
  `clickable`, so pressing inside an open stage's content folds it; and under `rest` its content is removed from the
  composition. Both would lose work on the web (a field in the stage), which the element exists not to do, so the
  content is hidden, not removed, and a press inside it does nothing to the stage.
- **Receipt keeps the drafting surface in the DOM**, hidden while folded, instead of recomposing it. What was typed
  is there after `reset()`.
- **Seal: keyboard and assistive technology.** Kotlin's held press is pointer-only. Here Enter or Space held on the
  focused control is the same hold (a keyup before the time seals nothing), and a click with no press before it (a
  screen reader's activation) runs the hold on its own for the same duration, so assistive technology pays the same
  inertia; Escape or leaving the control cancels. The press is timed by the clock, where Kotlin counts 30 ms delays.
- **Seal with no act** is a tap; in Kotlin `act` is required.
- **Ledger, receipt, staging live regions** are separate `role="status"` elements next to the visible content, where
  Kotlin sets `liveRegion` on the node itself (the web has no such node-level merge that also keeps a button inside
  reachable). The words are Kotlin's.
- **Sweep is hosted on the real nucleation.** `ConveySweepState.nucleation` is a `ConveyNucleationState<ConveyPosture>`
  and the element wraps its slot in a `<convey-nucleation>`, as Kotlin hosts on `ConveyNucleationHost`; the front,
  ring, tint and live region are the nucleation's. Differences that follow: the outline is drawn while the mode is
  solid (not while the front is still growing), and Escape or a melt past the threshold also leaves triage.
  Sweep shows only triage's
  announcement ("Entered Triage mode") and says nothing for deep, as Kotlin's host does.
- **Sweep's seed** is in client coordinates (Kotlin's is root coordinates), and by default the host's top-left corner
  (Kotlin's `Offset.Zero`). Content adapts through `--convey-sweep-row-padding` or the `posture` attribute, since a
  custom element cannot take a `content(posture)` lambda.
- **Employment.** Each declares the jobs convey's `conveyEmploymentOf` lists (declared plus derived; this port derives
  none, so all are declared). Sweep takes the five of the nucleation host it is built on.

## Not checked

A real screen reader, a real touch long press on the seal, and a real display. The browser tests run headless
Chromium, with the real pointer and keyboard where Playwright makes them (Enter held on the seal, Enter on a
header) and dispatched pointer events for the press.
