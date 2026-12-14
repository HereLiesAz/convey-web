# States: the nine-state model, the state engine, the state host and the Tell

The web port of convey's state model: `ConveyState`, `ConveyLabels`, `ConveyStateController`,
`conveyStateMotion`, `ConveyStateHost`, `ConveyTell`, and the in-place message and reason helpers
the field, slider and choice share. Reference: convey's `foundation/ConveyState.kt`,
`ConveyStateMotion.kt`, `ConveyStateHost.kt`, `ConveyTell.kt` and `ConveyField.kt`
(`conveyInPlaceReason`, `conveyFieldStateDescription`, `ConveyInputMessage`,
`rememberInputYieldPulse`). Shown live in [`demo/states.html`](../demo/states.html).

This is the layer the stateful elements are built on. It ships no field, stepper, choice, hold,
notice, sheet, menu, disclosure, tabs, rail, fab, morph control, slider, chip, switch, card, badge or avatar: those
extend `ConveyStatefulElement` in later changes.

## The nine states

One vocabulary every stateful element speaks (`ConveyState`, a const object of words, in convey's
order): `rest`, `pressed`, `focused`, `selected`, `blocked`, `yielding`, `settled`, `refused`,
`residue`.

| State | What it is | Motion (engine) | Grammar meaning |
|---|---|---|---|
| `rest` | Waiting, and obviously so. | none | |
| `pressed` | Under the finger. | squeezes to 96%, springs back | `confirm` |
| `focused` | Keyboard or switch focus. | none of its own; a ring fades in (`attachFocusRing`) | `morph` |
| `selected` | Chosen. | none of its own: the element morphs its fill | |
| `blocked` | Cannot act yet. | leans 10px toward its gate | `morph` |
| `yielding` | Working. | compresses to 97% and fills in place, looping | `yield` |
| `settled` | Done. | one overshoot to 106%, then rest | `confirm` |
| `refused` | Pressed while blocked, or the work failed. | one shake (6px, 20/30/25/25 % of the duration) | `refuse` |
| `residue` | Removed; a recoverable trace with undo in it. | none of its own: the element collapses | |

Nothing is "disabled". A control that cannot act is `blocked`: it stays focusable and operable,
leans toward its gate and refuses when pressed, saying why in place. A control that is working is
`yielding`: it deforms where it is, with no spinner.

Two rules are functions of the state, with convey's exact membership:

- `isTransient(state)`: states an element passes through and does not stay in: `pressed`,
  `refused`, `settled`.
- `acceptsAct(state)`: whether a press does the act: `rest`, `focused`, `selected`, `pressed`. A
  `blocked`, `yielding`, `refused`, `settled` or `residue` element does not.

And `conveyFieldSubmit(state)`: what a submit does: `refuse` while `blocked`, `ignore` while
`yielding`, `submit` otherwise.

`parseConveyState(raw, fallback = 'rest')` reads a word (trimmed, case-insensitive); anything that
is not one of the nine is the fallback, so an element can never be put in a tenth state by markup.

## Labels and the reason said in place

`ConveyLabels` is the words per state (`rest`, `selected`, `blocked`, `yielding`, `settled`,
`refused`, `residue`); labels name the consequence ("Send", never "Continue"). `labelForState(labels,
state)` is convey's `forState`: `pressed` and `focused` read as `rest`, `refused` falls back to
`blocked` and then `rest`, everything else to `rest`. An absent label means "keep showing what the
element shows at rest". `parseConveyLabels(json | object)` reads the attribute form and drops
anything that is not a string label.

