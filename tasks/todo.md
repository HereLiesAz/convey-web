# Parity with convey

Goal: convey-web matches `convey` (HereLiesAz/convey) in vocabulary, rules and numbers, as custom
elements. Decided with the owner: **everything**, in tranches, one PR per tranche (or per few
elements), CI as the compiler and test runner, each tranche with tests, docs and a demo.

Convey 0.8.9 is the reference. Where a rule differs on purpose (the web platform, Compose
internals), say so in `AGENTS.md`'s parity notes, as the existing ones do.

## Tranche A: recent convey changes on what exists

- [ ] Corner families: a `ConveyShapeSet` equivalent (control, surface; presets Pill, Soft,
      Organic, Rectangle; custom pair) as CSS custom properties on `<convey-system>`, read by the
      existing components (avatar, badge, card, chip, list-item, navigation-bar, segmented-control,
      switch, top-bar, scrub-field).
- [ ] The chip's remove target, navigation pill and other round affordances follow the control shape.
- [ ] Palette: `ConveyPalette` roles as CSS custom properties with the reference defaults;
      every component and `styles.css` reads them instead of fixed values; overrides on
      `<convey-system>` (attribute or property).
- [ ] `fontFamily` on the style (custom property), applied to text inside `<convey-system>`.
- [ ] Chip `outline`: an outline on the visible chip inside the touch-target box, not the box.
- [ ] Docs (AGENTS.md parity notes, README), tests (unit + browser), demo.

## Tranche B: the stateful elements convey has and convey-web lacks

State model first: `ConveyState` (rest, focused, pressed, selected, blocked, yielding, settled,
refused, residue), `ConveyLabels`, state motion, and the state host.

- [ ] State, StateMotion, StateHost, Tell
- [ ] Field, Stepper, Choice, Hold
- [ ] Notice, Sheet, Menu, Disclosure
- [ ] Tabs, Rail, Fab, MorphControl
- [ ] Slider: orientation, locked ranges, elastic, keyboard steps, default label with the decimals a
      narrow range needs, idle wiggle with a shared registry (one at a time, quiet gap after each)
- [ ] Each: semantics, keyboard, reduced motion, palette and shape families from the start.

## Tranche C: the invention set

- [ ] AttentionGrid, Baton, Bench, Burn, Checkpoint, Chemistry, Delta, Fidelity, Graft
- [ ] HorizonLine, Ledger, Lens, Margin, Nucleation, Pleat, Prose, Receipt, ReturnPin
- [ ] Scope, Seal, Shortlist, Sieve, Staging, Strata, Sweep, Thread, TopographicalLayout
- [ ] Tradeoff, Tug, InventionSupport (shared helpers)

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
