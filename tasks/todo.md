# Parity with convey

Goal: convey-web matches `convey` (HereLiesAz/convey) in vocabulary, rules and numbers, as custom
elements. Decided with the owner: **everything**, in tranches, one PR per tranche (or per few
elements), CI as the compiler and test runner, each tranche with tests, docs and a demo.

Convey 0.8.9 is the reference. Where a rule differs on purpose (the web platform, Compose
internals), say so in `AGENTS.md`'s parity notes, as the existing ones do.

## Tranche A: recent convey changes on what exists

- [x] Corner families: a `ConveyShapeSet` equivalent (control, surface; presets Pill, Soft,
      Organic, Rectangle; custom pair) as CSS custom properties on `<convey-system>`, read by the
      existing components (avatar, badge, card, chip, list-item, navigation-bar, segmented-control,
      switch, top-bar, scrub-field).
- [x] The chip's remove target, navigation pill and other round affordances follow the control shape.
- [x] Palette: `ConveyPalette` roles as CSS custom properties with the reference defaults;
      every component and `styles.css` reads them instead of fixed values; overrides on
      `<convey-system>` (attribute or property).
- [x] `fontFamily` on the style (custom property), applied to text inside `<convey-system>`.
- [x] Chip `outline`: an outline on the visible chip inside the touch-target box, not the box.
- [x] Docs (AGENTS.md parity notes, README), tests (unit + browser), demo.

## Tranche B: the stateful elements convey has and convey-web lacks

State model first: `ConveyState` (rest, focused, pressed, selected, blocked, yielding, settled,
refused, residue), `ConveyLabels`, state motion, and the state host.

- [x] State, StateMotion, StateHost, Tell (PR "B1": `state.ts`, `state-motion.ts`, `stateful.ts`, `state-host.ts`, `tell.ts`, `input-message.ts`; `docs/STATES.md`)
- [x] Field, Stepper, Choice, Hold (PR "B2": `field.ts`, `stepper.ts`, `choice.ts`, `hold.ts`; `docs/INPUTS.md`)
- [ ] Field, Stepper, Choice, Hold
- [x] Notice, Sheet, Menu, Disclosure (PR "B3": `notice.ts`, `sheet.ts`, `menu.ts`, `disclosure.ts`; `docs/OVERLAYS.md`)
- [ ] Tabs, Rail, Fab, MorphControl
- [x] Tabs, Rail, Fab, MorphControl (PR "B4": `tabs.ts`, `rail.ts`, `fab.ts`, `morph-control.ts`; `docs/NAVIGATION.md`)
- [ ] Slider: orientation, locked ranges, elastic, keyboard steps, default label with the decimals a
- [x] (B2, `docs/SLIDER.md`) Slider: orientation, locked ranges, elastic, keyboard steps, default label with the decimals a
      narrow range needs, idle wiggle with a shared registry (one at a time, quiet gap after each)
- [ ] Each: semantics, keyboard, reduced motion, palette and shape families from the start.

## Tranche C: the invention set

