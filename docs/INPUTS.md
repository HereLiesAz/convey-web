# Inputs: the field, the stepper, the choice and the hold

The web port of convey's `ConveyField`, `ConveyStepper`, `ConveyChoice` and `ConveyHold`
(`foundation/ConveyField.kt`, `ConveyStepper.kt`, `ConveyChoice.kt`, `ConveyHold.kt`), the first
elements built on [`ConveyStatefulElement`](STATES.md). Shown live in [`demo/inputs.html`](../demo/inputs.html).

All four take the nine states in place and none of them is ever `disabled` or `aria-disabled`: a control that
cannot act is `blocked`, stays focusable and operable, leans toward its gate and refuses when pressed, saying
why in place. Each one renders the state it is handed and does not own it: drive the transient states with
`refuse()` and `yieldWhile()` (the base's controller, convey's `ConveyStateController`) or set `state`.

| Element | Replaces | Key behaviour |
|---|---|---|
| `<convey-field>` | the disabled input, the red helper text, the validation spinner | the label travels up; blocked, yielding, settled and refused live in the field |
| `<convey-stepper>` | the disabled "−" at zero and the greyed "+" at the cap | refused at a limit, with the limit in words; the number rolls the way it was pushed |
| `<convey-choice>` | the greyed-out radio and the checkbox with an "upgrade" tooltip | one-of (round) or many-of (square); a blocked option carries its reason on the row |
| `<convey-hold>` | the "Are you sure?" dialog | confirm by holding; release early springs back; shrinks to a check; leaves an Undo |

Common to all four: `state` and `labels` (a JSON attribute, or an object property) and `lean` from the base; the
palette comes from `ConveyColorVar`; the corner family from `followShape` (the field's surface follows `surface`;
the stepper, the choice's rows and the hold follow `control`, exactly as the Kotlin uses `style.shape.control` and
`style.shape.surface`); the font is inherited (`<convey-system font-family>`); reduced motion is honoured
(see the end). Each registers at least four jobs with the nearest `<convey-system>` (`employment.four-jobs`):

