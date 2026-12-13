# convey-web

A CSS/TypeScript design system built on the [Conveyance Manifesto](https://github.com/HereLiesAz/Conveyance).

The web-native counterpart to [`convey`](https://github.com/HereLiesAz/convey) (Compose
Multiplatform) — same vocabulary, same enforcement rules, framework-agnostic Web Components
instead of Compose composables.

**[Live demo →](https://hereliesaz.github.io/convey-web/)** — one small product built from this
package (not a catalogue of it): a black-on-black composer where Send is the only Heroic act,
sent messages can be recalled and pinned, and type alone carries the hierarchy. Built by [`.github/workflows/pages.yml`](.github/workflows/pages.yml)
from [`demo/index.html`](demo/index.html).

~~~ts
import { ConveyGrammar, ConveyWeightRegistry } from '@hereliesaz/convey-web'

const registry = new ConveyWeightRegistry()
registry.register(sendButtonId, 'heroic')
registry.register(cancelButtonId, 'heroic') // throws: a title is only a title when it is singular
~~~

~~~html
<convey-system>
  <convey-weight weight="heroic"><button>Send</button></convey-weight>
</convey-system>
~~~

## Why this exists

`convey` gives Compose apps the Manifesto's rules as compiler-adjacent constraints — motion
that must carry a declared meaning, hierarchy that reports a contested title, disabled controls and
confirm dialogs replaced by mechanisms that respect the person on the other end of the screen.
None of that reaches a web app. `convey-web` is the same argument, ported: not a component kit
first, enforcement first.

- **Motion means something, or it doesn't exist.** `ConveyGrammar` maps a `meaning` string to
  an `AnimationSpec` — `get()` throws on an undeclared meaning, at the call site. The default
  grammar has the same eleven meanings as `convey`'s, `refuse`, `yield` and `tell` included, and
  the library's own Refuse shake, Yield loop and Tell hints read them from the nearest
  `<convey-system>`. To change a few, start from `ConveyGrammar.Default.extend(...)` or build your
  own; a grammar that omits `refuse`, `yield` or `tell` falls back to the default's for those.
- **Hierarchy is enforced, not suggested.** `ConveyWeightRegistry` throws if a second visible
  `heroic` registers, and the whole visible outline is demoted one rung down the ladder either
  way. The declared `weight` is never rewritten: every element that registers a weight reflects
  the level it presents as `resolved-weight` (and paints from it where it paints by weight),
  `subscribe()` reports each change, and an
  element that is hidden or has no area does not occupy the heroic slot. No other level has a
  quota.
- **CSS has no spring easing, so this gives it one.** `springToLinearEasing()` samples the same
  damped-harmonic-oscillator model Compose's `spring()` animates and emits a CSS `linear()`
  easing function — spring motion via a declarative `transition`, no per-frame JS.

## Acts first

The same Act model as the canon's reference library (`conveyance-core`): declare what a person
can do and what it changes, and the offer derives its emphasis, its gate and escort, its motion
meaning and its reversal instead of taking them as loose attributes.

~~~ts
import { ConveyAct, ConveyActGate } from '@hereliesaz/convey-web'

const restore = ConveyAct.create({ id: 'message.restore', subject: 'message.41', into: 'inbox' })
offer.act = ConveyAct.destroy({
  id: 'message.delete',
  subject: 'message.41',
  target: 'inbox',
  inverse: restore, // required: leaving it out does not compile, and throws for plain JS
  emphasis: 'secondary',
  requires: [new ConveyActGate('owner', 'owner-field', () => isOwner())],
})
offer.addEventListener('convey-invoke', (e) => {
  const { reversal } = e.detail // a reversible destroy must sit inside a <convey-reversal>
  reversal.state.destroy(reversal.item)
})
~~~

~~~html
<convey-reversal label="Message">
  <div slot="content"><convey-offer purpose="Delete"><span slot="invite">Delete</span></convey-offer></div>
</convey-reversal>
~~~

A destruction with nothing to bring it back is declared with `ConveyAct.destroyIrreversibly`.
The reversal's window comes from the act's scope (10 s for an item) unless the page sets
`window-ms`. Verbs whose meaning this library's grammar does not have (create, destroy,
alter, send) carry no meaning rather than a borrowed one; see [AGENTS.md](AGENTS.md).

## Getting started

~~~bash
npm install @hereliesaz/convey-web
# or straight from git -- `prepare` builds dist/ on install
npm install github:HereLiesAz/convey-web#<tag>
~~~

~~~ts
import '@hereliesaz/convey-web/style.css'
import { ConveyMotion, springToLinearEasing } from '@hereliesaz/convey-web'

el.style.transitionTimingFunction = springToLinearEasing(ConveyMotion.Snappy)
~~~

Motion respects the person's `prefers-reduced-motion` setting. `ConveyMotionPolicy` maps it to
a `rest` level at which nothing animates and every change still lands; your own code can ask for
less motion with `ConveyMotionPolicy.set('source', 'economy' | 'rest')`.

Custom elements register as the package is imported, so markup that was parsed first works, and
importing the package on a server does not throw.

To work on the library: `npm ci`, `npx playwright install chromium`, then `npm test`.

See [AGENTS.md](AGENTS.md) for the full module shape and build instructions.

## Style

`<convey-system>` carries convey's style levers: `shape` (the corner family: `pill`, the default, `soft`,
`organic`, `rectangle`, or any two shapes such as `"large, none"`), `palette` (colour overrides by role,
as JSON) and `font-family`. They are published as CSS custom properties, so they also work from a
stylesheet; set none and every element looks as it always did. `<convey-chip>` takes `outline-color` and
`outline-width`, drawn on the visible chip rather than its 48dp touch target.