`conveyInPlaceReason(state, labels)` is what an element says in place: the `blocked` label while
`blocked`, the `refused` label (falling back to `blocked`) while `refused`, null otherwise or when
the words are missing or blank. `conveyStateDescription(state, labels)` is what a screen reader
gets (convey's `conveyFieldStateDescription`): a supplied label wins, and the fallbacks "locked",
"refused", "checking" and "accepted" keep an unlabelled element from being silent.

`<convey-input-message text="...">` is convey's `ConveyInputMessage`, the line of words that unfolds
under an input (the grammar's `reveal`) when `text` arrives and folds away when it goes. It is a
polite live region while shown, and its old words are `aria-hidden` while folding away. It is 14px/20px
bold with 4px start and 8px top padding, in `onSurfaceVariant` unless `color` says otherwise.

## The controller

`ConveyStateController(initial, refuseMs = 260, settleMs = 500)` drives the transient states so an app
does not hand-write timers. It owns one `state` and:

- `refuse(returnTo?)`: show `refused` for the `refuse` duration, then return to where it was (to
  `blocked` if it was already refused).
- `yieldWhile(work, failedTo = 'rest')`: show `yielding` while `work` runs, then `settled` for 500 ms
  and `rest` on a `true` result; on `false` (or a throw) refuse and end at `failedTo`.
- `set(state)` for the states the caller owns, `onChange(listener)`, and `cancel()`, which stops a
  pending move where it is (a coroutine's cancellation).
- `ConveyStateController.forGrammar(grammar)` takes the refuse duration from the grammar's `refuse`
  meaning (convey's `rememberConveyStateController`).

`refuseMillis(grammar)` is the `refuse` duration (a snap is 0, a spring 260), `yieldPeriodMillis(grammar)`
the `yield` period (a snap falls back to 1100) and `yieldMaxMotion(grammar)` is `rest` for a snap `yield`.
A grammar built before `refuse`/`yield`/`tell` existed reads the default grammar's for them (`librarySpec`).

## The state engine

`applyStateMotion(el, state, options)` returns `{ update(state), finished(), destroy() }` and moves
`el` as its state says, on the numbers in the table above (`BLOCKED_LEAN_PX`,
`REFUSE_SHAKE_AMPLITUDE_PX`, `PRESSED_SCALE`, `SETTLED_OVERSHOOT_SCALE`, `YIELDING_SCALE`). Options:
`lean` (px), `leanToward` (`end` by default, `start`), `fill` (the element that fills while yielding),
`fillColor`, `grammar` (or a function returning it, so a `<convey-system>` change is seen).

The shake is convey's: left, right, back past the centre, home, at 20/30/25/25 % of the `refuse`
duration (`refuseShakeSteps`), the parts adding up to exactly the duration (`refuseShakeDurations`, a
very short `refuse` having zero-length steps), each step on Compose's default tween easing. A snap `refuse`
plays nothing.

The lean and the squeeze are written to the individual `translate` and `scale` properties, not
`transform`, so they never fight an element's own `transform`, and the shake is additive
(`composite: 'add'`) over them. A `blocked` element leans toward the inline end, mirrored in a
right-to-left page.

`applyYieldFill(fill, active, grammar, color?)` is the in-place fill (the same loop and numbers as
`<convey-yield>`'s indeterminate state), `applyInputYieldPulse(el, active, grammar)` is the 1 to 0.45
opacity pulse for the part of an input that shows it is working (convey's `rememberInputYieldPulse`),
and `attachFocusRing(host, ring)` fades a ring in for keyboard focus on `host` or anything inside it.

The ring follows focus into the shadow root. It listens to `focusin`/`focusout` and shows when the host is
`:focus-visible` **or** the element that really took focus (`event.composedPath()[0]`, the inner `<input>`,
`<button>` or spinbutton) is: a host whose only focus is inside its shadow root is `:focus` but never
`:focus-visible` itself in Chromium, so testing the host alone hid the base ring for every element built that
way. `focusShowsRing(host, event)` is that decision. A host that is itself focusable behaves as before (a mouse
press shows nothing, a Tab does), a mouse press on an inner button shows nothing (buttons are not
`:focus-visible` for the mouse; text inputs always are, as the browser says), and focus moving between two
controls inside the host keeps the ring up. The input elements (field, stepper, choice, hold, slider) still draw
their own `.focusring` inside the part that has focus, since that ring is shaped to the part, not the host; the
overlays (notice, sheet, menu, disclosure) use the base ring where their focus is inside the shadow root.

### Reduced motion

Everything goes through `safeAnimate`/`animateChange`, so it honours `ConveyMotionPolicy` exactly as
`<convey-yield>` and the reversal code do. Under `rest` (which `prefers-reduced-motion: reduce` maps to)
nothing plays and every change still lands: a blocked element still leans, instantly; the shake and the
overshoot do not play at all (a settled element lands at scale 1); a yielding fill does not loop but rests
full-width at half opacity, a tint that claims no fraction done; the in-place pulse never pulses; the focus
ring still appears; the Tell never plays. Under `economy` durations halve and the loop plays once, then
rests as above.

## The state host

`<convey-state-host state="...">` is convey's `ConveyStateHost`: one persistent element that BECOMES
different things rather than swapping content (`AnimatedContent`). Children with `data-state="a b"` show
while `state` is one of those words and are `hidden` otherwise; children with no `data-state` always
show. `targets` (a property, or a JSON attribute) maps each state word to `{ shape, color,
contentColor, width, height }`, and a change morphs all of them together on `morph`, from where the
element is drawn now (an interrupted morph retargets). A missing `width` or `height` means wrap
content, and a move between wrap content and a fixed size starts from, or lands on, the size the content
really had. A missing `contentColor` keeps the colour the surroundings gave it. `shape` is a
`ConveyShapeToken`, text `parseShape` reads (`large`, `circle`, `cut-small`, `8px`) or any CSS
`border-radius`. It fires `convey-state-morph` (`detail: { state, previous }`).

`state` is any word the page declares, not only the nine: the host is generic, as convey's is over its own
enum.

## The Tell

`<convey-tell practice-key="..." gesture="swipe-end">` is convey's `ConveyTell`: a ghost finger drags
across its content in the gesture's direction while the content leans a little the same way, once, then once
more; each time the gesture is genuinely used it is shorter, and after `silence-after` uses it never plays
again. It replaces the coach mark and the "swipe to archive" hint that is there forever.

| Attribute | Default | |
|---|---|---|
| `practice-key` | this element | Two tells with the same key share one count. |
| `gesture` | `swipe-end` | `swipe-end`, `swipe-start` (these flip in a right-to-left page), `swipe-down`, `swipe-up`. |
| `repeat-count` | 2 | How many times the pulse plays each time it is due. |
| `decay-rate` | 0.75 | Each recorded use multiplies the pulse's duration by this: 1.0, 0.75, 0.56. In (0, 1], else it throws. |
| `silence-after` | 3 | The uses after which it never plays. 0 means never. |

The count lives in the existing practice registry (`src/practice.ts`): the nearest `<convey-system>`'s
(`providePracticeRegistry`/`nearestPracticeRegistry`, convey's `LocalConveyPracticeRegistry`), else the
`registry` property, else the element's own. The pulse is the grammar's `tell` spec (1400 ms) shortened by
`decayed`: 1400, 1050, 787 ms. After a real use it waits 900 ms before teaching again.

The wrapper does not detect the gesture, because its content owns it. Call `tell.used()` from the real
handler, or dispatch a bubbling `convey-tell-used` event from inside, and call `tell.refresh()` after
changing the registry's count yourself. The pulse is the finger (appears and grows over the first 15 %,
drags until 70 %, fades while drifting 10 % farther) and the lean (26px at the peak); `tellFrame(progress)`,
`tellDecay`, `tellShouldTeach`, `tellDirection`, `tellDotPosition` and `tellDescription` are the pure
functions, with convey's numbers.

It teaches only while `state` is `rest`, `focused` or `selected`, the count is below `silence-after`, and
motion is not at `rest`. A `blocked` gesture is not taught (it cannot be done yet): the wrapper leans, and
`refused` shakes. Its semantics are text only: while teaching, `aria-description` is `labels.rest`; while
`blocked` or `refused` it is the reason; a refusal is announced in the polite live region. Offer a
non-gesture route to the act inside it.

## The stateful base

`ConveyStatefulElement` is what the later elements extend. It has no tag of its own.

- `state` (attribute and property; an unknown word reads as `rest`), `labels` (a JSON attribute or an
  object property), `label`, `reason`, `acceptsAct`.
- `controller`, `refuse()`, `yieldWhile()`: the controller writes each state it passes through to `state`.
- `handlePress()`: what a press does now (`submit`, `ignore`, or `refuse`, which shows `refused`, speaks the
  reason and fires `convey-refuse` with `detail: { reason }`); `setPressing(on)` for the squeeze.
- Motion: `applyStateMotion` on the host, with the `fill` part clipped to the host's shape and a `ring` part
  inside its bounds for keyboard focus.
- Semantics: `aria-description` is the state's words (`describe()`), `aria-busy` while `yielding`, and a
  visually hidden polite live region speaks a reason when it appears and each refusal. It is **never**
  `disabled` and never `aria-disabled`.
- `jobs`: the jobs it does (`employment.jobs`), registered with the nearest `<convey-system>`.
- Hooks for a subclass: `static bodyTemplate`, `static stylesheet`, `semanticsTarget`, `jobs`,
  `describe()`, `stateChanged(state, previous)`, `labelsChanged()`, `publishSemantics()`.
- Event: `convey-state-change` (`detail: { state, previous }`).

~~~ts
import { ConveyStatefulElement } from '@hereliesaz/convey-web'

class MyControl extends ConveyStatefulElement {
  static get bodyTemplate() { return '<span class="word"></span>' }
  constructor() {
    super()
    this.addEventListener('click', () => { if (this.handlePress() === 'submit') this.act() })
  }
  protected stateChanged() { this.shadowRoot!.querySelector('.word')!.textContent = this.label ?? '' }
}
customElements.define('my-control', MyControl)
~~~

## The evolved elements: chip, switch, card, badge and avatar

`<convey-chip>`, `<convey-switch>`, `<convey-card>`, `<convey-badge>` and `<convey-avatar>` extend
`ConveyStatefulElement` and render the state they are handed (`state`, `labels`; convey's "evolved" elements). The
caller owns the state; none of them is ever `disabled` or `aria-disabled` for a state (the switch's own `disabled`
attribute still exists and still means "cannot be used at all"). Pressing a `blocked` one does not run its act: it
refuses (`convey-refuse` with `detail: { reason }`, one shake, `labels.blocked` said), exactly as the other
stateful elements do. A `yielding`, `refused`, `settled` or `residue` one ignores a press.

| | Where the motion is drawn | `blocked` | `yielding` | `selected` | `residue` |
|---|---|---|---|---|---|
| chip | the pill, not the touch target | leans 8px, lock grows in | compresses, fill washes the pill (18% of the content colour) | `OnSurface` fill, `Surface` content, tick grows in | pill collapses sideways, Undo (`labels.residue`, default `Undo`) fires `convey-undo` |
| switch | the whole switch (leans 8px) | leans; says `labels.blocked` beside it | thumb stretches by half its width toward where it is going | none (`checked` is the flag) | none |
| card | the card's own shape (leans 10px) | opens a `labels.blocked ›` line under the content (12px, 800); stays while `refused` | compresses, a wash (14%) clipped to the card | `OnSurface` fill, `Surface` content; an explicit `color` wins | flat, collapsed: `labels.residue` struck through and Undo (`undo-label`) fires `convey-undo` |
| badge | the badge, never its anchor | leans 10px | compresses | none | none |
| avatar | the whole avatar | leans 10px | compresses | `OnSurface` fill, `Surface` initials; explicit colours win | none |

The switch draws the word for the state beside the track (14px, 800): `yielding`/`blocked`/`refused`/`settled`'s
label, else `labels.selected` while on and `labels.rest` while off, nothing with no labels. The reason is
`aria-description` on the control (the chip's pill, the switch, the card's surface, the avatar, the badge's status
text); a badge's `labels.rest` is the noun it counts when it has no `label` attribute.

Choices where convey is silent or the web differs, so they are on record:

- **A badge and an avatar draw only the motion and the inversion.** They accept every state, but the only visible
  change is the table's: the lean (`blocked`, `refused`), the compression (`yielding`) and, for an avatar only, the
  `selected` inversion. There is no lock on a `blocked` one, no check on a `settled` one, no Undo on `residue`, and no
  words drawn; the state is spoken through `aria-description` alone. This is intentional: convey's own gallery draws
  no state on a badge or an avatar either, and the web does not invent one. Their rendering is not to change to add one.

- **The default tone is Mono.** The web has no `ConveyTone`, so a `selected` state wears convey's default (Mono) tone:
  `OnSurface` with `Surface` on it (see [STYLE.md](STYLE.md)). The chip's `selected` attribute is the older flag and
  keeps `SecondaryContainer`; only the `selected` state wears the tone, and a colour passed explicitly wins.
- **Reasons are never silent.** convey publishes only the words it was given. The base's `describe()` is kept, so a
  `blocked` element with no `labels.blocked` still says "locked", a `yielding` one "checking" and a `settled` one
  "accepted".
- **`state` and the `selected`/`checked` flags are separate.** A chip's `aria-pressed` follows either; a switch's
  `aria-checked` follows `checked` only.
- **Residue's Undo is always drawn.** convey draws it only when it was given `onUndo`; markup cannot know whether anyone
  listens for `convey-undo`, so it is there, and a page that does not want it does not use `residue`.
- **A switch's `blocked` also escorts.** With a `gate` that is unmet it escorts to the gate after refusing, as a gate
  does without a state.
- **No yield fill on the switch, badge or avatar** (convey's is transparent there); the chip and card have one.
- The host of a chip and a badge does not move (the hit area and the anchor stay put); a card or avatar is the thing,
  so the host does.

## Differences from convey

Deliberate, and listed as parity notes in [AGENTS.md](../AGENTS.md): states are lowercase words, not an
enum; the state's words are `aria-description` (there is no `stateDescription` on the web) and the focus ring is
for `:focus-visible`; the lean's direction is resolved from the writing direction; reduced motion is the
motion policy as well as a snap grammar; the Tell's gesture callback is a method and an event; the host's
states are the page's own words with a `targets` map; `ConveySubmitButton` is not ported (the demo builds it from
the host).