| Element | Jobs (convey's declared set, plus `invite`, which convey derives and this port declares) |
|---|---|
| field | report, progress, confirm, warn, invite |
| stepper | report, progress, confirm, invite |
| choice | group, report, warn, invite |
| hold | warn, progress, confirm, interrupt, invite |

## `<convey-field>`

~~~html
<convey-field label="Email" name="email" type="email" autocomplete="email"
  labels='{"refused":"That is not an address. It needs an @ and a domain."}'></convey-field>
~~~

~~~ts
field.addEventListener('convey-submit', (e) => {
  e.preventDefault()                       // or the form's requestSubmit() runs after this
  field.yieldWhile(() => api.isAddress(field.value), 'rest')   // yielding, then settled or refused
})
field.addEventListener('input', () => { if (field.state === 'refused') field.state = 'rest' })
~~~

- The label is one element that travels: it sits where the value will go and moves up and shrinks to 70 %
  (`morph`) with focus or a value.
- `blocked`: leans 8px toward its gate, says `labels.blocked` in place, the real `<input>` is `readonly` (it
  takes no edits, stays in the tab order, can be read). A press, or Enter in it, refuses: one shake, `convey-refuse`
  (`detail: { reason }`) and, if the `gate` property (a `ConveyGate`) is set, an escort to where it lives
  (`nearestEscortRegistry`).
- `yielding`: async validation. The bar under the field fills and breathes (`applyInputYieldPulse`, 1 to 0.45
  opacity on the `yield` period) and the field is tinted in place (the engine's fill, accent at 18 %). It takes no
  edits while it works. No spinner.
- `settled`: a check mark in place.
- `refused`: shakes once, the bar turns to the error colour, says `labels.refused` (falling back to
  `labels.blocked`) in place. It still takes edits; the page moves it back to `rest` when the value changes.
- The look is a pure function, `conveyFieldLook(state, focused, hasValue)`: the label floats with focus, a value,
  or any of yielding, settled, refused; the bar fills with focus or any of those; danger is refused; the mark is
  settled; the pulse is yielding. `conveyFieldAcceptsInput(state)` is false for `blocked` and `yielding`.

Attributes: `label` (required; falls back to `labels.rest`), `value` (its text; setting it later sets the text),
`name`, `type`, `autocomplete`, `inputmode`, `maxlength`, `enterkeyhint` (passed to the real input), plus `state`,
`labels`, `lean`. Properties: `value` (reads and writes the real input), `labelText`, `gate`, `acceptsInput`.
Events: native `input` and `change`, `convey-submit` (`detail: { value }`, cancelable), `convey-refuse`,
`convey-state-change`.

Masked entry (`masked`, `mask-character`, `revealable`, `reveal-labels`, `last-character-millis`; properties `masked`,
`maskCharacter`, `revealable`, `revealLabels`, `lastCharacterMillis`, `shown`) for a passphrase, a PIN or a token: a
native password input drawn as mask glyphs, a last-character reveal, an eye control inside the field and the
keyboard and clipboard hygiene. All optional; a field without `masked` is unchanged. See
[MASKED-FIELD.md](MASKED-FIELD.md).

Accessibility: the real `<input>` is the control, named by its `<label>`. `aria-description` carries the reason while
blocked or refused ("locked", "refused" if no words were given) and "checking" or "accepted" (or the matching label)
while yielding or settled; `aria-invalid` while refused; `aria-busy` while yielding. The reason in place is spoken
once, by the base's polite live region (the visible `<convey-input-message>` is `aria-hidden` so it is not
read twice). The field is at least 56px tall (the control height, 52px, plus 12px; `--convey-control-height`
changes it). Form-associated: with a `name` its value is submitted; a form reset restores the `value` attribute.

## `<convey-stepper>`

~~~html
<convey-stepper label="Quantity" value="2" min="0" max="5"
  labels='{"refused":"Five is the most per order.","yielding":"Saving","settled":"Saved"}'></convey-stepper>
~~~

~~~ts
stepper.addEventListener('convey-change', (e) => {
  stepper.yieldWhile(async () => { await api.setQuantity(e.detail.value); stepper.value = e.detail.value; return true })
})
stepper.addEventListener('convey-refuse', (e) => {
  stepper.labels = { refused: e.detail.limit === 'at-maximum' ? 'Five is the most per order.' : 'Zero is the least.' }
})
~~~

- Step arithmetic is pure (`stepperResolve(state, value, direction, step, { min, max })`): a step that would pass a
  limit lands on the limit; a press while already at the limit in that direction is refused (`at-minimum` or
  `at-maximum`); a value outside the range is pulled back; a singleton range refuses both ways; `blocked` refuses
  every press; `yielding` and `residue` ignore them; `settled` and `refused` accept the next one. Plain numbers are
  exact far beyond the 32-bit range convey guards with `Long`.
- The number rolls the way it was pushed (`navigate`): the old value leaves up or down and the new one arrives from
  the other side (`stepperRollDirection`).
- A change is a write: the page answers with `yielding` (the control compresses and a 4px bar fills along its
  bottom edge, `yield`), then `settled` (one overshoot, `confirm`).
- The message under the control is `stepperMessage` (only `blocked` and `refused` say anything); `stepperDescription`
  is what assistive technology hears (the value, then the reason or what is happening); `stepperRangeSteps` counts
  the positions between the ends.

The stepper does not change its own `value` unless it has `auto` (the `<convey-switch>` contract): listen for
`convey-change` (`detail: { value, previous }`) and set `value`. A press that cannot land fires `convey-refuse`
(`detail: { reason, limit }`: `limit` is `at-minimum`, `at-maximum` or `blocked`, `reason` the in-place words or
null) and the stepper shows `refused` itself for the grammar's `refuse` duration, so `labels.refused` is said in
place and to a screen reader; convey leaves that to the caller's `onRefused`, the web does it because plain markup
has no caller.

Attributes: `value` (default `min`), `min` (0), `max` (10), `step` (1; a non-positive step reads as 1), `label`
(the accessible name; default `labels.rest`, else "Value"), `decrease-label` ("Fewer"), `increase-label` ("More"),
`auto`. Properties: `value`, `min`, `max`, `step`, `format` (`(n) => string`, how a value is written).

Accessibility: the number is an ARIA `spinbutton` (`aria-valuenow`, `aria-valuemin`, `aria-valuemax`,
`aria-valuetext` = `stepperDescription`), focusable, answering ArrowUp and ArrowDown, PageUp and PageDown (ten
steps) and Home and End (the limits); each goes through the same rule, so a limit key press is refused too. The minus
and plus are real `<button>`s, 48px targets, out of the tab order (the spin button does the keyboard's job, as in
the ARIA spin button pattern) and reachable by touch, pointer and a screen reader's activate. A polite live region
says each new value. Never disabled.

## `<convey-choice>`

~~~html
<convey-choice label="Formats" mode="many" value="print" auto>
  <convey-option key="print">Print</convey-option>
  <convey-option key="poster">Poster</convey-option>
  <convey-option key="sticker" blocked-reason="Needs Pro">Sticker</convey-option>
</convey-choice>
~~~

~~~ts
choice.options = [{ key: 'print', label: 'Print' }, { key: 'sticker', label: 'Sticker', gate: new ConveyGate('pro', () => isPro) }]
choice.addEventListener('convey-change', (e) => { choice.selection = e.detail.selection })
choice.addEventListener('convey-refuse', (e) => upsell(e.detail.key))   // detail: { reason, key }
~~~

- The mark changes shape: round for `one`, square for `many`, and morphs between them when `mode` changes
  (`morph`). Selected is a morph, not a second highlight: the row's fill (the surface container toward the accent,
  30 %) and the mark's fill move to the tone and a check (many) or a dot (one) appears.