~~~html
<convey-system shape="soft" palette='{"surface":"#0b0b0b"}' font-family="Georgia, serif">
  <convey-chip clickable selected outline-color="#ececec">Draft</convey-chip>
</convey-system>
~~~

Details, which elements follow which shape and how this differs from convey: [docs/STYLE.md](docs/STYLE.md).
Live: [demo/style.html](demo/style.html).

Tranche C, group C5 (`<convey-sieve>`, `-tug`, `-chemistry`, `-prose`, `-attention-grid`, `-topographical-layout`): [docs/INVENTIONS-C5.md](docs/INVENTIONS-C5.md), live at [demo/inventions-c5.html](demo/inventions-c5.html).
Authoring elements (`<convey-margin>`, `-fidelity`, `-scope`, `-graft`, `-nucleation`, `-burn`): [docs/INVENTIONS-C4.md](docs/INVENTIONS-C4.md), live at [demo/inventions-c4.html](demo/inventions-c4.html).
Tranche C, group C3 (`<convey-lens>`, `-shortlist`, `-tradeoff`, `-delta`, `-horizon-line`, `-strata`): [docs/INVENTIONS-C3.md](docs/INVENTIONS-C3.md), live at [demo/inventions-c3.html](demo/inventions-c3.html).
## States

The state model convey's stateful elements are built on: nine states (`rest`, `pressed`, `focused`,
`selected`, `blocked`, `yielding`, `settled`, `refused`, `residue`) and nothing "disabled". A control that
cannot act is `blocked`: it leans toward its gate, stays operable, and shakes once and says why in place when
pressed. A control that is working is `yielding`: it compresses and fills where it is, with no spinner.

~~~ts
import { ConveyStatefulElement, ConveyState, labelForState, acceptsAct } from '@hereliesaz/convey-web'

acceptsAct(ConveyState.Blocked) // false: a press refuses instead
labelForState({ rest: 'Send', blocked: 'Needs a recipient' }, 'refused') // 'Needs a recipient'
~~~

~~~html
<!-- one element that becomes the check mark, not a spinner swapped in -->
<convey-state-host state="idle"> ... </convey-state-host>

<!-- a gesture taught once, shorter each time it is used, then never again -->
<convey-tell practice-key="inbox.archive" labels='{"rest":"Swipe to archive"}'> ... </convey-tell>
~~~

