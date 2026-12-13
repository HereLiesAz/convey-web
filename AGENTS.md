## Workflow outcomes and events

Before polling GitHub, read what the repo already records.

- **Where to look:** `.github/workflows/README.md` has a table with one outcome badge per workflow (Execution: Central or Local). Each badge URL on `workflows.hereliesaz.workers.dev` returns the latest outcome. Append `&view=run` for the run itself.
- **Logs:** per-run `outcome.json` and `logs.zip` live on the `workflow-outcomes` branch under `runs/<run-id>/<attempt>/`. Fetch the branch and read them before guessing why a run failed. Central hand-off runs are trackers, not execution.
- **Hooking in:** do not poll or sleep. Subscribe to the PR (`subscribe_pr_activity`). CI results, reviews and comments arrive as events. When nothing is left to do, end your turn. An event wakes you.
- **Bots:** summaries and "review unavailable" notices are information, not tasks. Act only on a finding you have verified.
- **Honesty:** if you could not run a check, say so. A pending check is not a passing one.

# convey-web

TypeScript + native Web Components implementation of the [Conveyance Manifesto](https://github.com/HereLiesAz/Conveyance/)
— the web-native counterpart to [`convey`](https://github.com/HereLiesAz/convey) (Compose
Multiplatform). Framework-agnostic on purpose: it ships as plain custom elements plus CSS custom
properties, so it drops into vanilla HTML, React, Vue, Svelte, or anything else without forcing a
framework choice.

## Building

~~~
npm install
npm run build        # tsc --noEmit (library, then test/types), then vite library build -> dist/
npm test             # vitest (all three projects), then scripts/verify-package.mjs
npm run typecheck    # tsc --noEmit only: tsconfig.json, then tsconfig.types.json (test/types)
npm run test:unit    # the jsdom project only
npm run test:browser # the real-Chromium project only
npm run test:package # pack the tarball and check it, against the current dist/
~~~

`test/types/*.ts` are type-level tests (`// @ts-expect-error` lines that must stay compile
errors, such as a `ConveyAct.destroy` with no inverse); Vitest does not run them, `tsconfig.types.json`
typechecks them as part of `typecheck` and `build`.

`npm test` needs a Chromium that Playwright can launch; its `pretest` (`scripts/ensure-chromium.mjs`) installs one when none is present, because the central hand-off workflow runs only `npm ci`, `npm run build` and `npm test`.
It runs three Vitest projects (`vitest.config.ts`): `unit` (jsdom, `test/`), `browser` (headless
Chromium, `test-browser/`) and `browser-reduced-motion` (the same engine with
`prefers-reduced-motion: reduce` on, for `test-browser/*.reduced.test.ts`). Then
`scripts/verify-package.mjs` packs the tarball (the `prepare` script builds first) and checks
that every `package.json` export target exists, that no data `.map` ships, that Node can
import `dist/convey-web.js` and `dist/kinetic.js` (importing on a server must not throw), and
that a scratch TypeScript consumer compiles against the packed types with `skipLibCheck: false`.

CI: `.github/workflows/ci.yml` runs `npm ci`, installs Chromium, then `npm run build` and
`npm test`, and last calls `HereLiesAz/workflows`' `ci-report` action. That call is what declares
it as this repository's own CI to the central workflow sync: under `HereLiesAz/workflows`'
`docs/WORKFLOW_POLICY.md` any other workflow file the central registry does not know is refused,
and one refused file fails the sync of the whole repository. Its `cancel-in-progress` stays
`false`, since the central Worker cancels superseded runs. `.github/workflows/build.yml` is a centrally managed hand-off stub: it runs
nothing itself and only points at a result that `HereLiesAz/workflows` reports as a commit
status, so it is not evidence that this repository's tests ran. `pages.yml` builds and
deploys the demo. `jules-review.yml`/`jules-triage.yml` are `workflow_call`-only (no caller in
this repository); they only run for `OWNER`/`MEMBER`/`COLLABORATOR` authors and hand the
author's text to the agent as delimited untrusted data.

## Demo / repo page

[`demo/index.html`](demo/index.html) is a plain, framework-free page that is itself one product
built from the library, not a catalogue of it: a composer, black on black (a `#000` page, `#0b0b0b`
message surfaces, one ink colour), with Azrienoch's size, `wght` and `wdth` carrying all of the
hierarchy; no colour marks rank. The first screen is one huge empty line (an autofocused, labelled
`<textarea>`) and nothing else. Typing reveals the `To` field and Send, a `<convey-offer>` built from
`ConveyAct.send` with `emphasis: 'heroic'` (the only Heroic act on the page) and one `ConveyActGate`
whose `livesAt` is the `<convey-gate-location identity="recipient">` around `To`: Send does not exist
until there is text, and with text but no recipient it exists and a press refuses and escorts to the
field instead of looking disabled. Enter sends from either field (Shift+Enter is a new line in the
message) by pressing the offer, so the keyboard path escorts too. A sent message grows out of the
line it was typed on (the composer's rectangle is registered in the `<convey-system>`'s origin
registry and the message enters through `<convey-enter>`) into the thread below, newest first. Each
message sits in a `<convey-reversal>` of its own `ConveyReversalState`; its Recall offer is a
`ConveyAct.destroy` whose inverse is a `create` back into the thread, so recalling leaves a residue
in place (window from `reversalWindowMillis`, 10 s) and the draft and recipient return to the
composer line, which re-enters growing from the message. Restoring the residue puts the message
back and clears the draft it had left; sending again commits any pending recall. Pin is a
`ConveyAct.alter` that switches the message's `<convey-weight>` between `secondary` and `heroic`.
The thread has its own `ConveyWeightRegistry({ enforce: false })` (provided on the list with
`provideWeightRegistry`), separate from the page registry Send claims Heroic in, and the page styles
`convey-weight[resolved-weight]`: a second pin demotes the whole thread a rung (both pinned messages
present `primary`, unpinned ones `tertiary`), visible only as type. Messages render through
`<convey-kinetic-sentence>` from `./kinetic.js`; the verb lexicon (`loadConveyVerbData()`, not the
noun data) is fetched on the first keystroke, a failed fetch is retried on the next send, and until
it lands messages are plain text. Only the newest message keeps moving (older ones get
`motion="off"`), and which words move is whatever the classifier decides (in "She carried the boxes
up the stairs" it is "up", not "carried"). A corner button pauses motion through
`ConveyMotionPolicy`, and `prefers-reduced-motion` is honoured. The page carries no captions or
instructions. Azrienoch's `x` renders as a broken shape between roughly `wght` 260 and 390, so the
page uses no weight in that band; some digits and the heavy-weight `e` also show interpolation
defects, which are the font's, not the page's.
The whole page renders in Azrienoch from `./fonts/Azrienoch-VF.woff2`. It imports
the library directly via `<script type="module">` from `./convey-web.js`/`./convey-web.css`/
`./kinetic.js` (no bundler of its own), so it only works once those sit next to it, which is
what [`.github/workflows/pages.yml`](.github/workflows/pages.yml) does: build the library, copy
every `dist/*.js`/`dist/*.css` output (including the kinetic entry point and its data chunks),
`demo/fonts/` (the vendored `Azrienoch-VF.woff2` and its OFL notice) and
`THIRD_PARTY_NOTICES.md` (WordNet's licence must accompany the data) alongside a copy of
`demo/index.html` as `index.html`, and deploy that directory to GitHub Pages on every push to
`main` that touches `demo/`, `src/`, the notices or the build config. Live at
<https://hereliesaz.github.io/convey-web/> (requires the repo's Pages source set to "GitHub
Actions" under Settings → Pages, a one-time manual step this workflow can't perform on its own).
Checked by hand with a Playwright script in headless Chromium against a build of the page, not by a
test that ships in this repo: the first screen shows only the line; typing reveals Send presenting
`resolved-weight="heroic"`; Send with no recipient focuses `To` and adds nothing; a send empties the
composer and the message's `<convey-enter>` is animating; Recall restores text and recipient and
shows the residue, the residue restores the message and clears the draft, and recall-edit-resend
leaves one message; pinning one message resolves it `heroic`, pinning a second resolves both
`primary` and the third `tertiary`; no horizontal overflow at 390px and 1440px; with reduced motion
the policy is `rest` and no animations run; with the lexicon chunks blocked, sending, the text and
pinning all still work. A very long single word is clipped at the message's edge at 390px, since
kinetic words do not break.

Each message reaches its recipient through a `<convey-tether label="Message">` around the thread:
the message text is the item (`data-id`) and the recipient's name at the card's top right its
destination, one `ConveyAct.send` per message (`crossesNetwork` by default), sent once the message
has finished growing out of the composer (the grammar's `navigate` duration). Online the line goes
taut and the message lands after 650 ms (there is no server); offline it hangs toward the name on
a slack line, and the lines tighten and the messages land when the connection returns. A delivery
the connection drops in the meantime (even briefly) is refused with its reason and sent again on
the window's next `online` event, or at once when the connection is already back. Pressing a
hanging message, or its Recall, takes it back: the message is removed (it never left, so there is
no residue) and its draft and recipient return to the composer line. When the composer already
holds a different draft, nothing is written over it: the taken-back or recalled message stays as
a residue instead, and restoring it sends it. A message recalled while it is still growing out of
the composer does not leave either; restoring it sends it. `?network=offline` (or `online`) overrides `navigator.onLine`, a checking hook with no control
on the page. Between the composer and the thread, a `<convey-summons label="Find an act"
shortcut="/ Control+K Meta+K">` with `conveyVerbResolver` finds the page's acts (Send, and each
message's Pin and Recall); it is `hidden` until the thread has a message, so the first screen is
still the line alone, and since the draft is focused there, Ctrl+K or Cmd+K opens it from the
line. Checked by hand in headless Chromium the same way: Send with a recipient hangs both messages
offline with two slack lines (`translate(16px, -1px)` at 760px, `(15.3px, -4.6px)` at 390px),
online they land; taking back the newest restores its draft and recipient and leaves one message;
going online lands the rest; `/` in the draft types a slash and Ctrl+K focuses the summons; "pin"
lifts both Pin offers, "ruin" and "remove" find Recall and "fasten" Pin through WordNet, and Send,
hidden once the composer is empty, is not matched; Escape
twice returns focus to the draft; no horizontal overflow at 390px and 1440px; no page errors.

[`demo/mechanisms.html`](demo/mechanisms.html) is the second page, and it is deliberately the catalogue
`index.html` is not: one plain heading per invented mechanism, named for what it replaces ("Confirm
dialogs" `<convey-fuse>`, "Checkboxes" `<convey-shoal>`, "Command palettes" `<convey-summons>`,
"Offline banners" `<convey-tether>`, "Discard dialogs" `<convey-dog-ear>`, "Conflict modals"
`<convey-palimpsest>`) and one minimal live example under each, in the same black-on-black Azrienoch
language (no colour marks, no weight between 260 and 390, no captions), each section in its own
`<convey-system>` so the summons only finds its own section's acts. State is the page's own and
controlled: Send adds a message whose `<convey-fuse length-ms="6000">` (shorter than the 10 s an
item act would get, to keep the page quick) burns while the bubble reads "Sending", touching it
reverts ("Not sent") and burning out reads "Sent"; the shoal's rows start a selection on
Ctrl/Cmd-click or a long press, Delete is a collection-scope `destroy` whose Ghost (`window-ms` 8 s)
commits by removing the rows, and the rows come back when none are left; the summons uses
`conveyVerbResolver` over four acts (so "mail" finds Send); the tether's `Online`/`Offline` button
sets `network` (a page control standing in for the browser's connection, as `?network=` does on
`index.html`) and each sent note lands 650 ms after it flies (no server); the dog-ear's notes open
into one large line and leaving one with edits (another note, or Escape) folds its corner, re-entering
resumes the draft, pressing the fold flat saves it and tearing it off leaves the torn corner; the
palimpsest's event record is compared with a second copy on load and on each Sync, the time and
place printing twice while the title reads once, and keeping an impression rewrites the field.
`pages.yml` copies it beside `index.html` (that workflow carries no central-management header, unlike
`build.yml`, so it is edited by hand). Checked by hand with a Playwright script in headless Chromium
against a build, not by a test that ships here: at 1440 and 390 px, and with
`prefers-reduced-motion: reduce` (policy `rest`), each primary interaction ran (two sends, the newest
reverted by a touch and the other committed; three rows selected, Delete leaving the Ghost and the
rows removed after its window; "delete" and "mail" lifting a match and Archive recording its press;
two notes hanging offline on slack lines and landing on reconnect, a hanging one taken back; a
note's edits folding, resuming, saving and a corner torn; the event's time and place doubled, an
impression kept, Sync doubling them again), with no console errors or page errors and no horizontal
overflow, and dsf-2 screenshots of each section were looked at (the fuse burning, the leaning rows,
the lifted Delete, the slack lines, the folds, the separated impressions); the sealed fuse and the
Ghost states are covered by the library's own browser tests rather than rechecked here. Not checked:
a real touch long press for the shoal (Ctrl-click was used), a real pointer drag of a fold or an
impression (the click/keyboard paths and the programmatic `tear` were used), a real display or
screen reader. Known rough edges that are the library's: the shoal's Delete sits over the row below
the selection (the page gives it a black ground so it reads), and a separated palimpsest overlaps the
fields above and below until the pointer leaves.

[`demo/style.html`](demo/style.html) is the third page: the style levers each live, in the same black-on-black
language: the same five elements (chip, switch, avatar, card, segmented control) under `pill`, `soft`,
`organic`, `rectangle` and a custom `cut-small, 8px` family; a reference and an overridden palette; a
`font-family`; and the chip's outline with its 48dp touch-target box dashed so the outline can be seen
to sit inside it. `pages.yml` copies it beside the others. Checked in headless Chromium against a build
(no console or page errors, a screenshot looked at); not checked on a real display or at 390px by eye.

[`demo/states.html`](demo/states.html) is the fourth page: the state model live, in the same black-on-black
language. The nine states side by side as one small element the page builds on `ConveyStatefulElement` (a
blocked one that, pressed, shakes once and says why through a `<convey-input-message>`; one driven by
`yieldWhile`, with a button that makes the next send fail), `<convey-state-host>` as the submit button that
becomes its own check mark, and a `<convey-tell>` over a row swiped with `conveySwipe`, with the use count
and a button to forget the practice. `pages.yml` copies it beside the others. Checked in headless Chromium
against a build (no console or page errors, a full-page screenshot looked at: the nine states, the refused
control with its reason arriving, the yielding fill at the trailing edge, the ghost finger on the row); not
checked at 390px by eye, on a real display, or with a real touch swipe.

<!-- B2 inputs demo: begin -->
[`demo/inputs.html`](demo/inputs.html) is the fifth page: the field (Enter checks the address in place: yielding,
then settled or refused), the stepper (refused at either end, each change a write), the choice (many-of and one-of
with a blocked option, switchable) and the hold (confirm, check, collapse, Undo), in the same black-on-black language.
`pages.yml` copies it beside the others. Checked in headless Chromium against a build (no console or page errors, a
full-page screenshot looked at); not checked at 390px by eye, on a real display, or with a real touch hold.
<!-- B2 inputs demo: end -->

To preview `demo/index.html` locally: `npm run build`, then copy every `dist/*.js`/`dist/*.css`
file next to it (or symlink the whole `dist/` directory's contents in) and serve the directory
with any static file server — opening it via `file://` won't work, since module scripts require
an HTTP origin.

## Module shape

Mirrors `convey`'s own top-level package shape as closely as the platform allows — same names,
same enforcement rules, ported vocabulary rather than a fresh design:

- `tokens/motion.ts` — `ConveyMotion`: named springs (`Snappy`/`Standard`/`Deliberate`/`Elastic`/
  `Heroic`), tweens (`Exit`/`Enter`), `Interrupt` (a snap), the duration scale, and easing curves —
  values equal to `convey`'s `ConveyMotion.kt` (compared by reading both files). CSS has no native spring easing, so
  `springToLinearEasing()` samples a damped harmonic oscillator into a CSS `linear()` easing
  function (Baseline 2023+) — the only way to get spring motion out of a declarative
  `transition`/`animation`, with no per-frame JS stepping.
- `tokens/shape.ts` — `ConveyShape`: the same radius/chamfer hierarchy as `ConveyShape.kt`, as CSS
  `border-radius` values (or `clip-path` polygons for the chamfered `Cut`/`CutSmall` shapes, which
  `border-radius` cannot express). Also the corner family, `ConveyShapeSet` (`control`, `surface`;
  presets `ConveyShapeSets.Pill`/`Soft`/`Organic`/`Rectangle`, any pair via `shapeSet`/`parseShapeSet`):
  `shapeSetVariables(set)` is what `<convey-system>` publishes as `--convey-shape-control`/`-surface`
  (and `-clip`), `followShape(kind, legacy)` the declarations an element draws with, `resolveShape` convey's
  rule for an explicit shape. The Pill family publishes nothing, so each element's own radius is its Pill look.
- `tokens/expressive-shape.ts` — `ConveyExpressiveShape`: the web counterpart to convey's own
  `ConveyExpressiveShape.kt` — the real M3 Expressive 35-polygon shape vocabulary. Rather than
  reimplementing AndroidX Graphics Shapes' rounded-polygon-to-cubic-curve geometry engine from
  scratch in TypeScript, this wraps [`material-shapes-ts`](https://github.com/ruanspies/material-shapes-ts)
  (Apache 2.0, zero runtime dependencies) — an existing, faithful TS port of that same AndroidX
  source. Verified for real: rendered several of its shapes (circle, heart, cookie9Sided, sunny,
  pill, clover4Leaf, burst) in headless Chromium and confirmed the output visually matches the
  same shapes rendered by `convey`'s own Kotlin port. CSS `clip-path: path(...)` doesn't scale
  path data to an element's box the way SVG `clipPathUnits="objectBoundingBox"` does, so
  `shapeOf()` lazily registers one `<clipPath>` def per shape (in a shared hidden `<svg>`) and
  returns a `ConveyShapeToken` pointing at it via `url(#...)`, usable directly with `applyShape()`.
  A `url(#...)` fragment reference does not cross a shadow root boundary — confirmed for real in
  headless Chromium while wiring `components/expressive-badge.ts`'s shadow-DOM elements to
  `shapeOf()`'s document-level defs: the clip silently failed to apply, no error, just an
  unclipped box. `shapeOfIn(shadowRoot, name)` is `shapeOf()`'s shadow-root-scoped counterpart —
  it registers the same `<clipPath>` def inside the given shadow root instead of the document, so
  a `clip-path: url(#...)` set on an element inside that same root actually resolves. Any new
  shadow-DOM component consuming `ConveyExpressiveShape` needs `shapeOfIn()`, not `shapeOf()`.
- `tokens/expressive-type.ts` — `ConveyExpressiveType`: the web counterpart to convey's own
  `ConveyExpressiveType.kt` — the real M3 15-step type scale (five roles times three sizes), with
  the same `step(name)` lookup and h2g2-style aliases, plus `applyExpressiveType(el, textStyle)`.
- `tokens/color.ts` — `ConveyColor`: the same reference hex palette, plus `cssVariables` mapping
  each token to a `--convey-*` custom property and `toCssVariableBlock()` for generating a
  `:root { }` block from a palette override. `ConveyColorVar.<Role>` is `var(--convey-<role>, <reference>)`:
  what every element paints with, so `<convey-system palette>` (or the custom properties set in CSS)
  recolours them with no change to the default. `resolvePalette` applies overrides by role.
  `containerFor`/`contentFor` take a palette as their second argument (default the reference).
  The values and the role list are convey's `ConveyColor`/`ConveyPalette`'s (palette matches convey 0.8.9).
- `tokens/size.ts` — `ConveySize`: the same spacing/component/elevation/stroke scale, in `rem`
  (not `px`) — `rem` is the web's own density-independent unit, the direct analog of Compose's
  `dp`; every value is `dp / 16`.
- `tokens/type.ts` — `ConveyType`: this library's official typeface,
  [Azrienoch](https://github.com/HereLiesAz/Azrienoch) — a multiplex variable font (SIL OFL
  1.1) exposing `wght`/`wdth`/`SERF`/`GRAD` as one family instead of a family per weight/style.
  `ConveyTypeAxes` names each axis's real range (`wght` 100-900, `wdth` 0-100 where 0 is the monospaced
  setting and 75 Condensed, `SERF` 0 sans to 100 slab: the sans/serif choice, in the one file; the solver's
  condensation floor stays 75, `ConveyTypeWidthCondensed`; the font is Azrienoch 1.2 or later, 162 named
  instances, `tnum`/`pnum`); `fontVariationSettings(variation)` builds a
  CSS `font-variation-settings` value from a partial override (unspecified axes fall back to
  their own default, given values clamp into range); `ConveyTypePreset` names a few common
  points in the space (`Bold`, `Condensed`, `Slab`, ...); `toFontFaceCss(url)` emits the
  `@font-face` block. The compiled font itself ships at `fonts/Azrienoch-VF.woff2` (also
  exported as the `./fonts/Azrienoch-VF.woff2` subpath) — this module has no bundler of its
  own to resolve that path for you, so `url` is yours to provide, pointed at wherever your own
  build serves the file from. See `THIRD_PARTY_NOTICES.md` for the font's license, which
  travels with it as `fonts/Azrienoch-OFL.txt`.
  The shipped font is the Azrienoch release pinned in `fonts/azrienoch.pin.json` (tag, size and
  SHA-256 per asset, v1.3.0, built and published by the central registry from
  HereLiesAz/azrienoch), not a hand-copied build: `scripts/vendor-azrienoch.mjs` downloads it and
  refuses any asset that misses the pin, writing `vendor/azrienoch/` (the woff2, the ttf and a
  `manifest.json`), and `.github/workflows/vendor-azrienoch.yml` (HereLiesAz/workflows'
  reviewed caller, admitted by its exact blob) runs it once when that manifest is absent.
  `fonts/` and `demo/fonts/` hold copies of the pinned woff2, and `test/azrienoch-pin.test.ts`
  fails unless every copy hashes to the pin. To move to a newer release: change the pin, delete
  `vendor/azrienoch`, run `node scripts/vendor-azrienoch.mjs`, and copy the woff2 over
  `fonts/` and `demo/fonts/`.
- `act.ts` — `ConveyAct`, the "Act-first bridge": a port of `conveyance-core`'s Act model
  (`Act.kt`, `Consequence.kt`, `Gate.kt`, `Place.kt`, `Grammar.kt`, `Weight.kt`, `Reversal.kt`,
  `ActEmphasis.kt` in the Conveyance repository). No public constructor; the factories are core's,
  by name and invariant: `reveal`, `enter` (a `ConveyPlace.from`; a root throws), `create`,
  `destroy`, `destroyIrreversibly`, `alter`, `send`, each taking an options object. Six
  consequence classes (`ConveyConsequence`, a `kind` union whose `target` is an element address
  string), `ConveyActScope`, `emphasis` (the five `ConveyWeight` levels, default `supporting` as in
  core), `requires` (`ConveyActGate`s) and `inverse`. `destroy`'s inverse is required and must be a
  `create`/`alter`: both are compile errors (`ConveyAct` is covariant in its consequence kind and
  nominal through a private field), proved by `test/types/act.types.ts`; at runtime a missing,
  wrong-kind, look-alike or other-subject inverse throws `ConveyViolationError`, as do blank ids,
  an unknown scope or emphasis, and a gate without an address. `ConveyActGate(id, livesAt,
  condition)` is a `ConveyGate` whose `identity` is `livesAt`, so every escort path takes it
  unchanged; a throwing condition is unmet. Derived, mirroring core: `verb`, `signature` (core's
  nine-verb `Grammar` table, `reducedSignature`), `reversible`, `weight` (**canon's** weight, the
  inertia `light`/`medium`/`heavy` from `Weight.of`, which this library had no name for; the
  emphasis outline this library calls weight is `emphasis`), `blockingGate()`/`escortTarget()`,
  `resolveActEmphasis`, `reversalWindowMillis(act)` (4/10/30/60 s by scope, 0 with no inverse).
  `meaning` maps a verb onto this library's grammar vocabulary only where a meaning already says
  it (`ConveyActMeanings`): `reveal`→`reveal`, `enter`/`return`→`navigate`, `refuse`→`refuse`,
  `yield`→`yield`; `create`, `destroy`, `alter` and `send` have none here and are `undefined`,
  not approximated. Not ported: `perform`/`engage()`/`ActState`, `Route`,
  `Practice`, Conscience; the caller still owns an act's work and the offer's `phase`.
  `crossesNetwork` (a factory option, default `true` for `send` and `false` otherwise; a
  non-boolean throws) says the act is only complete once a remote party has it. It began as this
  port's own fact and is core's `Act.crossesNetwork` since conveyance-core 0.5.6, with the same
  defaults. `<convey-tether>` reads it.
- `grammar.ts` — `ConveyGrammar`: the meaning→spec vocabulary contract, `ConveyGrammar.Default`
  with eleven meanings, the same as `convey`'s `ConveyGrammar.kt` (`navigate`/`reveal`/`confirm`/
  `dismiss`/`morph`/`load`/`error`/`delight`, plus `refuse` 260 ms emphasized, `yield` 1100 ms and
  `tell` 1400 ms on the standard curve), fail-fast `get()` on an undeclared meaning, `has()`,
  `extend()` (Kotlin's: adopts every existing entry, throws on a redeclared one) and `audit()`,
  which warns past `MAX_RECOMMENDED_MEANINGS` (11). The Refuse shake (`<convey-escorted>`,
  `<convey-offer>`, through `escort.ts`'s internal `playRefuseShake`), the `<convey-yield>` loop
  and the Tell-timed affordance hints read the nearest `<convey-system>`'s grammar
  (`grammar.no-local-timing`). One deliberate difference from Kotlin, whose grammar fails fast on
  a missing meaning: a custom grammar that omits `refuse`, `yield` or `tell` (one written before
  they existed) gets the default grammar's spec for that meaning (internal `librarySpec`), so
  existing pages do not start throwing. Moving onto the grammar changed one default: the Refuse
  shake is 260 ms on `cubic-bezier(0.2, 0, 0, 1)` (Kotlin's `refuse`), where it was a hand-timed
  160 ms `ease-out`. Still hand-timed, as in Kotlin's `ConveyYield`: `<convey-yield>`'s 150 ms
  compression and 200 ms fill transitions.
- `weight.ts` — `ConveyWeight` (`'heroic' | 'primary' | 'secondary' | 'tertiary' |
  'supporting'`) and `ConveyWeightRegistry`. This is the canonical framework's **five-level
  Act-emphasis outline** (`CONVEYANCE-FRAMEWORK.md` §11 and Appendix B), not the older
  four-level `Hero/Primary/Secondary/Ghost` model with a numeric Primary quota. Two real
  behavioral consequences: (1) **there is no quota on any level except `heroic`** — the old
  `maxPrimary` option (default 3) and its `ConveyViolationError` are gone, along with
  `<convey-system>`'s `max-primary` attribute, because the framework removed that invented
  scarcity budget outright; fifty Primaries is a design smell, not something the library is
  entitled to crash on. (2) `heroic` is still capped at one, as a *structural singularity*
  rather than a budget — a title is only a title when it is singular — and a contested heroic
  slot resolves through the framework's own **hero-of-the-hill demotion ladder**
  (`heroic → primary → secondary → tertiary → supporting`, floored at `supporting`, exported
  as `demoteConveyWeight`/`ConveyWeightLadder`). Declarations are never rewritten:
  `declaredWeight(id)` reports what the developer said, `resolvedWeight(id)` derives the level
  the current outline can present — the same split as the framework's `act.emphasis` /
  `resolvedEmphasis()`. The framework reports the conflict through Conscience as
  `HeroOfTheHill`; this library has no Conscience layer, so with `enforce` on the report is a
  thrown `ConveyViolationError` (the ladder runs either way, so `resolvedWeight()` stays
  meaningful for a caller that caught it or turned enforcement off). Dropping the `ghost` tier
  also removes a real terminology collision: "Ghost" in this codebase now means only the
  manifesto's destruction-residue concept (`reversal.ts`). An explicitly inert or decorative
  element is `supporting`. Compose enforces its own version through a `CompositionLocal` a
  `DisposableEffect` registers into; the web has no composition lifecycle, so this ships both
  the imperative registry API (for a framework adapter's own `useEffect`/`onMounted`) and a
  ready-made `<convey-weight weight="heroic">` custom element that does the same registration
  via `connectedCallback`/`disconnectedCallback` for framework-free HTML. Presentation follows
  the resolution: `subscribe(listener)` reports each id whose resolved weight changed (a map
  of id to new level, `undefined` once it leaves), delivered before an enforced violation is
  thrown, and every element that registers a weight (`<convey-weight>`, `<convey-card>`,
  `<convey-list-item>`, `<convey-offer>`/`<convey-expressive-offer>`, and `<convey-top-bar>`'s
  title) does so through the internal `ConveyWeightBinding`,
  which reflects the level it presents onto the host as `resolved-weight`
  (`resolved-title-weight` on the top bar; outside a registry, the declaration or default) and
  never writes the declared attribute. The expressive offer paints from that resolved level and
  repaints when it changes. The three expressive badges do not register (neither do Kotlin's),
  so they never enter the heroic contest and paint from their declared `weight`. Card, list item, top bar and plain offer paint
  nothing from weight; the reflected attribute is their styling hook. Only placed elements
  count, as in Kotlin: `register(id, weight, placed?)`/`setPlaced(id, placed)` track it (a new
  registration with no `placed` counts as placed, so imperative adapters behave as before),
  and the binding feeds it from `observePlacement`, a `ResizeObserver` on the host (a
  `display: contents` host such as `<convey-weight>` is measured by its contents' box) that is
  feature-detected: with no `ResizeObserver` (jsdom, a server) everything counts as placed.
  The weighted shadow-DOM elements and the expressive badges honour the `hidden` attribute (`:host([hidden])`), which
  their `:host { display }` rule used to override. `test-browser/weight-placement.test.ts`
  checks hidden, zero-size and hidden-contents elements in Chromium. **Parity note:**
  `convey`'s Kotlin `ConveyWeight.kt` has the same five levels, no quota and the same
  placed-only count. Two differences remain: Kotlin reports a contest to a handler and throws
  only under `strict = true`, and waits `SETTLE_MILLIS` before reporting; this port throws
  when `enforce` is on, and reports as soon as the second Heroic is placed.
- `system.ts` — `ConveySystemElement` (`<convey-system>`): the root that activates enforcement —
  the web port of `ConveyProvider`/`ConveySystem`. A descendant looks up its nearest
  `<convey-system>` ancestor via `closest()`, the DOM's own answer to "ambient current value."
  Besides the weight, escort, origin and employment registries it provides a `ConveyActRegistry`
  (`act-registry.ts`, `system.actRegistry`): every connected `<convey-offer>` with an `act`
  registers itself and its act there, and entries come back in document order. `<convey-summons>`
  is what reads it. It is also the style root, convey's `ConveyStyle`: `shape` (the corner family),
  `palette` (colour overrides by role) and `font-family`, each an attribute and a property, published as
  custom properties that inherit through shadow roots and that only exist when set (a bare
  `<convey-system>` writes no styles). Detailed in [`docs/STYLE.md`](docs/STYLE.md), including the
  parity notes: `Circle` as a control is `999px` (CSS `50%` is an ellipse on a wide box); `Squircle`'s `35%`
  is per axis here, where Compose's is of the shorter side, so `organic` flattens wide boxes; a chamfer
  (`clip-path`) clips the focus ring on the same element; the reference palette matches convey 0.8.9
  (every role's value); there is no
  `ConveyTone`; `<convey-list-item>` has no state fill, so its family shape is not visible by default;
  `<convey-top-bar>` and `<convey-scrub-field>` follow no family, as their Kotlin counterparts do not.

`components/` holds the concrete visual components — every one of `convey`'s first batch, ported
from the same Kotlin source (the vocabulary and most behaviour carry over, but it is not a
line-for-line port; the web-specific parts,
such as keyboard operation, ARIA and form association, are this port's own):

- `avatar.ts` — `<convey-avatar>`: circular identity, falls back to name initials (capped at two)
  when nothing is slotted.
- `badge.ts` — `<convey-badge>`: dot/count indicator anchored to slotted content, morph in/out on
  visibility change, confirm bounce on a genuine count change.
- `card.ts` — `<convey-card>`: weight-aware container surface; `elevation` is a real CSS
  `box-shadow` (`0px` collapses to `none`, not a zero-blur shadow that still paints).
- `chip.ts` — `<convey-chip>`: selectable tag, morphs background/content color on `selected`;
  `convey-remove` is deliberately not wired to any removal mechanism itself. The chip and its remove
  target follow the family's control shape. `outline-color`/`outline-width` (or
  `--convey-chip-outline-color`/`-width`) draw an outline on the visible chip: an `inset` box-shadow on
  `.chip`, which takes no room, inside the `.target` box (convey draws `Modifier.border` on the visible
  pill inside the 48dp box, and a border in `modifier` rings the box). `.target` is the touch-target box:
  at least `min-touch-target` (default `3rem`) in both axes when `clickable` or `removable`, the visible
  chip centred in it, clicks anywhere in it activating the chip. **Behaviour change:** an interactive chip
  is now 48px tall at least where it was ~35px; `min-touch-target="none"` restores content sizing.
  Covered by `test-browser/shape-palette.test.ts` (bounding boxes: the outline is on the chip, not the box).
- `design.ts` — `<convey-design>`/`<convey-design-page>`/`ConveyDesignSolver`: the Design Block
  (Conveyance clauses `design.premise` to `design.limits`) — automatic composition for a block of
  semantic-level text lines (`title`/`header1`/`header2`/`header3`/`body`), solving
  size/weight/condensation/tracking so the block's silhouette reads as balanced (hierarchy-balance
  mode for freestanding lines, column-fill mode plus the column-targeting/mirror-fallback rules
  for lines in a column relationship). `<convey-design-page>` promotes the same rules one level
  (`design.cross-block`): multiple blocks (`blocks`, a JS property of line arrays) relate to each other the way
  lines within one block do, reusing `targetColumnFor`/the mirror-fallback rule unchanged rather
  than a separate mechanism, plus height-balancing when a block has fewer lines than the blocks
  before it. `ConveyDesignSolver` (`solveBlock`/`solvePage`) is pure, dependency-free math and
  defaults to `naturalWidth`'s fixed per-character advance-width approximation, which is what
  `test/design.test.ts` exercises directly (no DOM to measure against there); both `solveBlock`/
  `solvePage` and `solveToWidth` take an optional trailing `ConveyDesignMeasure` to swap that
  approximation out. `<convey-design>`/`<convey-design-page>` default their own `measure`
  property to `createDomMeasurer()` instead — a real, DOM-based measurer (a hidden, off-screen
  span carrying the exact CSS a solved line will render with, read via
  `getBoundingClientRect().width`, lazily created once and reused) that falls back to
  `naturalWidth` outside a real browser (no `document`, or a layout-less environment like jsdom
  that always reports zero-width rects). Condensation and weight render through real Azrienoch
  `wdth`/`wght` axes via `fontVariationSettings` (`tokens/type.ts`), not a CSS-transform
  approximation. Each line's `motion` (`'none'`/`'kinetic'`/`'sentence'`, default `'none'`)
  optionally routes it through `<convey-kinetic-text>`/`<convey-kinetic-sentence>` from the
  separate `kinetic/` entry point (created via `document.createElement`, never statically
  imported, so this stays in the main bundle) — per `text.animation-offered`, text animation is
  offered, never assumed. A line with `isAct` set ignores `motion` and always renders through
  `<convey-act-text>` (`decoration.ts`) instead.
- `decoration.ts` — `<convey-act-text>`: `text.act-decoration` ("Text as an Act") — the Decoration channel.
  A persistent visual marker (`text-decoration: underline`) on text that is itself an Act, plus a
  one-time Tell burst through `<convey-kinetic-text>` (same opt-in `kinetic/` bundle-boundary
  pattern as `design.ts`'s motion) for an unpracticed instance, gated by a `ConveyPracticeRegistry`
  (own instance by default, or shared via the `registry` property).
- `list-item.ts` — `<convey-list-item>`: the weight-aware row primitive (leading/title/subtitle/
  trailing named slots).
- `navigation-bar.ts` — `<convey-navigation-bar>`: sliding-pill destination switcher, the pill
  fixed at 60% of each destination's width, positioned behind the selected one.
- `segmented-control.ts` — `<convey-segmented-control>`: sliding-indicator selection among
  equal-width segments, positioned with pure `%`-based CSS transforms (no `ResizeObserver`
  needed — it stays correct across container resizes for free).
- `switch.ts` — `<convey-switch>`: toggle with one persistent thumb that slides and morphs color
  rather than being replaced for on/off. `gate` (a `ConveyGate` JS property) is its "not yet":
  while unmet the switch stays alive and focusable, and a toggle refuses (the track shakes on
  `refuse`), announces `reason` (else `needs <identity>`) through one document-level polite live
  region (`documentAnnouncer`, since a `role="switch"` host's contents are presentational), and
  escorts to the gate; nothing changes and no `convey-change` fires. `disabled` (and a disabled
  `<fieldset>`) still dims it and drops it from the tab order, for a switch that genuinely
  cannot be used.
- `top-bar.ts` — `<convey-top-bar>`: thin structural chrome (leading/title/actions slots); the
  title region registers into the nearest `ConveyWeightRegistry`, defaulting to `primary`.
- `scrub-field.ts` — `<convey-scrub-field>`: the web port of `convey`'s `ConveyScrubField`, at
  parity with it (same rules, same numbers; the pure functions `scrubMetrics`, `scrubConstrain`,
  `scrubTravel`, `scrubResolve`, `scrubKeySteps`, `scrubFormat`, `scrubParse`, `scrubCommit` are
  tested against the same cases as `ConveyScrubFieldTest.kt`). A number you drag: `axis`
  (`horizontal`/`vertical`/`both`) and `direction` (`bidirectional`/`up`/`down`/`left`/`right`;
  a direction for an axis the field does not move on throws `RangeError`, reported); right and up
  count up, at `value-per-px`. The finger pulls a dot (a shadow `<span>`) out of the field on a
  line (a 1px span rotated and `scaleX`-ed from the field's centre, so one easing moves both); a
  longer number widens the field and the dot is placed from its centre as measured after the
  change, so it stays under the finger. On release the dot lingers `SCRUB_LINGER_MS` (120), then
  dot and line animate home through `safeAnimate` on the grammar's `delight` (the `linear()`
  spring overshoots, so the dot passes through the field), and the field gulps it (`scale` 1.14
  on `confirm`, back on `delight`) at the moment `scrubArrivalFraction` says the dot reaches the
  field's edge (sampled from the same oscillator `toCss` encodes; `springPosition` is exported
  from `tokens/motion.ts` for this, marked internal). Under `rest` nothing travels: the dot is
  gone after the linger. Size by `diameter` or by `font-size` + `padding` (CSS px); `shape`;
  `text-color`/`fill-color`/`outline-color`, `no-fill`, `outline`; dot and line take the outline
  colour when there is one, else the fill colour, drawn or not (`scrubTetherColor`). A tap (under
  `SCRUB_SLOP_PX`), Enter, `edit()` or a click with no pointer behind it (`click()`, assistive
  technology: `detail` 0) opens an `<input inputmode="decimal">`; Enter or blur commits (a blur
  leaves focus where it went, Enter and Escape return it to the field), Escape cancels, text it
  cannot take plays one `refuse` shake and the number stays. Values snap to the `min + n * step`
  grid at its own precision (`scrubGridDecimals`: a `min` of 0.5 with a step of 1 keeps the half),
  which is also the default format's. A drag cut off by a disconnect is forgotten. The
  host is a `role="spinbutton"`; arrows along the allowed axes, Page Up/Down ten steps. Controlled
  like the other controls (`convey-change`, `convey-change-end`), `auto` sets its own `value`.
  `touch-action` leaves the page its scroll on the unused axis. Jobs: report, confirm, invite,
  locate. Tests: `test/scrub-field.test.ts`, `test-browser/scrub-field.test.ts` (the dot under
  the pointer, the line from the moved centre, the overshoot past the centre and the gulp),
  `test-browser/scrub-field.reduced.test.ts`. Looked at in a headless Chromium screenshot (three
  fields mid-drag, and mid-spring with the dots overshooting through their fields).
- `expressive-badge.ts` — `<convey-expressive-badge>`/`<convey-expressive-compound-badge>`/
  `<convey-expressive-tile>`: web ports of `conveyance-expressive`'s own `Templates.kt`
  composable gamut (`ShapeBadge`/`CompoundBadge`/`TitleTile`), re-parametrized onto this
  library's `weight`/`ConveyColor` vocabulary rather than that library's `rank`/`ExpressiveRole`
  strings or its `ComposableRequest` object — the same re-parametrization convey's own Kotlin
  `ConveyExpressiveBadge.kt` applies. `accentWeightFor()` is the compound badge's 3-cycle
  (hero→primary→secondary→hero) picking the accent shape's container color, the same cycle as
  the Kotlin side's identically-named function.
- `expressive-offer.ts` — `<convey-expressive-offer>`: a plain subclass of `ConveyOfferElement`
  (a distinct registered tag, not a customized built-in) that sets the inherited `shape`
  property to a different `ConveyExpressiveShape` per `phase` (`rest-shape`/`busy-shape`/
  `resolved-shape` attributes) — the web port of `ConveyExpressiveOffer.kt`, itself
  `conveyance-expressive`'s `MorphControl` template re-mapped onto `ConveyOfferPhase`. The shape
  change is always a discrete swap, never a smooth interpolation — CSS cannot animate between two
  different `clip-path: url(#...)` references at all (a stricter ceiling than `ConveyMorphController`'s
  own documented gap, which at least covers same-shaped `clip-path: polygon(...)` pairs);
  `<convey-offer>`'s own color/size still animate normally through its existing transitions.

`<convey-list-item>`/`<convey-card>`/`<convey-top-bar>` register themselves (not a wrapped child)
into the nearest ancestor registry (through `ConveyWeightBinding`, which uses
`nearestWeightRegistry()`), since each of them IS the weighted element, and reflect the level
they present as `resolved-weight`. `<convey-switch>`/`<convey-chip>`/
`<convey-segmented-control>`/`<convey-navigation-bar>` fire a `convey-change`/`convey-select`
event rather than self-mutating their own `checked`/`selected` attribute — the caller owns the
source of truth, the same contract a controlled input follows.

Every animated component routes through `safeAnimate()` (`tokens/motion.ts`) rather than calling
`Element.animate()` directly: `Element.animate()` (Web Animations API) isn't implemented in
jsdom, so any Vitest/Jest-based consumer test would otherwise crash on mount. `safeAnimate()`
applies the final keyframe as inline styles when WAAPI is unavailable instead of throwing.

The six framework-named "Replaces X" mechanisms, all ported from `convey`'s own `foundation/`
sources:

- `escort.ts` — `ConveyGate`/`ConveyEscortRegistry`/`<convey-gate-location>`/`<convey-escorted>`:
  a blocked control performs a Refuse shake (timed by the grammar's `refuse`), then
  scrolls/focuses to its gate's registered location, instead of doing nothing or looking disabled.
  The refusal is also spoken: `<convey-escorted>` announces its `reason` attribute (default
  `needs <gate identity>`, Kotlin `ConveyEscorted`'s default `blockedDescription`) in its own polite
  live region, and `<convey-offer>` announces "<purpose>: <reason>" in its status region; the
  helpers are `escort.ts`'s internal `refusalReason`/`announce`. An announcement is a new `<span>`
  appended to the region at once, its text set with `textContent` (a reason or identity is never
  parsed as markup, and no shadow template interpolates a value), and the region keeps the last
  three: the same refusal twice is spoken twice, a refusal never overwrites a later phase
  announcement, and two switches sharing `documentAnnouncer()` both speak. Every such region sets
  `aria-atomic="false"` and `aria-relevant="additions"` (`role="status"` implies atomic, which
  would re-read the kept history), so only the new span is read. `latestAnnouncement` reads the
  newest. `test/refusal.test.ts`.
- `reversal.ts` — `ConveyReversalState`/`<convey-reversal>`: a destroyed item collapses to a
  compact, clickable "undo" residue in place for a configurable window, instead of a confirm
  dialog or a toast that steals space and leaves. Focus follows the subject: destroying while
  focus is in the content focuses the residue, and restoring from a focused residue focuses the
  content's first focusable element (or the host). Disconnecting a pending element commits the
  destruction, unless it is reconnected (a move) or another connected `<convey-reversal>` shows
  the same `state`/`item` (a re-render) by the next microtask.
- `yield.ts` — `<convey-yield state="idle|determinate|indeterminate">`: the engaged element
  deforms under load (a proportional or rhythmic fill overlay, plus compression) instead of a
  separate spinner/progress-bar object appearing beside it. The indeterminate loop is a plain
  WAAPI keyframe animation (`iterations: Infinity`, `direction: 'alternate'`) — no manual loop.
  Its period and easing are the grammar's `yield` unless a `period` attribute is set (a snap
  `yield` keeps the 1100 ms loop, as Kotlin's `yieldPeriodMillis` does). The fill is anchored at
  the trailing edge with the fraction as its width, as Kotlin's `drawYieldFill` (it grew from the
  leading edge before, which reads as a download), and its default colour is the content colour
  at 25% (`color-mix(in srgb, currentColor 25%, transparent)`, Kotlin's `yieldFillColor`; a fixed
  12% black wash was invisible on a dark surface). `test-browser/yield-body.test.ts` measures both
  directions.
- `migration.ts` — `<convey-migration empty corner="bottom-end">`: an empty collection's creation
  control sits full-size and centered, then relocates to its permanent corner and shrinks on
  first use, instead of an empty-state illustration and paragraph. Ports `BiasAlignment`'s own
  math directly as CSS percentages.
- `offer.ts` — `<convey-offer phase="invite|progress|success|failure|interrupted">`: composes
  gate-blocked invocation, interruptible progress, and all five phases rendering from one
  element via named slots, into the one thing product code actually reaches for. Implements the
  behavior directly rather than first porting `ConveyStateHost`/`ConveyConstruct` as separate
  primitives — those exist in Kotlin mainly for internal code reuse. Its `.box` clip shape is a
  public `shape` JS property (`ConveyShapeToken`, default `ConveyShape.Medium`) — mirroring
  `ConveyOffer`'s own `targetShape` parameter on the Kotlin side, which this element was missing
  entirely until `components/expressive-offer.ts` needed it as a real consumer.
  An `act` JS property (a `ConveyAct`, upgrade-safe) builds the offer from the Act instead: the
  act's `emphasis` is the declared weight (the `weight` attribute is ignored while it is set),
  its `requires` gate the click and escort to the first unmet gate's `livesAt` (the `gate`
  property is ignored while it is set), and `convey-invoke` carries a `ConveyOfferInvokeDetail`
  (`act`, `verb`, `meaning`, enclosing `reversal`); without an act nothing changes, the event
  still has no detail. A reversible destruction must be offered from inside a `<convey-reversal>`
  (connecting it anywhere else, or setting such an act while connected, throws
  `ConveyViolationError`); the offer fills in that reversal's missing `window-ms` from
  `reversalWindowMillis(act)` and never overrides one the page set. The listener still calls
  `detail.reversal.state.destroy(detail.reversal.item)`: the offer does not do the work. An
  irreversible destruction is not required to sit in a reversal, and an offer wrapping a
  reversal is not accepted, since its slots are phase content. `ConveyWeightBinding` gained a
  `declared` option for this. `convey-invoke`'s detail also carries `fuse`, the enclosing
  `<convey-fuse>` or `null` (the listener calls `detail.fuse.start(detail.act)`), and an offer in a
  `<convey-shoal>`'s `acts` slot finds the shoal as its `reversal` (internal `reversalHostOf`).
  An offer with an `act` registers into its system's `ConveyActRegistry`. `focus()` focuses the
  offer's box and `click()` presses it through the same path as a pointer (gate, escort and
  phase rules included); `HTMLElement`'s own versions did nothing useful on the host. The
  escort's scroll is `escort.ts`'s internal `bringIntoView`, shared with `<convey-summons>`.
- `enter.ts` — `<convey-origin key="...">`/`<convey-enter key="...">`: `continuity.antecedent` for
  navigation — a destination grows from the origin element's last recorded bounds (a scale/
  translate transform), instead of appearing from nowhere. The mechanics are tested in headless
  Chromium (`test-browser/layout.test.ts`: the origin records its child's box, the transform
  starts on the origin's rectangle and ends on the destination's own box); how the motion feels on
  a real display has not been judged. Both hosts are `display: contents`, so they measure and move
  their first element child. A `<convey-enter>` enters once: moving it, or a framework
  re-inserting the same node, does not replay the growth, and one removed before its first frame
  cancels it and enters when inserted again (`test/enter.test.ts`). The origin registry keeps
  bounds after an origin leaves on purpose: the row is usually gone by the time its detail enters.

Six mechanisms invented here. Four are ported to `convey` as `ConveyFuse`, `ConveyShoal`,
`ConveySummons` and `ConveyTether` (same rules and words; `convey`'s AGENTS.md lists the differences,
such as no document-wide Summons shortcut and no automatic network detection); Dog-ear and
Palimpsest have no Kotlin counterpart yet:

- `fuse.ts` — `<convey-fuse>`/`fuseLengthMillis`/`nearestFuse`/`ConveyFuseJobs`: replaces
  confirm-before-send dialogs and undo snackbars for an irreversible act whose commit can wait
  (`ConveyAct.send`, `destroyIrreversibly`). `start(act?)` settles it: the caller has already drawn
  the consequence, and a fuse burns along the wrapped element's own edge while the commit is held.
  A touch (capture-phase click on anything inside), Enter, Space or Escape while `burning` reverts
  (`convey-fuse-revert`; the unburnt length runs back to whole on the `navigate` meaning, the
  `return` verb's). Burning out fires `convey-commit` (the caller's signal to do the real work), a
  20 ms `navigator.vibrate` where it exists and the policy is not `rest` (`haptics.voices`'
  commit voice), seals the edge into a closed 1px contour (drawn on `confirm`) and leaves the
  element dead as a control: no role, no tab stop, nothing greyed, content left readable (no
  `inert`, which would drop it from the accessibility tree). `state` (`idle|burning|committed|
  reverted`) is reflected. Length: `length-ms`, else `fuseLengthMillis(act)` — the residue-window
  table by scope (4/10/30/60 s, `behavior.ghost-window`), since `reversalWindowMillis` is 0 for an
  act with no inverse — else 10 s. A reversible `destroy` is refused (`ConveyViolationError`; it
  belongs in `<convey-reversal>`). The burn is one SVG `<rect pathLength="1">` over the wrapped
  element's border box (`rx` from its corner radius), `stroke-dasharray: 1 1`, with
  `stroke-dashoffset` going 0 → -1 so the burn point runs clockwise from the top-left: a linear
  WAAPI animation through `safeAnimate` under `full`; under `economy` and `rest` it is stepped once
  a second instead (economy halves durations, which would make a clock lie; rest may not move, and
  `grammar.reduced` keeps the meaning). Focus on the burning frame pauses it; the frame's
  `aria-label` carries the whole seconds left and a polite live region announces start ("Sending
  message in 10 seconds"), revert and commit, worded by verb. Disconnecting a burning fuse commits
  after a microtask (a move does not). Jobs: progress, interrupt, warn, confirm, report,
  registered into a provided `ConveyEmploymentRegistry`. Tests: `test/fuse.test.ts`,
  `test-browser/fuse.test.ts` (rect geometry, the burn point moving along the edge, focus hold,
  seal, revert, economy stepping), `test-browser/fuse.reduced.test.ts`.
- `shoal.ts` — `<convey-shoal>`/`shoalLean`/`ghostThickness`/`ConveyShoalJobs`: replaces
  checkboxes and bulk-confirm dialogs. Light-DOM children with `data-id` become `role="option"`s
  of an internal `role="listbox" aria-multiselectable="true"` (`display: contents`, named by
  `label`), with a roving tab stop. Long press (600 ms, 8 px slop) or Ctrl/Cmd-click starts a
  selection; while anything is selected a click toggles (captured, so the item's own click and
  links do not fire), Shift-click extends from the anchor; Space, Shift+Arrows, Home/End, Ctrl/Cmd+A
  and Escape on the keyboard. Controlled: `selected` (property and space-separated attribute) is
  never changed by a gesture; `convey-select` carries `{ selected, reason, id? }`. Selected items
  lean toward the selection's centroid (`shoalLean`: 0.2 of the distance, at most 10 px, tilt up to
  1.5° in proportion to the sideways part, measured from `offset*` boxes so the lean does not feed
  back), animated on `morph`, plus a 1px `currentColor` outline so a selection of one shows. Items
  in `slot="acts"` are shown only while something is selected, absolutely placed 8 px below the
  mass's bottom edge at its left, entering on `reveal` and leaving on `dismiss` (they overlay the
  rows below). Bulk destroy: `state` is a `ConveyReversalState<readonly string[]>` and `item` the
  current selection, so an offer's `detail.reversal.state.destroy(detail.reversal.item)` collapses
  the batch into one Ghost placed by flex `order` where the first item was, `ghostThickness(count)`
  tall (40 px + 4 px per further item, at most 15 further: 100 px), drawing one hairline per item
  under "Undo · N". Restore (click, Enter, Space) un-hides the items and asks to reselect them
  (`reason: 'restore'`); the window (`window-ms`, written from the act by the offer, default 30 s)
  holds while the Ghost has focus (a destroy from the keyboard with focus in the batch or the
  acts moves focus to the Ghost; one from a pointer does not, since a click focuses the offer it
  lands on and the Ghost would then hold its window open) and its end fires `convey-commit` with `{ ids }` (the items stay
  hidden by `data-convey-ghosted` until the caller removes them). The shoal writes `role`,
  `aria-selected`, `tabindex`, inline `transform` and, under a Ghost, inline `order` onto its
  items. Jobs: group, identify, invite, report, receive. Tests: `test/shoal.test.ts`,
  `test-browser/shoal.test.ts` (rows really move toward each other, acts on the mass edge, Ghost
  height and place per count, real focus), `test-browser/shoal.reduced.test.ts`.

- `summons.ts` — `<convey-summons>`/`summonsMatch`/`summonsTermsOf`/`ConveySummonsJobs`: replaces
  the command palette, the help centre and "No results". A labelled `type="search"` field (`label`,
  default "Find an act"; `placeholder`). The acts searched are derived, never listed again: the
  nearest `<convey-system>`'s `ConveyActRegistry` (every `<convey-offer act>`). An act's terms are
  its verb, the words of its id and consequence (subject, `to`, `into`, property, target) and the
  offer's `purpose` and invite text; every query word must begin a term. Typing lifts each match
  where it lives (`translateY(-4px) scale(1.04)` on `reveal`) and recedes the other registered
  acts (`scale(0.97)`, opacity 0.35, on `dismiss`); clearing returns them on `morph`. Under `rest`
  there is no transform: a match gets a 1px `currentColor` outline and the rest fade, at once. The
  active match carries a 2px outline under every policy (focus stays in the field). ArrowDown/Up
  move between matches in page order (scrolled into view), Enter chooses, Escape clears. An offer
  that is not on the page to be seen (`hidden` or `inert` on any ancestor in the flat tree, across
  slots and shadow hosts, or, by `checkVisibility()` where it exists, not rendered, `visibility:
  hidden` or `opacity: 0`) is not matched, since there is nowhere to lift it; a match that leaves
  the page after it was found is dropped before the arrow keys move or anything is chosen. A polite
  live region gives the count and the first three names, the active match ("2 of 3: ..."), and "No
  act matches “...”"; with no match nothing on the page changes and the field plays one Refuse
  shake. Choosing (`choose(entry?)`) fires a cancelable `convey-summon` (`{ act, element, mode,
  query }`), clears, then either escorts (`mode: 'escort'`: scroll, focus the offer's box, one
  `tell` scale pulse on it) or, once `practice.operationCount(act.id) >= fluent-after` (default
  3), presses the real control (`mode: 'invoke'`, `offer.click()`, so a gated act still refuses).
  Practice is counted from every `convey-invoke` of a registered offer into `practice` (a
  `ConveyPracticeRegistry`, its own by default); pressing a lifted control directly also clears
  the summons. Unknown words (3+ letters) go to an optional `resolver(word, knownTerms)` (sync or
  async; answers outside the known terms, throws and rejections count as none; cached until the
  registry or the set of visible acts' terms changes); while one is pending nothing is announced. `convey-summons-change` carries
  `{ query, matches, resolved }`. Writes inline `transform`/`opacity`/`outline`/`outline-offset`
  and `data-convey-summons` on the offers it touches and restores them (also on disconnect).
  `matches` is `Element.matches`, so the results property is `results`. Jobs: locate, identify,
  separate, navigate, report. Tests: `test/summons.test.ts`, `test-browser/summons.test.ts` (the
  match really rises, the rest shrink and fade, escort scrolls/focuses/tells),
  `test-browser/summons.reduced.test.ts`; the WordNet resolver in
  `test/kinetic-summons-resolver.test.ts`. Opening it: `shortcut` (default `/`, `none` for none)
  is a space-separated list in `aria-keyshortcuts` syntax (`/ Control+K Meta+K`), matched by the
  exported `summonsShortcutMatches` (Control, Meta and Alt exactly; Shift exactly for letters and
  named keys, ignored for a symbol unless declared; ARIA's `Space` is the space bar). A press anywhere in the document calls
  `open()` (bring into view, focus, select the text); a combination without Control, Meta or Alt is
  left alone while the person types in an editable element, a summons not on the page (the same
  test as an offer's) does not answer, and a `defaultPrevented` key is left alone, so two summonses take one press once. The
  field carries the combinations as `aria-keyshortcuts`. Escape on an empty field the shortcut
  opened returns focus to where it was, inside another component's shadow root too. Tests: the same three files (a real `/` from the page in
  Chromium, a typed slash staying a slash). Not done: the summons does not restore on blur, and
  only light-DOM `invite` text and `purpose` are searched.
- `tether.ts` — `<convey-tether>`/`tetherGeometry`/`PULL_BACK_PX`/`ConveyTetherJobs`: replaces
  offline banners and retry toasts. Items are descendants with `data-id`, destinations
  descendants with `data-destination` (an item goes to the one equal to its act's consequence
  target, else the first). `send(id, act?)` accepts a network act (`act.crossesNetwork`, else
  `ConveyViolationError`) online or not: online it flies at once on a taut line
  (`convey-tether-send`, the caller's signal to do the real send); offline it hangs — the item
  moves toward the destination by 15 % of the gap (at most 16 px) and stops short, on a slack SVG
  line between their facing edges that bows by 30 % of its length (at most 48 px) on its lower
  side, both on `reveal` (`convey-tether-hang`). Back online every hanging line tightens (a CSS `d`
  animation on `morph`) and each flies from where it hangs, in order. The caller reports:
  `land(id)` draws the line into the destination and settles the item (`confirm`);
  `refuse(id, reason)` runs the line back into the item, returns it (`refuse`) with one Refuse
  shake, and leaves the reason in words under it (`part="reason"`) until `send` again or
  `clear(id)`. A hanging item is a control (`tabindex="0"`, `role="button"` unless the caller set
  them, an `aria-label` saying pressing takes it back): click, Enter, Space, `cancel(id)`, or a
  drag back away from the destination past `PULL_BACK_PX` (40) takes it back on `navigate` and
  fires `convey-tether-cancel`; a shorter drag swings back. Connection: `network="auto"` (default:
  `navigator.onLine` plus `online`/`offline` events), `"online"` or `"offline"`, reflected as
  `connection`; `online` property. Live region: "Message waiting for a connection", "Back online,
  sending 2", "Sending message", "Message sent", "Message not sent: <reason>", "Message taken back"
  (`label` names the item; the verb words follow the act: send, create, alter as saving,
  destroy). Under `rest` the hang and the slack are drawn where they are and every change lands at
  once. An item the caller removes leaves its flight silently. Jobs: progress, warn, interrupt,
  report, receive. Tests: `test/tether.test.ts`, `test-browser/tether.test.ts` (real geometry,
  tightening, land, the reason's place, drag back), `test-browser/tether.reduced.test.ts`. Not
  done: focus is not moved anywhere after a focused item is taken back (the caller decides where
  the draft goes), a flight the network drops mid-way is the caller's to `refuse` or `send` again,
  and the reason overlays whatever is under the item.

- `dog-ear.ts` — `<convey-dog-ear>`/`dogEarSize`/`cloneDraft`/`TEAR_PX`/`ConveyDogEarJobs`: replaces
  "Discard unsaved changes?". Leaving an editor with edits never stops the person: the caller calls
  `fold(id, draft, { act? })` and the top-right corner of the row with that `data-id` folds over
  (`reveal`), drawn in the shadow tree over the row (`dogEarSize`: 30 % of the row's shorter side,
  12 to 28 px; the cut corner painted `--convey-dog-ear-ground`, default `Canvas`, the flap
  `--convey-dog-ear-flap`, outlined in `currentColor`). `resume(id)` (the person re-entered the row)
  hands the draft back and opens the fold (`navigate`). Pressing the fold (click, Enter, Space) presses
  it flat (`confirm`) and fires `convey-commit` with `{ id, draft, act }`; the act (an `alter`,
  `create` or `send`; any other verb throws) only words it ("Draft sent"). Dragging the flap past
  `TEAR_PX` (40), or Delete/Backspace, tears it off (`dismiss`, a copy of the flap falls away): the
  torn corner, with a dashed torn edge, is the Ghost for `window-ms` (default 10 s, the item scope),
  pressing it restores the fold, focus on it holds the window, and its end fires
  `convey-dog-ear-discard`; resuming a torn draft lets the discard stand. Drafts are stored by value
  (the model fact the audit named): `cloneDraft` is `structuredClone` (without it a JSON round trip,
  refusing what JSON would change: a `Date`, a `Map`, an `undefined` property, a non-finite number,
  a cycle) and refuses functions, DOM nodes, `undefined` and any `SharedArrayBuffer` (a clone would
  share its memory) with `ConveyViolationError`. A draft does not
  need its row: one whose row is not in the DOM, or not rendered (`hidden`, `display: none`), is kept
  and drawn when the row appears (a doubled palimpsest field that is not rendered shows no impressions). `drafts`
  (get: a record of folded drafts; set: folds each quietly) and `convey-dog-ear-change` are for an
  app's own persistence (assigned before the element upgrades, it is replayed through the setter; an
  id of `__proto__` is an own property). Folds are placed through `overlayLocal` (`overlay.ts`, which also divides out a scale transform), so they
  stay on their rows inside a host that scrolls; a resize observer on each folded row and a mutation
  observer (children, text, `data-id`, `style`, `class`, `hidden`) redraw them. `window-ms` is held
  to `setTimeout`'s limit (2^31 − 1). One pointer drags at a time, captured from the press; a
  cancelled drag does not swallow the next press. Focus returns to the row, which is given
  `tabindex="-1"` when it is not focusable. The folds are buttons after the rows in tab order ("Draft kept for
  “Groceries”. Press to save it, Delete to discard it"); a polite live region says "Draft kept for
  …", "Draft saved", "Draft discarded", "Draft back". Disconnecting with a torn corner lets its
  discard stand (a move does not). Jobs: report, locate, confirm, receive. Tests:
  `test/dog-ear.test.ts`, `test-browser/dog-ear.test.ts` (the fold on the row's real corner and its
  origin, the flap following a drag, tearing past the mark, the focus-held window, focus back to the
  row on commit), `test-browser/dog-ear.reduced.test.ts`. Not done: nothing folds by itself on
  navigation (the caller knows when its editor leaves with edits), and the folds' tab order is
  after all the rows rather than beside each.
- `palimpsest.ts` — `<convey-palimpsest>`/`palimpsestDiff`/`palimpsestOffsets`/`REGISTER_FRACTION`/
  `ConveyPalimpsestJobs`: replaces sync-conflict modals. `compare(ours, theirs)` (each
  `{ label, values }`) doubles only the `data-field` descendants whose values differ once whitespace
  is collapsed (`palimpsestDiff`; a key that is not an own property is empty) and returns their keys: the field's own
  text is hidden (`visibility`) and both values are printed over it in its own type (font, axes,
  spacing, padding copied from its computed style), out of register like a second pass through the
  press (`palimpsestOffsets`: ours 0.12em left and 0.08em up, theirs the same right and down at 55 %
  ink). Hovering, focusing or pressing the field pulls the impressions a line apart (`reveal`, half
  a line each way, each showing its version's label); leaving settles them (`dismiss`). Dragging an
  impression back over the field at least `REGISTER_FRACTION` (0.75) of the way, or a click, Enter
  or Space on it, keeps it: it registers (`confirm`), the field's `textContent` becomes its value,
  and `convey-palimpsest-choose` fires. The other impression stays as a Ghost (22 % ink, out of
  register) for `window-ms` (default 10 s); pressing it opens the conflict again with the text the
  field had, focus on it holds the window, and its end fires `convey-commit` with
  `{ field, side, value }`, the caller's signal to write the resolution. Comparing again commits any
  pending Ghost first, and clears the other doubles without writing their old text back (the caller
  may have updated it); disconnecting commits too (a move does not). A field the caller replaces
  with a new element of the same key carries its conflict, and a drag begun on a conflict that was
  compared away chooses nothing. A field reused for another key is let go (its visibility given back,
  nothing written to it) until an element carries the key again. Impressions follow their field through a resize observer on each
  field and a mutation observer, as the dog-ear's folds do, with the same pointer, `window-ms` and
  focus rules. Fields hold plain text. The
  impressions are buttons ("Yours: 7 pm. Press to keep"; the Ghost "Ada’s: 8 pm, not kept. Press to
  show both again") in a `role="group"` per field, after the fields in tab order; a polite live
  region says "2 fields differ: Time, Place", "Time: Ada’s kept", "Time: both versions shown".
  Jobs: separate, identify, confirm, report, locate. Tests: `test/palimpsest.test.ts`,
  `test-browser/palimpsest.test.ts` (same type and advance as the field, the real misregistration
  and separation offsets, a drag into register, the Ghost's ink), `test-browser/palimpsest.reduced.test.ts`.
  Not done: inputs and rich text as fields, more than two versions, and separated impressions
  overlap whatever is half a line above and below the field until the pointer leaves.
- `aperture.ts` — `<convey-aperture>`/`apertureOpening`/`APERTURE_ANGLES`/`ConveyApertureRequesters`/
  `ConveyApertureJobs`: replaces permission pre-prompts ("We need your camera"). What needs the
  permission sits shut behind a six-blade iris (two SVG layers: opaque blades in
  `--convey-aperture-blade`, default `#262626` (neutral grey, no hue), then hairline edges in `currentColor`); pressing
  it (click, Enter, Space, `engage()`) is the ask, nothing is asked on load. `request` (JS property,
  returns the grant) or the built-in `permission` requesters (`camera`, `microphone`, `geolocation`,
  `notifications`) do the asking; `state` (`closed|asking|open|refused`) is reflected. Blades turn
  0° closed, 4° on the hover/focus tell (skipped under `rest`), 9° while asking, 92° open (the
  opening clears the box); a blade is a half-plane hinged on a pin at radius 1.5, so the opening
  is a regular hexagon of inradius `1.5 sin γ`. A grant fires `convey-aperture-open` with the value
  and the content is no longer inert; closing (`close()`) stops any tracks of the value. A denial
  (`isPermissionDenial`) shuts it again with one Refuse shake and says why in its label
  (`apertureReason`: "Camera blocked. Allow it in this site's settings", "No camera found", "Camera
  unavailable"), fires `convey-aperture-refuse`, and the aperture becomes an escort: pressing it
  fires a cancelable `convey-aperture-escort` and travels to the `<convey-gate-location>` named by
  `gate`. It is itself a `ConveyActGate` (`gate`, satisfied while open, `livesAt` its `identity`),
  so an act can `requires` it. The Permissions API is read without asking: denied at connect, it
  starts refused; allowed later in settings, it re-asks and opens by itself; revoked while open, it
  shuts. Jobs: invite, locate, warn, report, receive. Tests: `test/aperture.test.ts`,
  `test-browser/aperture.test.ts` (hit-testing the blades: asking leaves a pinhole, open nothing),
  `test-browser/aperture.reduced.test.ts`. Not done: no sound or haptics, and one permission per
  aperture.
- `understudy.ts` — `<convey-understudy>`/`growFrom`/`understudyReading`/`UNDERSTUDY_GHOST_PX`/
  `ConveyUnderstudyJobs`: replaces onboarding carousels and empty-state tours. A collection that
  starts empty shows one example of itself (the child marked `data-understudy`; real items are
  `[data-id]`), performs it once when first seen (IntersectionObserver, immediately without one),
  and rests. The performance: the example grows out of the create control (`origin`, an id) on
  `tell`, each `[data-understudy-step]` pulses once, then it settles to a resting 55 % opacity with
  a dashed edge on `dismiss`; it is `inert` throughout and read aloud as "Example note: Groceries.
  Swipe to archive" in a polite live region. The first real item folds it to a 28 px strip on
  `dismiss` and the shadow `.ghost` button lays over it ("Example note · bring back"); the button
  reaches the 44 px touch size through an invisible `::before`, not by growing the strip; the folded example
  is clipped to exactly the strip (`box-sizing`, `padding-block`, `visibility` are set and given back), so a
  padded example never peeks out or makes the strip taller. Pressing
  it (`restore()`) brings the example back, focus on it holds the window (`window-ms`, default 10 s),
  and its end hides the example for good (`convey-understudy-dismiss`), giving back every style,
  `inert` and `hidden` the caller had. A collection that already has items, or that empties again,
  never shows it. `replay()` and `dismiss()` are for the app's own flows. Jobs: invite, identify,
  locate, report. Tests: `test/understudy.test.ts`, `test-browser/understudy.test.ts`,
  `test-browser/understudy.reduced.test.ts`. Design: the canvas the two were built to (Claude Design, neutral
greys from the Conveyance demo, Azrienoch type, no hue).

Summons and Tether are in `demo/index.html`, and all of them (six, plus Aperture and Understudy) are on `demo/mechanisms.html` (see "Demo / repo
page"). All six were looked at in headless Chromium screenshots (dsf 2): the
burn at 25 %/65 %, the stepped reduced-motion edge, the seal, the leaning mass with its acts and
Ghosts of 3 and 6; "delete" lifting two Delete offers among eight, "erase" finding the same two
through WordNet, the escort's focus ring, the reduced-motion outlines; two messages hanging on slack
lines, the lines tightening on reconnect, and a refusal's reason under its message; three notes
folded at the corner, a flap mid-tear and the torn corner left behind; an event whose time and place
print twice out of register while its title reads once, a field pulled a line apart with both
labels, and a registered value over its faint Ghost.

Plus two enforcement/audit primitives from convey's top-level package:

- `employment.ts` — `ConveyJob`/`ConveyEmploymentRegistry`/`<convey-employment>`:
  `employment.four-jobs` — every element does at least `minimumJobs` (default 4) declared jobs,
  or is honestly `ambient` (`employment.ambient`). There is no ambient budget: canon retired it
  (`employment.ambient-budget`), so `ambientCount` is reported and never enforced, and the
  `ambientBudget` option is still accepted but ignored (`@deprecated`). The job list has canon's
  twelve, `receive` included (`employment.jobs`); canon and `convey` derive `invite`/`locate`/
  `identify`/`receive`, while this port derives none, so all twelve are declared.
  `<convey-system>` provides one `ConveyEmploymentRegistry` for every descendant, so counts are
  per surface; a
  `<convey-employment>` with no `<convey-system>` above it gets its own fresh, unshared registry,
  as `convey`'s `staticCompositionLocalOf { ConveyEmploymentRegistry() }` default does.
- `practice.ts` — `ConveyPracticeRegistry`/`conveyPracticeDecay`/`decayed`: `practice.decay` —
  an element's recorded operation count decays a motion's ceremony (a tween shortens, a spring
  stiffens) toward a floor, never fully removing it.
  `providePracticeRegistry`/`nearestPracticeRegistry` are convey's `LocalConveyPracticeRegistry`:
  `<convey-system>` provides one (`system.practiceRegistry`) and `<convey-tell>` counts its uses in it.

The state model, the layer the stateful elements are built on (tranche B of the parity plan, in
`tasks/todo.md`), detailed in [`docs/STATES.md`](docs/STATES.md); it ports convey's `ConveyState.kt`,
`ConveyStateMotion.kt`, `ConveyStateHost.kt` and `ConveyTell.kt` and the in-place helpers in `ConveyField.kt`:

- `state.ts` — `ConveyState` (a const object of the nine words `rest`, `pressed`, `focused`, `selected`,
  `blocked`, `yielding`, `settled`, `refused`, `residue`, in convey's order, and the union type),
  `isTransient` (pressed, refused, settled), `acceptsAct` (rest, focused, selected, pressed),
  `ConveyLabels` with `labelForState` (refused falls back to blocked, then rest) and
  `parseConveyLabels`, `conveyInPlaceReason`, `conveyStateDescription` (convey's
  `conveyFieldStateDescription`), `conveyFieldSubmit`, `refuseMillis`/`yieldPeriodMillis`/`yieldMaxMotion`
  (read through `librarySpec`, so an older grammar still works) and `ConveyStateController` (`refuse`,
  `yieldWhile`, 260 ms refuse and 500 ms settle by default, `cancel`). Convey defines no other rule on a
  state (nothing called inert or loud): the membership of `isTransient` and `acceptsAct` is the whole of it.
- `state-motion.ts` — `applyStateMotion(el, state, options)`, convey's `conveyStateMotion`: a blocked
  element leans 10px toward its gate (`morph`), pressed squeezes to 96% (`confirm`), yielding compresses to
  97% and fills in place, refused shakes once (6px; 20/30/25/25 % of the `refuse` duration, each step on
  Compose's default tween easing, the parts summing exactly to the duration; a snap `refuse` plays
  nothing), settled overshoots to 106% once (`confirm`). It writes the individual `translate` and `scale`
  properties (never `transform`) and the shake is additive. Also `applyYieldFill`, `applyInputYieldPulse`
  (1 to 0.45 opacity, convey's `rememberInputYieldPulse`) and `attachFocusRing`. Everything goes through
  `safeAnimate`/`animateChange`, so under the `rest` policy nothing plays and every change lands (see the
  parity notes below).
- `stateful.ts` — `ConveyStatefulElement`, the base the later stateful elements extend (field, stepper,
  choice, hold, notice, sheet, menu, disclosure, tabs, rail, fab, morph control, slider). It has no tag. It
  owns `state` and `labels`, the controller (`refuse()`/`yieldWhile()`), `handlePress()`, the motion, a
  clipped `fill` part, a `ring` part, `aria-description`/`aria-busy` and a hidden polite live region for the
  reason, and registers `jobs`. It is never `disabled` and never `aria-disabled`. The shadow root is
  `static bodyTemplate` plus `static stylesheet`; hooks are `describe()`, `stateChanged()`,
  `labelsChanged()`, `semanticsTarget`, `jobs`, `publishSemantics()`. Attribute callbacks that an upgrade
  fires before `connectedCallback` are ignored until it has run, so a field that is blocked in the markup
  does not announce itself on load.
- `input-message.ts` — `<convey-input-message text>`, convey's `ConveyInputMessage` (internal there): the
  line that unfolds under an input on `reveal` and folds away, a polite live region, `aria-hidden` while
  folding.
- `state-host.ts` — `<convey-state-host state targets>`, convey's `ConveyStateHost`: one persistent element
  whose shape, colour, content colour, size and content morph together on `morph` (`data-state` children,
  a `targets` map; `animateChange` supplies the "from the size the content really had" that convey's
  `WrapAwareExtent` computes by hand).
- `tell.ts` — `<convey-tell>`, convey's `ConveyTell`: the first-use gesture hint. The pure functions
  (`tellFrame`, `tellDecay`, `tellShouldTeach`, `tellDirection`, `tellDotPosition`, `tellDescription`)
  carry convey's numbers (15 %/70 % breakpoints, 26px nudge, 14px finger, 0.667 travel, 900 ms replay
  delay, decay 0.75, silent after 3); the element counts uses in the practice registry, plays the pulse
  on the `tell` spec shortened by `decayed` (1400, 1050, 787 ms), and registers four jobs.

**Parity notes (the state model).** Where this port differs from convey on purpose:
`ConveyState` is a const object of lowercase words and a union, not an enum, and an unknown word reads as
`rest`; the web has no `stateDescription`, so the state's words are `aria-description` on the control (with
`aria-busy` while yielding) and a polite live region speaks a reason when it appears or a refusal happens,
where Compose's `ConveyInputMessage` is itself the live region (the web one is not announced on first
render, since an AT does not announce a region that arrives populated, and its old words are `aria-hidden`
where Compose uses `clearAndSetSemantics`); the focus ring shows for `:focus-visible` (keyboard or switch),
where Compose's `conveyFocusRing` shows for any focus; reduced motion is two things here, the
`ConveyMotionPolicy` (`prefers-reduced-motion` maps to `rest`, which is how `<convey-yield>` and the
reversal code already work) and a snap grammar meaning (a snap `refuse` plays no shake, a snap `yield`
may not loop, a snap `tell` never teaches), where in Compose reduced motion is only the snap grammar; a
blocked element's lean goes toward the inline end and mirrors in a right-to-left page (`leanToward` picks
the other side), where Compose's caller mirrors the layer; the pressed squeeze follows pointer presses the
base tracks, a subclass calls `setPressing` for keys; the Tell takes `used()` (a method and a bubbling
`convey-tell-used` event) where Compose hands content a `used` callback, defaults its practice key to the
element, paints the finger in `primary` since there is no `ConveyTone`, and registers its four jobs without
convey's declared/derived split (the web registry has none); an invalid `decay-rate` throws a `RangeError`
that is reported, not thrown to the caller (see "A real platform difference from Compose"); the controller
returns promises and `cancel()` stops a pending move, where Compose cancels the coroutine; `<convey-state-host>`'s
`state` is any word the page declares, with a `targets` map, and clips with `overflow: hidden` and the shape;
`ConveySubmitButton` is not ported (the demo builds it from the host); `ConveyInputMessage` is a public
element. There is one Refuse shake: `escort.ts`'s `playRefuseShake` (the escort, offer, switch, summons, tether, scrub
field and baton) plays the engine's keyframes (`refuseShakeKeyframes`: convey's 20/30/25/25 split, 6 px, each step on
Compose's default tween curve, `composite: 'add'` over any `translate`), timed by the grammar's `refuse` duration. The
`refuse` spec's easing no longer shapes the shake (convey's steps tween on the default curve), and a snap `refuse`
plays nothing rather than a zero-length shake. The swing shake sieve, prose and chemistry play is a different
convey function (`conveyRefuseShakeOffset`) and stays in `invention-support.ts`.

<!-- B2 inputs: begin -->
The inputs, the first elements built on `ConveyStatefulElement` (tranche B of the parity plan), detailed in
[`docs/INPUTS.md`](docs/INPUTS.md); they port convey's `ConveyField.kt`, `ConveyStepper.kt`, `ConveyChoice.kt` and
`ConveyHold.kt`:

- `field.ts` — `<convey-field>`: a real `<input>` (read-only, never `disabled`, while blocked or yielding) with a label
  that travels up, a bar that fills and breathes while yielding, a check when settled, the error colour when refused,
  and the reason said in place by a `<convey-input-message>`. `conveyFieldLook` and `conveyFieldAcceptsInput` are
  convey's pure functions (the submit rule, the reason and the description are `state.ts`'s). Form-associated.
- `stepper.ts` — `<convey-stepper>`: `stepperResolve`, `stepperRollDirection`, `stepperMessage`, `stepperDescription`
  and `stepperRangeSteps` are convey's logic 1:1; an ARIA spin button with a rolling number, refused at a limit with
  the limit in words, a yield bar along its bottom edge.
- `choice.ts` — `<convey-choice>` and `<convey-option>`: the five pure functions (`conveyChoiceOptionBlocked`,
  `conveyChoiceOptionReason`, `conveyChoiceTap`, `conveyChoiceCoerceSelection`, `conveyChoiceRowMotion`); a radio group
  (round marks) or a checkbox group (square marks), each blocked row carrying its reason, with its own lean, lock
  and shake.
- `hold.ts` — `<convey-hold>`: `holdPressDecision`, `holdProgress`, `ConveyHoldTimer` and the words, convey's logic 1:1;
  the fill is driven by the real elapsed time, release early springs back, completion confirms once, then a check, then
  a collapse that leaves an Undo.
- `input-support.ts` — internal: `meaningTiming`, `attachPressSqueeze`, `animateTogether` and the focus-ring CSS the four
  share. Not exported from the package entry point.

**Parity notes (the inputs).** Where this port differs from convey on purpose: callbacks are events
(`convey-change`, `convey-confirm`, `convey-cancel`, `convey-undo`, `convey-submit`, `convey-refuse`); the stepper and
the choice are controlled like `<convey-switch>` (they ask for the change and do not make it) with an `auto` opt-out for
plain markup; the stepper and the hold show `refused` themselves on a refused press where convey's caller does it in
`onRefused`; the stepper's yield bar is the engine's looping fill where convey draws a bar that fills once and holds;
a settled field plays the engine's overshoot on the whole element (convey draws a settled field's box at `Rest`), and
the field, the stepper and the choice do not squeeze as a whole (their buttons and rows do, as convey's `conveyPress`
does); there is no density lever on the web (the control height is `--convey-control-height`, 52px, never under 48px);
the stepper's number is the focusable ARIA `spinbutton` with the buttons out of the tab order, where convey's buttons
are focusable and the value is a progress range; the choice's arrow keys move focus and Space or Enter chooses, where
the ARIA radio pattern chooses on the arrow (so a blocked option can be reached and heard without being refused); each
element draws its own focus ring inside the part that holds focus, because the base's ring listens on the host and a
host that only contains the focus is `:focus` but not `:focus-visible` in Chromium, so the base's ring would never
show for a field's input or a hold's button; the hold's long-click accessibility action has no web equivalent, so a
click that did not come from a pointer or key press (assistive activation) confirms directly, and `hold-millis` is a
safety duration that reduced motion does not shorten (the fill still advances under reduced motion, it is progress);
the reason said in place is `aria-hidden` on the visible message and spoken once by the base's live region.
<!-- B2 inputs: end -->

And the remaining supporting primitives, completing `convey`'s enforcement/motion vocabulary:

- `affordance.ts` — `ConveyAffordance`/`applyConveyAffordance`/`<convey-affordance>`:
  self-revealing interactivity — an element teaches its own interactivity once through movement
  (press-hint, swipe-hint, drag-hint, expand-hint), then stops. Timing comes from the grammar:
  press-hint from its `meaning` (default `confirm`), a drag-hint cycle is one `tell`, swipe- and
  expand-hints take 500/1400 of `tell` (500 ms by default) and keep their own curves; a snap
  `tell` plays none of those three. `<convey-affordance>` uses its `<convey-system>`'s grammar
  (it used the default before). `conveyPracticedAffordance`
  (Kotlin's practice-gated affordance) lives in `practice.ts` since it also needs
  `ConveyPracticeRegistry`: once `key` has recorded an operation, the Tell has already taught its
  lesson and is silently replaced with `ConveyAffordance.None`.
- `interaction.ts` — `conveyRipple`/`conveyPress`/`conveyLongPress`/`conveySwipe`: the interaction
  layer — ripple teaches WHERE a touch registered, press-scale teaches THAT it was received,
  long-press's SVG progress ring teaches HOW MUCH LONGER to hold, swipe resistance teaches THAT
  there's content beyond the edge.
- `transform.ts` — `conveyScaleOnPress`/`conveyLiftOnHover`/`conveyRotateOnHover`/`conveyScaleIn`/
  `conveySlideIn`: the five named transforms, each attached to an existing element (no Modifier
  chain on the web to compose several through the way `Modifier.conveyTransform { }`'s DSL does).
- `morph.ts` — `ConveyMorphController`: persistent visual identity across state changes — one
  element demonstrating its full range rather than old content vanishing and new content
  appearing. Uses CSS's own native `border-radius`/`clip-path` interpolation rather than the
  Kotlin original's from-scratch path-sampling engine — see the class doc for exactly which shape
  pairs that covers and which it doesn't.
- `life.ts` — `ConveyLife`/`applyConveyLife`/`triggerConveyLifeBurst`: continuous idle motion
  (Breathe/Twinkle/Wobble) for chrome that should never look inert, distinct from
  `ConveyAffordance` (teaches once, then stops) — `ConveyLife` never stops on its own.
- `scroll-parallax.ts` — `ConveyScrollParallax`/`ConveyScrollParallaxController`:
  `body.scroll-entrance` ("The Body Block") — the scroll-linked-animation
  infrastructure — genuinely new, not a port of anything that already existed on either
  platform. `ConveyScrollParallax` is pure, dependency-free math (`entranceProgress`/
  `translation`) identical in shape to `convey`'s own `ConveyScrollParallax.kt`, so both
  platforms agree on what "entrance progress" means even though their rendering mechanics
  differ. `ConveyScrollParallaxController` owns one scrolling container's effect for every
  registered item: a single rAF-throttled `scroll` listener reads each item's live
  `getBoundingClientRect()` against the container's own and writes `transform`/`opacity`
  directly, skipping any framework re-render — the same "read position, write a transform"
  discipline `convey`'s `Modifier.conveyScrollParallax` gets from `graphicsLayer`'s draw-phase
  state reads.

### Cross-cutting infrastructure

- `base.ts` — `ConveyElementBase`: every element extends this rather than `HTMLElement`, which
  does not exist on a server, so importing the package from a server module does not throw. Every
  `customElements.define` is guarded the same way. `scripts/verify-package.mjs` imports both
  entry points in Node to keep this true (the kinetic classes too).
- `upgrade.ts` — `upgradeProperty`/`upgradeProperties`: a JS property assigned to an element
  before its definition runs is an own data property that would shadow the class accessor after
  the upgrade (the setter never runs). Every element with a settable JS property re-assigns each
  one through the accessor at the top of `connectedCallback` (`test/upgrade-property.test.ts`).
  The kinetic elements import the same helper (still re-exported from `kinetic/kinetic-text.ts`).
- `context.ts` — `whenContextReady(el, run)`: HTML parsed before any module runs upgrades
  elements in definition order, so a descendant can connect before `<convey-system>` is defined.
  A component that needs the nearest registry waits on `customElements.whenDefined('convey-system')`
  when an undefined `convey-system` ancestor exists, and cancels on disconnect (a throw after the
  wait is reported with `reportError`, as a `connectedCallback` throw is). `grammarOf` lives here,
  not in `system.ts`, to keep `enter.ts` and `system.ts` out of an import cycle (the cycle made
  `<convey-system>` upgrade fail with a temporal-dead-zone error depending on import order).
- `tokens/motion.ts` — `ConveyMotionPolicy` (`full`/`economy`/`rest`): `prefers-reduced-motion`
  maps to `rest`, named sources can only ask for less, and endless loops (idle life, the drag
  hint, the indeterminate yield) stop. `safeAnimate` honours it and is the only place a held
  `fill` is handled: the end state is committed to inline style on finish and the animation is
  cancelled, because a held fill outranks inline style forever. `animateChange` is the FLIP-style
  helper (read computed before and after a mutation, play with no fill) that makes interrupted
  transitions retarget from where the element is drawn. Give every animation both keyframes: a
  lone keyframe is the animation's END, so an entrance written as one frame plays backwards.
- Weight validation: `syncWeightRegistration` throws `ConveyViolationError` for an unknown
  `weight` after leaving the registry consistent; colour-only components use
  `parseConveyWeight`. The expressive badges render asynchronously, so an invalid weight there
  surfaces as an unhandled rejection rather than a thrown error.
- Form and keyboard semantics are part of each component's contract, not decoration:
  `<convey-switch>` is a form-associated `role="switch"` (`auto` makes it toggle itself for plain
  forms); clickable cards, list items and chips activate only on keys pressed on the surface
  itself, and a clickable card or list item does not also activate for a click on a control
  slotted inside it (a button, link, label, field, editable region, an element with an
  interactive role such as `radio`, or a clickable `<convey-chip>` and a chip's remove button; a
  chip that is only a label does not count; internal `nested-control.ts`); segmented controls are a `radiogroup` with arrow keys; the reversal residue, offer box
  and act text are focusable buttons. `<convey-escorted>` blocks in the capture phase, so a
  blocked act (click, Enter in a field, programmatic `click()`) never reaches its handler or
  form. `requestSubmit(submitter)` does not click the submitter, so it bypasses an escort.
- `<convey-design>`: `column` places each row and `mirrored` is marked; the DOM measurer measures
  at the weight a line will render at and re-solves when `document.fonts` finishes loading.

### `kinetic/` — the WordNet+VerbNet-backed kinetic-typography layer

A **separate entry point** (`@hereliesaz/convey-web/kinetic`, `src/kinetic/index.ts`), not
re-exported from the main `index.ts` — its data assets (~1.5MB verb, ~10MB noun, both
WordNet-derived) are opt-in, never part of the default bundle. See
`src/kinetic/data/README.md` for the data format and regeneration steps, and
`THIRD_PARTY_NOTICES.md` for its license (Princeton WordNet 3.0 requires the notice travel
with any redistribution; VerbNet 3.3 is a build-time-only input, never redistributed as raw
data — same discipline `convey`'s own Kotlin data follows).

- `verb.ts` — `ConveyVerbLexicon`/`loadConveyVerbData()`: deterministic verb classification
  (`ConveyVerbClass`, 22 cases — 15 WordNet lexicographer domains plus 7 VerbNet-derived
  refinements plus `Unclassified`) via Simplified Lesk word-sense disambiguation over real
  WordNet 3.0 + VerbNet 3.3 data, plus `toEventTimeline()` (a verb's reduction onto the
  physical-event booleans `svo-scene.ts`'s force simulator drives from) and `toConveyLife()`
  (a verb class's idle-motion profile). Data loads asynchronously (`await
  loadConveyVerbData()`) — the Kotlin original's data is compiled into the binary and can
  afford a synchronous `by lazy`; this port's data is a separate fetched/bundled asset, so
  every classification function throws until loading resolves. `verbSenses(word)` (also
  `ConveyVerbLexicon.senses`) lists a verb's senses as `{ offset, gloss }`, most frequent first:
  two verbs sharing an offset are synonyms.
- `summons-resolver.ts` — `conveyVerbResolver`/`nearestKnownVerb`: `<convey-summons>`'s WordNet
  resolver, here so the main bundle never loads the data. Nearest known term to an unknown word:
  the same lemma, else a shared synset ("erase" → delete, "mail" → send, "modify" → alter), else
  one named in the other's gloss; never the lexicographer domain alone (no guessing).
  `conveyVerbResolver` loads the verb data on first use and answers `null` if that fails.
- `lexicons.ts`/`lexicon-state.ts` — `loadConveyLexicons()` loads both blobs; a rejected load is
  never cached, so the next call retries, and an explicitly supplied blob replaces earlier data.
  `lexiconsLoaded()`/`subscribeLexicons()` let components re-render when data arrives.
- `motion.ts` — how the kinetic elements consult the shared `ConveyMotionPolicy` (`rest` stills
  them; `prefers-reduced-motion` sets `rest`) plus a per-element `motion="off"`.
- `noun.ts` — `ConveyNounLexicon`: the same WordNet-data/Simplified-Lesk shape as `verb.ts`,
  classifying animacy and count/mass instead. Returns `null` (not `Unclassified` — nouns have
  no catch-all case) when a word can't be resolved.
- `force-dynamics.ts` — `Vec2`/`ConveyRigidBody`/`ConveySpringMassBody`/`ConveyGaitOscillator`/
  `attraction`/`repulsion`/`hasCollided`: the pure-math 2D physics primitives `svo-scene.ts`
  consumes, symplectic-Euler-integrated, no external physics dependency — same hand-scoped
  primitive set as the Kotlin original's `foundation/ConveyForceDynamics.kt`, ported by direct
  translation (self-contained, no data dependency, no web-platform gap to navigate).
- `kinetic-text.ts` — `<convey-kinetic-text>` (per-grapheme idle motion via `Intl.Segmenter`,
  so emoji and combining marks stay whole; the glyph spans are `aria-hidden` and one visually
  hidden node carries the text; `triggerBurst()`, the
  imperative equivalent of the Kotlin original's `triggerKey`-change detection since there's no
  composition lifecycle to hook a key comparison into) and `<convey-kinetic-sentence>` (per-word
  motion from `ConveyVerbLexicon`'s classification of each word, each word its own
  `<convey-kinetic-text>` instance so within-word stagger still applies).
- `svo-scene.ts` — `<convey-svo-scene>` and `parseSvoHeuristic()`: splits a sentence into
  subject/verb/object via a heuristic chunker (deliberately not a real syntactic parser — see
  its own doc comment for a live example of the resulting limitation; a comma, semicolon or colon
  ends a clause), classifies the nouns and verb, and drives `force-dynamics.ts` to animate the
  subject toward the object (translate, collide, squash/stretch, gait bob/tilt for an animate
  subject). The stage is measured from the element (`scene-height`, optional `scene-width`), the
  object is kept inside it and the subject's travel is scaled to fit, so the collision is always
  on stage. The `requestAnimationFrame` loop keeps its handle, stops when the bodies settle
  (`convey-svo-settled` fires), pauses while off screen or in a hidden tab, and is cancelled on
  disconnect; integration is frame-rate independent. `replay()` runs it again. At `rest` motion
  the scene renders its final layout without running the loop. It renders plain text until the
  lexicons load and re-renders when they do. Falls back to `<convey-kinetic-sentence>` when the
  heuristic can't split the sentence or the verb has no spatial component.
- `body.ts` — `<convey-body>`/`ConveyBodyClassifier`: the Body Block, a body-prose sibling to
  `design.ts`'s heading-hierarchy primitive, for `paragraph`/`quote` roles rather than semantic
  levels. The Conveyance repository drafted it as Parts XI-XII (commit 27339e6); its text now lives under
  the stable ids `body.premise` to `body.limits` in `docs/SPEC-CLAUSES.md`, which `body.ts`'s doc
  comment cites. Each
  row is a real `<p>`/`<blockquote>` with one `<span>` per word and real space text nodes, so
  the text stays selectable and screen readers read prose. One classification pass over every
  word (the same WordNet+VerbNet engine as `kinetic-text.ts`) drives the word's idle motion
  (`toConveyLife()`) and its font weight, fluidly per word (`verbWeightDelta`/`nounWeightDelta`
  are a deliberate, coarse three-bucket judgment call, not empirically validated). The weights
  are type, so they stay under reduced motion; the movement does not. Light-DOM `<p>`/
  `<blockquote>` children are read as lines and kept in sync by a `MutationObserver`. Lines
  enter as they come into view: scroll-linked through `ConveyScrollParallaxController` when the
  element is its own scroll container (given a CSS height smaller than its text), otherwise a
  one-shot entrance per line, and a block that does not scroll never clips a held line, which
  would keep it out of the observer's sight. A resize re-measures a scroll-linked entrance and
  leaves a flow entrance alone, so lines already seen do not hide and replay; a resize that makes
  the block start or stop scrolling switches entrance for the lines that have not entered yet
  (rows that entered are remembered per row; `test-browser/yield-body.test.ts`).
  `load` is `connect` (default), `visible` or
  `manual`; `retry()` tries a failed load again, `convey-lexicon-error` fires on failure, and
  `data-lexicon` reads `idle | loading | ready | failed`. It renders plain text first and
  re-renders when data arrives. It lives in the `kinetic/` entry point because classification
  is load-bearing for its layout. An earlier version of the demo, which had a `<convey-body>` section, was checked in headless Chromium:
  heavy-verb words ("sprints", "chasing") render bolder than cognition-verb words
  ("considered", "weighing") in the same line.

The data pipeline (`scripts/lexicon-pipeline.mjs`, driven by `scripts/generate-lexicon-data.mjs`)
is a reconstruction of `convey`'s generator, which is not checked into that repository, so it is
measured rather than assumed: `node scripts/lexicon-parity.mjs` diffs the blobs against the
sibling's compiled ones and `test/fixtures/kotlin-parity-known.json` pins the reviewed result
(noun data identical; verb domains, lemma order and exceptions identical; 1494 of the sibling's
1502 refined verb senses match, 8 differ in class and 2 are refined only here). Which side is
right for those 10 senses is not established. The refinement rules, the override order (last class
id by code unit wins) and the licence-header handling are documented in
`src/kinetic/data/README.md`.

Several real jsdom-vs-real-browser gaps were found and fixed while writing these mechanisms'
tests, all guarded the same way `safeAnimate()` guards `Element.animate()`: `scrollIntoView()`
isn't implemented in jsdom either (`escort.ts` feature-detects it); neither is pointer capture
(`interaction.ts`'s `conveySwipe`); jsdom has no global `PointerEvent` constructor at all (a
test-infrastructure gap only — production code only listens for pointer events, never
constructs one); `getComputedStyle(el).position` returns `''` rather than the real default
`'static'` for an unset position (`interaction.ts`'s hover-lift/long-press ring positioning
guards against both); and setting `.style.width = '0'` round-trips as `'0px'` per the CSSOM
spec's own serialization (not a bug — `yield.ts` just sets `'0px'` directly).

## Authoring elements (tranche C4: margin, fidelity, scope, graft, nucleation, burn)

Ports of `ConveyMargin`, `ConveyFidelity`, `ConveyScope`, `ConveyGraft`, `ConveyNucleation` and
`ConveyBurn`. Full detail, the Compose-to-web mapping and every deliberate difference are in
[`docs/INVENTIONS-C4.md`](docs/INVENTIONS-C4.md); live in [`demo/inventions-c4.html`](demo/inventions-c4.html)
(copied beside the other pages by `pages.yml`).

- One module each: `margin.ts`, `fidelity.ts`, `scope.ts`, `graft.ts`, `nucleation.ts`, `burn.ts`,
  exported from `index.ts` (state holders, elements, pure functions, `*Jobs`). The helpers
  they share (`alpha`, `employ`, `meaningTiming`, `setExpanded`) live in `invention-support.ts` (see below).
- Tags: `<convey-margin>`, `<convey-fidelity>`, `<convey-scope>` (provider) with `<convey-scope-block>`,
  `<convey-graft-seam>` and `<convey-graft>` (the same element), `<convey-nucleation>`, `<convey-burn>`.
  State holders are classes with `onChange`; set `el.state` to share one.
- Pure rules pinned by `test/inventions-c4-pure.test.ts` (convey's own test cases plus boundaries);
  element semantics by `test/inventions-c4-elements.test.ts`; layout, motion, palette and shape by
  `test-browser/inventions-c4.test.ts`, and the reduced-motion twin `inventions-c4.reduced.test.ts`.
- Parity notes (see the doc): Scope is a `button` only while compressed (a button cannot hold a field),
  a `group` otherwise; Nucleation adds Escape and takes its seed in viewport coordinates; Graft ports the
  state, `conveyGraftRelocate` and the seam, and the web adds `<convey-graft-ghost>` and
  `<convey-graft-banner>` beyond convey: its kdoc describes the ghost outline and the viewport-edge
  banner but draws neither and has no `ConveyGraftBanner` (convey documents it but does not draw it;
  the web does; tests in `test/graft-ghost-banner.test.ts`, `test-browser/graft*.test.ts`); touch targets reach 44 px; shapes and colours follow
  `<convey-system>`. Checked by hand in headless Chromium against a build of the demo page at 1440 and
  390 px (no console errors, no horizontal overflow, one screenshot looked at); not checked on a real
  display, a touch device or a screen reader.

## A real platform difference from Compose, found while testing this

Per the WHATWG custom elements spec, an exception thrown inside a reaction callback
(`connectedCallback`, etc.) is *reported* — the DOM's own "uncaught error," visible in the
console/devtools and to a `window.addEventListener('error', ...)` listener — not propagated to
whatever DOM call triggered the connection (`appendChild`, `innerHTML`, ...). Confirmed against
jsdom's own spec-correct implementation while writing `<convey-list-item>`'s weight-enforcement
test, not assumed. Compose crashes composition synchronously on the same `ConveyWeightRegistry`
violation; the web port still fails loud, just asynchronously rather than by unwinding the call
stack. Documented directly on `ConveyWeightRegistry.register()`.

## What's actually here today

**Built, tested:** the full tokens/grammar/weight enforcement layer, every component from
`convey`'s first concrete-visual-component batch (the same 9 listed in `convey/AGENTS.md`), all
six framework-named "Replaces X" mechanisms (Escort/Reversal/Yield/Migration/Offer/Enter),
Employment (`employment.four-jobs`)/Practice-decay (`practice.decay`) enforcement, the remaining supporting primitives —
`ConveyAffordance`, `ConveyInteraction`, `ConveyTransform`, `ConveyMorph`, `ConveyLife` — and
now the WordNet/VerbNet-backed kinetic-typography layer (`ConveyVerbLexicon`/`ConveyNounLexicon`,
the pure-math force-physics primitives, `<convey-kinetic-text>`/`<convey-kinetic-sentence>`/
`<convey-svo-scene>`) as a separate `@hereliesaz/convey-web/kinetic` entry point,
`ConveyType` — this library's official typeface (Azrienoch, a multiplex variable font),
the from-scratch scroll-linked-animation infrastructure (`scroll-parallax.ts`), the Body Block's
`<convey-body>` (`kinetic/body.ts`), the real M3 Expressive shape vocabulary
(`tokens/expressive-shape.ts`) and type scale (`tokens/expressive-type.ts`), and the rest of
`conveyance-expressive`'s own composable gamut (`components/expressive-badge.ts`,
`components/expressive-offer.ts`), the Act model (`act.ts`) with `<convey-offer act>`, and the six
invented mechanisms `<convey-fuse>`, `<convey-shoal>`, `<convey-summons>`, `<convey-tether>`,
`<convey-dog-ear>`, `<convey-palimpsest>`, `<convey-aperture>` and `<convey-understudy>` —
`npm test` passes: 2240 tests in 166 files (jsdom, real-Chromium and reduced-motion projects, the kinetic ones
included), then the package check. The state model (`state.ts`, `state-motion.ts`, `stateful.ts`,
`input-message.ts`, `state-host.ts`, `tell.ts`, see `docs/STATES.md`) is built and tested; the field, stepper, choice and hold (`docs/INPUTS.md`), the notice, sheet, menu and disclosure (`docs/OVERLAYS.md`), the tabs, rail, fab and morph control (`docs/NAVIGATION.md`) and the slider (`docs/SLIDER.md`) extend it. `npm audit` reports 0 vulnerabilities; the two moderate ones it used to report
were `minimatch` under the dev-only `@microsoft/api-extractor`, fixed with an `overrides` entry in
`package.json` (api-extractor declares minimatch 10.x, so 11.x is outside its tested range; the build and
the emitted types pass the package check). The CI workflow runs the same commands.

**Not yet done:** two honest gaps within what is built. `ConveyMorph` uses CSS's native shape
interpolation rather than a from-scratch path-sampling engine (fewer shape-pair transitions
than the Kotlin original — see its own doc comment). And the kinetic data pipeline is a
reconstruction of `convey`'s undocumented generator, matching it on all but 10 refined verb
senses (see `src/kinetic/data/README.md`). Not built: a Reversal ghost trail when the SVO scene
replays, and dragging a verb onto a sentence.

<!-- parity-c5:begin -->
## Invention support (`src/invention-support.ts`)

One module for the helpers every invention element (C1 to C5) shares; the web counterpart of convey's
`foundation/ConveyInventionSupport.kt`. Internal, not exported from `index.ts`; tested by
`test/invention-support.test.ts`. It holds `f32` (`Math.fround`), `roundToInt`, `alpha` (colour at a percent,
`color-mix`), `employ` (register jobs with the nearest employment registry once the context is ready; returns the
release), `Emitter` (the `onChange` subscribable; the `onChange` state classes extend it), `meaningTiming`,
`setExpanded` (expand/shrink a `hidden` block), and two visually-hidden variants kept apart on purpose:
`SR_ONLY` (an inline `style` string that also resets margin, border and padding and clips with `clip`; used by
the C3/C5 elements) and `VISUALLY_HIDDEN_CSS` (stylesheet declarations that clip with `clip-path`; the live-region
rule of the C1, C2 and C4 elements). It also holds the swing Refuse shake (`refuseShakeOffset`,
`refuseShakeKeyframes`, `playRefuse`) that sieve, prose and chemistry play, which is convey's
`conveyRefuseShakeOffset` sine shape and differs from the engine's 20/30/25/25 step shake in
`state-motion.ts`. The C4 `mix` and `registerJobs` were `alpha` and `employ` under other names and are now
those. The state holders of baton, bench, pleat, thread and return-pin keep their own `subscribe` listener sets:
their API is `subscribe`, not `onChange` (return-pin's listener also takes the added entry).

## Parity tranche C, group C5 (sieve, tug, chemistry, prose, attention grid, topographical layout)

`<convey-sieve>` (`src/sieve.ts`), `<convey-tug>` (`tug.ts`), `<convey-chemistry>` (`chemistry.ts`), `<convey-prose>`
(`prose.ts`), `<convey-attention-grid>` (`attention-grid.ts`) and `<convey-topographical-layout>`
(`topographical-layout.ts`), each with convey's pure functions (32-bit float where convey's are `Float`), a state
class and the element. Shared helpers (`f32`, `roundToInt`, `alpha`, `employ`, `Emitter`, the swing Refuse shake) are in
`src/invention-support.ts`, not exported. The topographical layout's `auto` mode asks a resolver that importing the
kinetic entry point installs (`src/kinetic/topographical.ts`, exported by name from `kinetic/index.ts` because the
package's `sideEffects` list lets the library build drop a bare side-effect import). Tests:
`test/{sieve,tug,chemistry,prose,attention-grid,topographical-layout,invention-support}.test.ts` and
`test-browser/c5.test.ts` / `c5.reduced.test.ts`. Detail and every parity difference:
[`docs/INVENTIONS-C5.md`](docs/INVENTIONS-C5.md). Demo: `demo/inventions-c5.html`, copied by `pages.yml`; checked in
headless Chromium at 1440 px and at 390 px with reduced motion (no page errors, no horizontal overflow), not on a real display.
<!-- parity-c5:end -->
<!-- tranche C1: commitment elements (begin) -->
## Commitment elements (tranche C1: ledger, checkpoint, staging, seal, receipt, sweep)

Ports of `ConveyLedger`, `ConveyCheckpoint`, `ConveyStaging`, `ConveySeal`, `ConveyReceipt` and `ConveySweep`, one
module each (`src/ledger.ts`, `checkpoint.ts`, `staging.ts`, `seal.ts`, `receipt.ts`, `sweep.ts`), tags
`<convey-ledger>`, `<convey-checkpoint>`, `<convey-staging>`, `<convey-seal>`, `<convey-receipt>`, `<convey-sweep>`. Details,
the table of pure functions and every difference from convey are in [`docs/INVENTIONS-C1.md`](docs/INVENTIONS-C1.md);
live in `demo/inventions-c1.html` (copied by `pages.yml`). Tests: `test/{ledger,checkpoint,staging,seal,receipt,sweep}.test.ts`
(the Kotlin `ConveyCommitmentTest` and `ConveyMasterDetailTest` cases, act for act, then each element) and
`test-browser/commitment-c1.test.ts` / `commitment-c1.reduced.test.ts` (layout, family and palette from
`<convey-system>`, the animations, a real held Enter on the seal, and `rest`).

Parity notes: the pure rules are convey's numbers (seal 0/450/900/1600 ms by the act's inertia weight and
reversibility, sweep row padding 6/16, the ledger and staging wordings, the checkpoint badge and state description).
Where the web differs on purpose: the checkpoint toggles from its header only and keeps a closed stage's content in
the DOM (Kotlin's whole card is clickable and removes it under `rest`, which would lose what was typed); the receipt
keeps its drafting surface; the seal's hold works from the keyboard (Enter or Space held) and from assistive
technology (a click with no press before it runs the hold itself for the same time), where Kotlin's is pointer-only;
shapes follow `<convey-system>`'s corner family (`surface` for the read surfaces, `control` for the seal) with convey's
12dp/14dp as the fallback, where Kotlin hard-codes them; `<convey-receipt>` takes `label` for Kotlin's `title`; the
sweep is hosted on the real `<convey-nucleation>` (its shadow root wraps the slot in one, driven by
`ConveySweepState.nucleation`, as Kotlin's `ConveySweep` hosts on `ConveyNucleationHost`), and announces "Entered
Triage mode" only, as Kotlin's host does. A web addition that follows from the host: Escape (or a melt past the
threshold) melts the front and also leaves triage.
<!-- tranche C1: commitment elements (end) -->
<!-- parity-c3:begin -->
## Parity tranche C, group C3 (lens, shortlist, tradeoff, delta, horizon line, strata)

Six of convey's invention elements: `<convey-lens>` (`src/lens.ts`), `<convey-shortlist>` (`shortlist.ts`),
`<convey-tradeoff>` (`tradeoff.ts`), `<convey-delta>` (`delta.ts`), `<convey-horizon-line>` (`horizon-line.ts`)
and `<convey-strata>` (`strata.ts`), each with its pure functions (convey's numbers, in 32-bit float where
convey's are `Float`), a state class with `onChange`, and the element. The helpers they share
(`f32`, `alpha`, `employ`, `Emitter`) are in `src/invention-support.ts`; it is not exported.
Every element paints with `ConveyColorVar`, follows `followShape('control' | 'surface')`, animates through
the system grammar (`reveal`/`dismiss`/`morph`) with `safeAnimate`/`animateChange`, and registers its
`employment.jobs`. Tests: `test/{lens,shortlist,tradeoff,delta,horizon-line,strata}.test.ts` (jsdom, includes
convey's `ConveyExplorationTest`/`ConveyAuthoringTest` cases) and `test-browser/c3.test.ts` /
`c3.reduced.test.ts` (Chromium, full and reduced motion). Detail, the table and every parity difference:
[`docs/INVENTIONS-C3.md`](docs/INVENTIONS-C3.md). Demo: `demo/inventions-c3.html`, copied beside the others by
`pages.yml`; not checked by hand on a real display or at 390px by eye.
<!-- parity-c3:end -->

## License

[Apache License 2.0](LICENSE).

<!-- entire-agent:begin -->
Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->

<!-- slider:begin -->
## Slider parity notes (`<convey-slider>`, `docs/SLIDER.md`)

`src/components/slider.ts` ports `ConveySlider.kt`'s pure functions 1:1 (`conveySlider*`, same numbers, tested with convey's own cases in
`test/slider.test.ts`), `src/wiggle.ts` ports `ConveyWiggleRegistry` (ms and a clock function instead of `Duration`/`TimeSource`;
`<convey-system>` provides one, else one per page). Web differences: pointer events with `touch-action` (`pan-y`/`pan-x` on the area,
`none` on the handle) and no `preventDefault` for cross-axis drags, so scrolling parents scroll (a `pointercancel` ends the gesture);
no `setProgress`; vertical length defaults to 240px; a locked attempt while `blocked` refuses by itself. The base gained three hooks for it
(`defaultLean`, `motionStateFor`, `refreshMotion`) so a slider's own parts move instead of the whole host. Browser tests drive real touch
through CDP (`test-browser/slider.scroll.test.ts`).
<!-- slider:end -->
## Master-detail inventions (tranche C2)

<!-- c2:begin -->
`<convey-pleat>`, `<convey-bench>`, `<convey-return-pin>`, `<convey-baton>` and `<convey-thread>` are the
web ports of convey's `ConveyPleat`, `ConveyBench`, `ConveyReturnPinRail`, `ConveyBatonHost`/`Dock`/`State`
and `Modifier.conveyThreadItem`; one module each (`src/pleat.ts`, `bench.ts`, `return-pin.ts`, `baton.ts`,
`thread.ts`), all re-exported from `src/index.ts` under a `Tranche C2` comment. Kotlin's state holders are
plain classes with a `subscribe`; the pure rules (`conveyPleatNextDepth`, `ConveyBenchState` capacity and
eviction, return-pin ordering and clamping, `conveyBatonInterpolatedRect`, `conveyBatonAnnouncement`,
`conveyThreadScale` and the thread postures) are 1:1 with the Kotlin tests, repeated in `test/*.test.ts`.
Browser behaviour (flight geometry, region growth, tab layout, thread scale) is in
`test-browser/baton*.test.ts` and `test-browser/master-detail*.test.ts`, each with a reduced-motion twin.
Everything paints with `ConveyColorVar` and the corner families (Kotlin's radii are the fallbacks). Detail,
and every parity difference (the pleat's header is the button; the baton's percent is truncated from a
32-bit float; `Infinity` for `Long.MAX_VALUE`; NaN refused in return-pin fractions; one dock part in the
baton host), is in [`docs/INVENTIONS-C2.md`](docs/INVENTIONS-C2.md); the live page is
[`demo/inventions-c2.html`](demo/inventions-c2.html), which `pages.yml` copies beside the others.
<!-- c2:end -->

<!-- B4 navigation: begin -->
The navigation elements, the second group built on `ConveyStatefulElement` (tranche B of the parity plan), detailed in
[`docs/NAVIGATION.md`](docs/NAVIGATION.md); they port convey's `ConveyTabs.kt`, `ConveyRail.kt`, `ConveyFab.kt` and
`ConveyMorphControl.kt`, and reuse `src/morph.ts` (`ConveyMorphController`) and `<convey-input-message>` instead of
duplicating them:

- `tabs.ts` - `<convey-tabs>` with `<convey-tab>` children: `tabPress`, `tabsClampSelected`, `tabsBlockedTarget`,
  `tabsLeanDirection`, `tabsIndicatorLeanDp`, `tabsPanelLeanDp`, `tabsWhy` and `tabsVisiblePanels` are convey's logic 1:1
  (convey's `ConveyTabsTest` is ported case for case in `test/tabs.test.ts`); one indicator that morphs, a view that slides,
  a blocked tab that leans and refuses in place; a `tablist` of roving `tab` buttons.
- `rail.ts` - `<convey-rail>` with `<convey-rail-step>` children: `railNodeRole`, `railClampCurrent`, `railSegmentFilled`,
  `railNodeState`, `railFirstBlocker`, `railPressDecision`, `railBlockedReason`, `railSummary` and `railNodeDescription` are
  convey's logic 1:1 (`ConveyRailLogicTest` ported); an ordered list of nodes and lines, a blocked step escorts to its gate.
- `fab.ts` - `<convey-fab>` with `<convey-fab-action>` children: collapsed circle, expanded card, one element, a menu of
  actions. Stateless, like convey's.
- `morph-control.ts` - `<convey-morph-control>`: a button that becomes a native range slider with a value badge.
  Stateless, like convey's.
- `nav-support.ts` - internal: `conveyLength` and `conveyShortSideShape`. Not exported from the package entry point.

**Parity notes (navigation).** Where this port differs from convey on purpose: callbacks are events and the elements are
controlled with an `auto` opt-out (as the inputs); panels and steps are children in markup; changing tab by more than one
slides only the panel left and the panel reached (convey composes the ones passed); the base's host motion is switched
off on the tabs and the rail with `:host { translate: none !important; scale: none !important }` because convey moves
only the view and each node, so a refused tab list shakes its view and a refused step shakes its node and nothing else;
the rail's yield bar is the engine's looping fill confined to the bottom 4px; the tabs gain ARIA roving (arrows, Home,
End, wrapping, manual activation); the FAB's icon rotation is visible (convey removes the icon in the same frame), and
the FAB has a focus ring, menu semantics and Escape; the FAB and the morph control follow no corner family because convey's
do not (the tabs' badge and view and the rail's nodes and lines do, `control` and `surface`), and a percentage radius is a
share of the short side (Compose's rounded shape) written as `calc(height * p)`; convey documents `onCollapse` on the morph
control but never calls it, so the value badge (a button) and Escape are the collapse affordance here; the slider is a
native `<input type="range">`. Checked in headless Chromium: `test-browser/navigation.test.ts` and its reduced-motion twin
(sizes and positions read once animations settled or polled, never after a fixed sleep); not checked with a screen reader
or on a real display.
<!-- B4 navigation: end -->

<!-- B4 navigation demo: begin -->
[`demo/navigation.html`](demo/navigation.html) is the sixth page: the tabs (Archive is blocked: press it), the rail (Send is
gated on a recipient field; sending is a write that yields, then lands on Done), the FAB and the morph control, in the same
black-on-black language. `pages.yml` copies it beside the others. Checked in headless Chromium against a build (no console
or page errors, no horizontal overflow at 390px and 1100px, full-page screenshots looked at); not checked on a real display
or with a real touch.
<!-- B4 navigation demo: end -->
<!-- B3 overlays: begin -->
## Overlays (parity tranche B3)

`<convey-notice>`, `<convey-sheet>`, `<convey-menu>` (with `<convey-menu-item>`) and `<convey-disclosure>`
(`notice.ts`, `sheet.ts`, `menu.ts`, `disclosure.ts`, shared `overlay-support.ts`) extend `ConveyStatefulElement`;
everything is in [`docs/OVERLAYS.md`](docs/OVERLAYS.md), live in [`demo/overlays.html`](demo/overlays.html) (copied by
`pages.yml`). Pure rules are convey's, ported 1:1 and tested with convey's own cases (`test/overlays.test.ts`);
browser tests with a reduced-motion twin are `test-browser/overlays*.test.ts`.

Parity notes: `title` is `heading` (the web's `title` is a tooltip); the base's `label` is the words for the
state, so a trigger's or item's text is `label` the attribute and `labelText` the property. Heights take px
(`conveyMenuControlHeight(52)`), since the web's density is `--convey-control-height`, not an enum. Callbacks are
events and the page owns `open`/`expanded` (`convey-dismiss`, `convey-expanded-change`, `convey-toggle`), with `auto` to
apply them; `onBlockedPress` is the base's `convey-refuse`, `onBlockedDismiss` is `convey-blocked-dismiss` (cancelable;
by default the sheet refuses, shaking without leaving `yielding`). Items are `<convey-menu-item>` elements, not a
list. The menu popup is a popover (top layer) placed with `conveyMenuPopupOffset`; arrow keys, Home/End and Escape are
custom here (Kotlin leaves traversal to the platform). Springs drive one registered number property per element
(`--cv-sheet-p`, `--cv-menu-open`, ...) and CSS derives the stagger from it (`staggerCss` is `conveyStaggerProgress`);
the notice's, disclosure's and caption's height is `--cv-natural` (a `ResizeObserver`) times the fraction. The sheet
focuses itself on open, returns focus on close and does not trap Tab or set `aria-modal` (as convey). The notice turns
the base's reason announcement off because its message is the live region. Not checked: a real screen reader, touch,
a display beyond screenshots.
<!-- B3 overlays: end -->