- A blocked option is never greyed: it leans 8px toward its gate, shows a lock in its mark, and carries its reason
  on the row (`blocked-reason`, else `labels.blocked`, in capitals). Pressing it shakes that row once, fires
  `convey-refuse`, speaks the reason and escorts to the option's `gate`. The row's own shake is the one transient
  this element plays itself.
- The group's `state` works on the whole group: `blocked` blocks every option, `yielding` takes no choices while the
  group fills in place, `settled` plays the overshoot, `refused` shakes the group and says `labels.refused` under
  it ("Pick at least one"). The others draw as rest.
- Pure: `conveyChoiceOptionBlocked`, `conveyChoiceOptionReason` (the option's own words, else the group's blocked
  label; a blank reason is no words), `conveyChoiceTap` (`yielding` ignores; blocked refuses; `one` selects, and
  pressing the only selected option again is nothing; `many` toggles), `conveyChoiceCoerceSelection` (in `one`, the
  first selected option in option order), `conveyChoiceRowMotion` (refused, then blocked, then pressed).

The group does not own the selection: `convey-change` carries `{ selection, previous }` (arrays of keys), and the
page sets `selection` (the property, any keys) or `value` (the attribute, whitespace-separated keys); `auto` applies
the change itself. Options come from `<convey-option>` children (`key`, default its text; `blocked-reason`; a `gate`
property) or from the `options` property, which wins. A gate's fact is read when the options are drawn and when a
row is pressed; call `refresh()` after it changes by itself. Attributes: `label` (the accessible name, required),
`mode` (`one` or `many`, the default), `value`, `auto`.

Accessibility: the host is a `radiogroup` (`one`) or `group` (`many`) named by `label`; each row is a `radio` or
`checkbox` with `aria-checked`, focusable, answering Space and Enter. Radios have one tab stop (the chosen row,
else the first), and the arrow keys, Home and End move focus without choosing (so a blocked option can be reached,
and its reason heard, without being refused); checkboxes are each a tab stop. A blocked row's `aria-description` is
its reason (or "locked") and it is never `disabled`. Rows are at least 52px tall (never under 48px).

## `<convey-hold>`

~~~html
<convey-hold undo labels='{"rest":"Hold to delete","settled":"Deleted","residue":"Deleted. Undo"}'></convey-hold>
~~~

~~~ts
hold.addEventListener('convey-confirm', async () => {
  hold.state = 'settled'                       // shrinks to a check
  await remove()
  setTimeout(() => { hold.state = 'residue' }, 900)   // collapses, leaves "Deleted. Undo"
})
hold.addEventListener('convey-undo', () => { restore(); hold.state = 'rest' })
~~~

- Holding fills the button start to end over `hold-millis` (default 1200) while it squeezes under the finger. The fill
  is driven by the real elapsed time (`performance.now()` on animation frames, through `ConveyHoldTimer`), so it is
  determinate. Releasing early springs the fill back (`confirm`) and fires `convey-cancel`; completing fires
  `convey-confirm` exactly once.
- `settled`: the button shrinks to a check (`morph`, the check drawn on by `confirm`) and the words fade (`dismiss`).
  `residue`: it collapses away (`dismiss`) and, with `undo`, an Undo is revealed in its place (`reveal`);
  pressing it fires `convey-undo`. Undoing is the page's job, typically by returning to `rest`.
- A press while `blocked` does not start a hold: it fires `convey-refuse` (`detail: { reason }`) and shows `refused`.
  Presses in `yielding`, `refused`, `settled` and `residue` are ignored. A hold in progress stops at once when the state
  stops taking the act (convey: `acceptsAct`).