- [ ] ~~AttentionGrid~~ (C5), Baton, Bench, Burn, Checkpoint, ~~Chemistry~~ (C5), Delta, Fidelity, Graft
- [ ] HorizonLine, Ledger, Lens, Margin, Nucleation, Pleat, ~~Prose~~ (C5), Receipt, ReturnPin
- [ ] Scope, Seal, Shortlist, ~~Sieve~~ (C5), Staging, Strata, Sweep, Thread, ~~TopographicalLayout~~ (C5)
- [ ] Tradeoff, ~~Tug~~ (C5), InventionSupport (shared helpers)
- [ ] AttentionGrid, Baton, Bench, Burn, Checkpoint, Chemistry, Delta, Fidelity, Graft
- [ ] HorizonLine, Ledger, Lens, Margin, Nucleation, Pleat, Prose, Receipt, ReturnPin
- [ ] Scope, Seal, Shortlist, Sieve, Staging, Strata, Sweep, Thread, TopographicalLayout
- [ ] Tradeoff, Tug, InventionSupport (shared helpers)
- [x] C4 (Margin, Fidelity, Scope, Graft, Nucleation, Burn): `docs/INVENTIONS-C4.md`, `demo/inventions-c4.html`; tick them in the lists above when merged
- [ ] AttentionGrid, Baton, Bench, Burn, Checkpoint, Chemistry, ~~Delta~~ (done in C3), Fidelity, Graft
- [ ] ~~HorizonLine~~ (C3), Ledger, ~~Lens~~ (C3), Margin, Nucleation, Pleat, Prose, Receipt, ReturnPin
- [ ] Scope, Seal, ~~Shortlist~~ (C3), Sieve, Staging, ~~Strata~~ (C3), Sweep, Thread, TopographicalLayout
- [ ] ~~Tradeoff~~ (C3), Tug, InventionSupport (shared helpers)

## Per tranche

- [ ] Port the pure functions with the same numbers as convey, and pin them with unit tests.
- [ ] Browser tests for what needs a real layout (touch targets, outlines, focus rings).
- [ ] `AGENTS.md` and README updated; the demo shows the new elements.
- [ ] CI green (`npm run build`, `npm test`) before merge; say plainly what was not run.

## Review

(Filled in as tranches land.)

<!-- tranche C1 (begin) -->
- [x] C1 of Tranche C: Checkpoint, Ledger, Receipt, Seal, Staging, Sweep (`src/{checkpoint,ledger,receipt,seal,staging,sweep}.ts`;
      `docs/INVENTIONS-C1.md`; `demo/inventions-c1.html`). Tick the matching names in the Tranche C list above when the whole
      tranche lands.
<!-- tranche C1 (end) -->
- Tranche C2 ported (docs/INVENTIONS-C2.md): [x] Baton, [x] Bench, [x] Pleat, [x] ReturnPin, [x] Thread (unit and browser tests, demo/inventions-c2.html).
**Tranche A** (corner families, palette, `fontFamily`, chip outline; `docs/STYLE.md`) landed in #34.

**Tranche B, state model** (this change): the nine states, labels and the in-place reason, the controller,
the state engine (lean, squeeze, shake, overshoot, yield fill, focus ring), `<convey-state-host>`,
`<convey-tell>` and `<convey-input-message>`, and `ConveyStatefulElement`, the base the later elements extend
(`state`, `labels`, never `disabled`, `aria-description` and a live region for the reason, jobs). Done on the
repo's own machinery: `safeAnimate`/`animateChange` for reduced motion, `decayed` and the practice registry
(now ambient on `<convey-system>`) for the Tell. Tests: 1288 pass (1099 unit, 160 Chromium, 29 reduced-motion).
Not done, on purpose: the stateful elements themselves; unifying `escort.ts`'s `playRefuseShake` with the
engine's 20/30/25/25 shake (it changes six elements' tested motion; noted in the parity notes); not checked on a
real display, at 390px by eye, or with a real touch.

<!-- B2 inputs: begin -->
**Tranche B, inputs** (stacked on the state model): `<convey-field>`, `<convey-stepper>`, `<convey-choice>` (with
`<convey-option>`) and `<convey-hold>`, with convey's pure functions ported 1:1 and pinned with its own test cases
(`conveyFieldLook`, `stepperResolve`, `conveyChoiceTap`, `ConveyHoldTimer` and the rest), the elements tested in jsdom,
and Chromium tests for layout, animation, keyboard and a reduced-motion variant. `docs/INPUTS.md`, `demo/inputs.html`.
Not checked on a real display, at 390px by eye, with a real touch hold, or with a screen reader. Known differences are
in `AGENTS.md` (the parity notes for the inputs) and `docs/INPUTS.md`.
<!-- B2 inputs: end -->
