# Parity with convey

Goal: convey-web matches `convey` (HereLiesAz/convey) in vocabulary, rules and numbers, as custom
elements. Decided with the owner: **everything**, in tranches, one PR per tranche (or per few
elements), CI as the compiler and test runner, each tranche with tests, docs and a demo.

Convey 0.8.9 is the reference. Where a rule differs on purpose (the web platform, Compose
internals), `AGENTS.md`'s parity notes and each element's docs say so.

## Tranche A: recent convey changes on what exists (done, #34)

- [x] Corner families (`ConveyShapeSet` equivalent: control and surface; presets Pill, Soft, Organic,
      Rectangle; any custom pair) as CSS custom properties on `<convey-system>`, read by the components.
- [x] The chip's remove target, navigation pill and other round affordances follow the control shape.
- [x] Palette: every role as a CSS custom property with the reference defaults, overridable on `<convey-system>`.
- [x] `fontFamily` on the style, applied to text inside `<convey-system>`.
- [x] Chip outline on the visible chip, inside the 48 px touch-target box.
- [x] Docs (`docs/STYLE.md`), tests (unit and browser), demo (`demo/style.html`).

## Tranche B: the stateful elements (done)

- [x] State model: the nine states, labels, state motion, state host, Tell, input message, and the
      `ConveyStatefulElement` base (#38; `docs/STATES.md`)
- [x] Field, Stepper, Choice, Hold (#42; `docs/INPUTS.md`)
- [x] Notice, Sheet, Menu, Disclosure, and the base-class focus-ring fix (#43; `docs/OVERLAYS.md`)
- [x] Tabs, Rail, Fab, MorphControl (#44; `docs/NAVIGATION.md`)
- [x] Slider: orientation, locked ranges, elastic, keyboard steps, default label with the decimals a
      narrow range needs, idle wiggle with a shared registry, no jump on touch-down (#41; `docs/SLIDER.md`)
- [x] Each: semantics, keyboard, reduced motion, palette and shape families.

## Tranche C: the invention set (done)

- [x] C1: Checkpoint, Ledger, Receipt, Seal, Staging, Sweep (#39; `docs/INVENTIONS-C1.md`)
- [x] C2: Baton, Bench, Pleat, ReturnPin, Thread (#37; `docs/INVENTIONS-C2.md`)
- [x] C3: Delta, HorizonLine, Lens, Shortlist, Strata, Tradeoff (#35; `docs/INVENTIONS-C3.md`)
- [x] C4: Burn, Fidelity, Graft, Margin, Nucleation, Scope (#36; `docs/INVENTIONS-C4.md`)
- [x] C5: AttentionGrid, Chemistry, Prose, Sieve, TopographicalLayout, Tug (#40; `docs/INVENTIONS-C5.md`)
- [ ] InventionSupport as one shared helper module: each group wrote its helpers privately
      (`c3-support.ts`, `c4-support.ts`, `c5-support.ts`, and inline in C1/C2), so they are duplicated.
      Consolidating them is a refactor with no behaviour change; not done.

## Per tranche

- [x] Pure functions ported with the same numbers as convey and pinned with unit tests.
- [x] Browser tests for what needs a real layout, with a reduced-motion twin.
- [x] `AGENTS.md` and the README updated; the demos show the new elements.
- [x] CI green (`npm run build`, `npm test`) before every merge.

## Review

All three tranches are on `main`. Nothing was judged on a real display, at 390 px by eye, with a real
screen reader or on a physical touch device; the headless demo screenshots were the only look. Known,
documented gaps against convey:

- `ConveySweep` embeds a private minimal nucleation; hosting it on `<convey-nucleation>` is a clean-up.
- `playRefuseShake` in `escort.ts` still plays the older equal-time shake, where the state engine uses
  convey's 20/30/25/25 split; unifying them changes six elements' tested motion.
- Graft is the state, the relocation function and the seam only: convey's ghost outline and banner are
  documented there but drawn nowhere.
- The reference palette keeps this library's earlier hex values, not convey 0.8.9's M3 baseline steps, so
  the default look did not change.
- Several tests were made robust against slower CI runners (waiting for the redraw or for animations to
  settle instead of a fixed sleep). Assertions and tolerances are unchanged.