It ships the model, `ConveyStatefulElement` (the base the stateful elements will extend), `<convey-state-host>`,
`<convey-tell>` and `<convey-input-message>`; the notice, sheet, menu, disclosure, tabs, rail, fab, morph control
and slider are still to come (the field, stepper, choice and hold are in the inputs, below). Motion honours `ConveyMotionPolicy` and
`prefers-reduced-motion`: nothing plays and every change still lands. Details, the numbers, and how this differs
from convey: [docs/STATES.md](docs/STATES.md). Live: [demo/states.html](demo/states.html).

The first elements built on it, `<convey-field>`, `<convey-stepper>`, `<convey-choice>` and `<convey-hold>`: [docs/INPUTS.md](docs/INPUTS.md). Live: [demo/inputs.html](demo/inputs.html).

The navigation elements `<convey-tabs>`, `<convey-rail>`, `<convey-fab>` and `<convey-morph-control>`: [docs/NAVIGATION.md](docs/NAVIGATION.md). Live: [demo/navigation.html](demo/navigation.html).
The overlays, `<convey-notice>`, `<convey-sheet>`, `<convey-menu>` and `<convey-disclosure>`: [docs/OVERLAYS.md](docs/OVERLAYS.md). Live: [demo/overlays.html](demo/overlays.html).

`<convey-tell>` and `<convey-input-message>`; the field, stepper, choice, hold, notice, sheet, menu, disclosure,
tabs, rail, fab, morph control and slider are still to come. Motion honours `ConveyMotionPolicy` and
`prefers-reduced-motion`: nothing plays and every change still lands. Details, the numbers, and how this differs
from convey: [docs/STATES.md](docs/STATES.md). Live: [demo/states.html](demo/states.html).

<!-- slider:begin -->
`<convey-slider>`: value, orientation, locked ranges, no-jump touch, idle wiggle: [docs/SLIDER.md](docs/SLIDER.md). Live: [demo/slider.html](demo/slider.html).
<!-- slider:end -->

## Typeface