- Pure: `holdPressDecision` (`begin`, `refuse`, `ignore`), `holdProgress` (linear, clamped), `ConveyHoldTimer`
  (told the time; each hold ends exactly once, `completed` or `cancelled`), and the words: `holdActionName`,
  `holdFaceLabel`, `holdUndoLabel`, `holdStatus`.

Attributes: `hold-millis` (a value that is not positive reads as 1200; the property throws), `width` (a CSS length,
default 220px), `destructive` (`false` for the page's accent instead of the error container), `undo`. Labels: `rest` is
the act ("Hold to confirm"), `blocked` and `refused` say why, `yielding` is the status while the page works,
`settled` the check's spoken name ("Done"), `residue` the Undo text ("Done. Undo"). Methods: `confirm()` (confirm
without holding, if the state takes the act).

`hold-millis` is a safety duration, not an animation: it is not scaled by the motion speed or by reduced motion.

Input and accessibility: a real `<button>` named by the act. Pointer: press and hold; moving off the button, a
cancelled gesture or losing focus counts as a release (the long-press context menu is suppressed so it cannot cancel a hold). Keyboard: hold Enter or Space (key repeat is
ignored). A screen reader or a switch cannot "hold": a click that did not come from a pointer or key press
(assistive activation) confirms directly, the one place the hold time is skipped; it is deliberate and announced
as the act, as convey's long-click action is. `aria-description` is the reason, "Done" once settled, or the Undo
text; a polite live region says yielding, settled and residue. The Undo is its own button, at least 48px tall.

## Differences from convey

Deliberate, and listed as parity notes in [AGENTS.md](../AGENTS.md):

- Callbacks are events (`convey-change`, `convey-confirm`, `convey-cancel`, `convey-undo`, `convey-submit`,
  `convey-refuse`); the stepper and the choice follow `<convey-switch>`'s controlled contract with an `auto` opt-out.
- The stepper and the hold show `refused` themselves on a refused press (the controller), where convey's caller does
  it in `onRefused`.
- The stepper's yield bar is the engine's looping fill at the bottom edge (convey draws a bar that fills once and
  holds); under `economy` it plays once, under `rest` it rests full-width at half opacity.
- A field's settled state plays the engine's overshoot on the whole element and the field's host leans and shakes
  with its message (convey passes the field's own box a `Rest` motion state when settled and moves the box without the
  message). The pressed squeeze is off for the field, the stepper and the choice (convey squeezes the button or row
  under the finger; the stepper's buttons and the choice's rows do, the whole element does not).
- A field's `refused` accepts edits and the controller returns to the previous state after the `refuse` duration, so a
  blocked field flickers out of `readonly` for that moment.
- The web has no density lever: the control height is `--convey-control-height` (52px, convey's `Comfortable`;
  never under 48px).
- The choice's arrow keys move focus without choosing (the ARIA radio pattern chooses on arrow); the stepper's buttons
  are out of the tab order beside a spin button (convey's buttons are focusable and the value is a progress range).
- Each element draws its own focus ring inside the part that holds focus (`attachFocusRing` on the `<input>`, the
  `<button>`, the spin button or the row): the base's ring listens on the host, and a host whose only focus is inside
  its shadow root is `:focus` but not `:focus-visible`, so it would never show. The base's ring is hidden.
- The hold's "long-click" accessibility action has no web equivalent; an assistive click confirms directly, as above.
- A masked field's keyboard options are the native attributes (`type="password"`, `autocapitalize`, `autocorrect`,
  `spellcheck`, `autocomplete`), not a `KeyboardOptions`; the web draws the glyphs over the native bullets (one per code
  point, not per UTF-16 unit), keeps the keyboard's type from staying `Password` while shown, and needs the caret at the
  end for the last-character reveal. Full list: [MASKED-FIELD.md](MASKED-FIELD.md#differences-from-convey).
- The field passes the native input attributes it lists, not a `KeyboardOptions`; `placeholder` is not one, since the
  label is where the placeholder would be.

## Reduced motion

Everything goes through `safeAnimate` and `animateChange`, so under `prefers-reduced-motion: reduce` (the `rest` policy)
nothing plays and every change lands: the field's label and bar land up and full, a blocked element leans at once, a
refusal does not shake, the number lands on its value without rolling, a selection lands on the row, the check, the
collapse and the Undo land without playing, and the yield fill rests full-width at half opacity. The hold time is the
exception on purpose: it is a safety duration, so a hold still takes its time and the fill still advances (it is the
hold's progress, not decoration).