[Azrienoch](https://github.com/HereLiesAz/Azrienoch) is this library's official typeface — a
multiplex variable font (SIL OFL 1.1): one family exposing `wght`/`wdth`/`SERF`/`GRAD` as live
axes instead of a family per weight or style. It ships with this package at
`fonts/Azrienoch-VF.woff2`.

~~~ts
import { ConveyType, fontVariationSettings, toFontFaceCss } from '@hereliesaz/convey-web'

document.head.insertAdjacentHTML('beforeend', `<style>${toFontFaceCss('/fonts/Azrienoch-VF.woff2')}</style>`)
document.body.style.fontFamily = ConveyType.FontFamily
el.style.fontVariationSettings = fontVariationSettings({ Weight: 700, Serif: 100 })
~~~

The [live demo](https://hereliesaz.github.io/convey-web/) renders entirely in Azrienoch.

## Kinetic typography

A separate entry point — deterministic verb/noun classification (Simplified Lesk word-sense
disambiguation) over real Princeton WordNet 3.0 + VerbNet 3.3 data drives per-word kinetic
typography and a from-scratch 2D force-physics simulation, the same subsystem as `convey`'s own
`ConveyVerb`/`ConveyNoun`/`ConveyKineticText`/`ConveySvoScene`. Opt-in: its data (~1.5MB verb,
~10MB noun) is never part of the default bundle. Both licences travel with it in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

~~~ts
import { loadConveyVerbData, loadConveyNounData } from '@hereliesaz/convey-web/kinetic'

await Promise.all([loadConveyVerbData(), loadConveyNounData()])
~~~

~~~html
<convey-svo-scene sentence="The cheetah chased the gazelle"></convey-svo-scene>
~~~

Try it live in the [demo](https://hereliesaz.github.io/convey-web/), a composer: the verb data
loads on your first keystroke and each message you send renders through
`<convey-kinetic-sentence>`, so the words the classifier reads as verbs move. Motion follows
`ConveyMotionPolicy` (and `prefers-reduced-motion`), and a failed data load leaves the messages
readable and is retried on the next send.

## What's actually here today

**Built, tested:** the tokens (`ConveyMotion`/`Shape`/`Color`/`Size`), `ConveyGrammar`, and
`ConveyWeight` enforcement layer; every component from `convey`'s first concrete-visual-
component batch — `<convey-avatar>`, `<convey-badge>`, `<convey-card>`, `<convey-chip>`,
`<convey-list-item>`, `<convey-navigation-bar>`, `<convey-segmented-control>`,
`<convey-switch>`, `<convey-top-bar>` (with convey's corner families, palette and `fontFamily` on
`<convey-system>`, and the chip outline: see [docs/STYLE.md](docs/STYLE.md)); all six framework-named "Replaces X" mechanisms —
`<convey-escorted>`, `<convey-reversal>`, `<convey-yield>`, `<convey-migration>`,
`<convey-offer>`, `<convey-enter>`; six mechanisms invented here: `<convey-fuse>` (an irreversible
act settles at once while a fuse burns along its own edge; touch to revert, burn-out commits),
`<convey-shoal>` (selection without checkboxes: selected rows lean into one mass, shared acts grow
from its edge, a bulk destroy leaves one Ghost as thick as the count),
`<convey-summons>` (no command palette: typing lifts every matching act where it lives and recedes
the rest, choosing escorts to the real control until practice says you are fluent, and an unknown
word can resolve through WordNet), `<convey-tether>` (no offline banner: a network act sent
offline hangs short of its destination on a slack line, the lines tighten on reconnect, a refusal
comes home with its reason, and pulling an item back cancels it), `<convey-dog-ear>` (no "Discard
unsaved changes?": leaving with edits folds the row's corner over a draft kept by value; re-enter to
resume, press the fold flat to save, tear it off to discard, and the torn corner undoes) and
`<convey-palimpsest>` (no sync-conflict modal: only the fields two versions disagree on print twice,
out of register; drag one impression into register to keep it, and the other stays as a Ghost); `<convey-scrub-field>` (a number
you drag: the finger pulls a dot out of the field on a line, and on release the dot lingers,
springs home and the field gulps it; a tap types a number; at parity with `convey`'s
`ConveyScrubField`); Employment (`employment.four-jobs`)/Practice-decay (`practice.decay`) enforcement; the
remaining supporting primitives — `ConveyAffordance`, `ConveyInteraction`, `ConveyTransform`,
`ConveyMorph`, `ConveyLife`; the WordNet/VerbNet-backed kinetic-typography layer described
above; and `ConveyType`, this library's official typeface. Ported from `convey`'s Kotlin source
and checked against it where that is practical (the lexicon blobs are diffed by
`scripts/lexicon-parity.mjs`). Also the Act model (`ConveyAct`, ported from `conveyance-core`)
that `<convey-offer act>` builds from. The state model (see [States](#states)) is built, without the elements
that will extend it. `npm test` runs 1099 unit tests, 189 tests in headless Chromium
(upgrade order, real animations, layout, keyboard and form behaviour, reduced motion) and a
package check (export map, tarball contents, Node import, published types).

Two honest, documented gaps within what's built: `ConveyMorph` uses CSS's native shape
interpolation rather than a from-scratch path-sampling engine (fewer shape-pair transitions
than the Kotlin original), and the kinetic layer's data-generation pipeline is a reconstruction
of `convey`'s own undocumented generator script rather than a port of it (that script was never
checked into the Kotlin repo); it matches the sibling's data on all but 10 refined verb senses. See [AGENTS.md](AGENTS.md) and
[`src/kinetic/data/README.md`](src/kinetic/data/README.md) for the honest current-state
accounting.

Commitment elements (`<convey-ledger>`, `<convey-checkpoint>`, `<convey-staging>`, `<convey-seal>`, `<convey-receipt>`, `<convey-sweep>`): [docs/INVENTIONS-C1.md](docs/INVENTIONS-C1.md), live in [demo/inventions-c1.html](demo/inventions-c1.html).
Master-detail inventions (`<convey-pleat>`, `<convey-bench>`, `<convey-return-pin>`, `<convey-baton>`, `<convey-thread>`): see [docs/INVENTIONS-C2.md](docs/INVENTIONS-C2.md).

## License

[Apache License 2.0](LICENSE).
