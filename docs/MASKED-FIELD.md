# Masked entry in `<convey-field>`

`<convey-field masked>` is a field for text that should not be read over a shoulder or by a screen reader: a
passphrase, a PIN, a token. It is the web port of convey's masked `ConveyField`
([`docs/MASKED-FIELD.md`](https://github.com/HereLiesAz/convey/blob/main/docs/MASKED-FIELD.md), convey PR #85). Every
attribute below is new and optional, so an existing `<convey-field>` renders and behaves exactly as before. Live, in
every state and under every shape family: [demo/inputs.html](../demo/inputs.html) (the masked field section).

~~~html
<convey-field label="Passphrase" masked></convey-field>
~~~

~~~ts
field.addEventListener('convey-submit', (e) => {
  e.preventDefault()
  field.yieldWhile(() => api.check(field.value), 'rest')
})
~~~

## API

| Attribute | Property | Default | Meaning |
| --- | --- | --- | --- |
| `masked` | `masked: boolean` | absent (`false`) | Draw each character as the mask glyph and apply the hygiene below. |
| `mask-character` | `maskCharacter: string` | a bullet (`ConveyDefaultMaskCharacter`) | The glyph drawn per character (its first character). |
| `revealable` | `revealable: boolean` | `true` (absent) | While masked, show the show/hide control. `revealable="false"` turns it off. |
| `reveal-labels` | `revealLabels: Partial<ConveyRevealLabels>` | `Show text` / `Hide text` / `shown` / `hidden` | The control's spoken words, a JSON object `{"show","hide","shown","hidden"}`. A missing word keeps its default. |
| `last-character-millis` | `lastCharacterMillis: number \| null` | absent (`null`) | How long the just-typed character stays clear. `null`: the grammar's time. `0`: never. A positive number replaces the grammar's time. |
| | `shown: boolean` | `false` | Whether the text is in the clear now (the control's state). Only counts while `masked` and `revealable`. |

Exports: `ConveyDefaultMaskCharacter`, `ConveyDefaultRevealLabels`, `conveyRevealLabels`, `conveyRevealDescription`,
`conveyMaskText`, `conveyMaskAppendedOne`, `conveyMaskRevealStart`, `conveyMaskRevealMillis` (the pure decisions, as
convey keeps them in `ConveyFieldMask.kt`) and the type `ConveyRevealLabels`. Parts: `mask` (the glyphs) and `reveal`
(the control), beside the field's own.

## What it draws

The field stays a native `<input>`. While masked and hidden it is `type="password"`, so the value, the caret, the
selection, the IME, form submission and `:valid`/`maxlength` all work on the real text, and a browser, screen reader
or extension treats it as a secret. The browser's own bullets are made transparent and the field draws the glyphs
over them (the `mask` part): one cell per character, each cell exactly as wide as the native bullet, so the native
caret and selection land on the glyphs even for a custom `mask-character`. The field's height, shape, palette and
font are untouched. Under every state (blocked, yielding, settled, refused...) it behaves as the field always did;
the in-place reason lines are unchanged, and the check mark moves left to make room for the control.

## Last-character reveal

While masked and typing, the one character just appended to the end stays in the clear, then masks, as on a phone
keyboard. It happens only when exactly one character (one code point) was appended and the caret is at the end:
deleting, replacing, typing in the middle, or pasting several characters reveal nothing. Losing focus ends it at once,
and it never happens while the text is shown.

The time is not hardcoded. It is the period of the grammar's `yield` meaning (1100 ms by default), so a product tunes
it where it tunes every other duration; `last-character-millis` overrides it for one field. Under reduced motion
(`prefers-reduced-motion: reduce`, i.e. `ConveyMotionPolicy` at `rest`, or a snapped `yield`) the time is 0 and
nothing is revealed, whatever `last-character-millis` says.

## Show/hide control

With `revealable`, a trailing `<button>` sits inside the field: an eye, crossed out while the text is shown. It is a
48px target in `shape.control`, drawn in the palette's tokens (`OnSurfaceVariant` ink, the `Primary` focus ring), with
the library's press squeeze and focus-ring motion; the text area's end padding grows when it is present. Enter and
Space on it toggle the text between masked (`type="password"`) and clear (`type="text"`, or the `type` attribute if it
names another text-like type).

For assistive technology it is its own button, not part of the field:

- name (`aria-label`): the action it takes: `show` while hidden, `hide` while shown,
- `aria-description`: the state, `hidden` or `shown`.

It deliberately has no `aria-pressed`: its name already changes with its state, and a toggle that does both is read
twice. It never says the value. A press on it while the field is `blocked` refuses exactly as a press on the field
does (one shake, `convey-refuse`, an escort to the `gate`) and does not toggle.

## Secret-entry hygiene

- **Keyboard.** While masked the input is `type="password"` (also while shown it keeps `autocapitalize="off"`,
  `autocorrect="off"` and `spellcheck="false"`), so a keyboard neither capitalises, corrects nor learns from the
  text. `inputmode` still passes through (`inputmode="numeric"` on a masked field is a PIN pad). Showing the text
  swaps the input type, which a mobile keyboard may restart; convey keeps one keyboard type throughout, the web cannot
  show a native password input's text in the clear.
- **Autocomplete.** A masked field with no `autocomplete` attribute gets `autocomplete="off"`, so a browser does not
  offer the entry back or save it. A page that wants a password manager sets its own (`current-password`,
  `new-password`, `one-time-code`) and that wins. Unmasking restores the page's own `type` and `autocomplete`.
- **Copy and cut.** While `masked` (shown or not: a field that starts masked stays copy-free, as in convey) the input's
  `copy`, `cut` and `dragstart` are cancelled and nothing is written to the clipboard. Paste still works. The value is
  still `field.value` and is still submitted with a form: only the clipboard and drag are closed.
- **Accessibility.** The input is a password field, so assistive technology reads no characters. The value is never
  in an `aria-label`, `aria-description`, `title`, part text, the live region, the in-place reason or any state text,
  and the field writes nothing to the console. The glyph layer is `aria-hidden`. While a character is revealed it is
  briefly a text node in that `aria-hidden` layer in the shadow tree.
- **Screenshots.** Hiding the page from screenshots, screen recording and the app switcher thumbnail is the host
  app's decision (`FLAG_SECURE` on Android, the equivalent on any shell). `<convey-field>` does not touch it.
- **Not done here.** Password managers and autofill beyond the `autocomplete` attribute, and clearing the clipboard
  after a paste.

## Differences from convey

- convey draws one glyph per UTF-16 unit; a native password input draws one bullet per code point (an emoji is one
  bullet), so the glyph layer does too, to stay under the real caret. Everything else, offsets included, is in UTF-16
  units as the DOM has it.
- The reveal also requires the caret at the end of the text, so typing a character that happens to repeat the last one
  in the middle does not reveal it.
- convey's keyboard stays `Password` while shown; the web input becomes `type="text"` while shown (above).
- `revealable` is a string attribute (`revealable="false"` turns it off) because an HTML boolean attribute cannot
  default to true.
- The glyph layer is drawn over the native input rather than being its text, because a native input's own bullets
  cannot be a custom glyph or leave one character clear. Its widths are measured from the browser's own bullet; a
  browser whose password bullet is not drawn in the field's font would put the caret off by the difference.

## Verification

Unit tests (`test/field-mask.test.ts`): the mask text, the reveal rules, the reveal time under the default, a tuned,
a snapped and a reduced grammar, the reveal words, and the attributes, properties, hygiene and clipboard of the
element. Browser tests (`test-browser/field-mask.test.ts`, `field-mask.reduced.test.ts`): a native password input
under the glyphs, the glyph advance matching the native bullet (default and custom glyph), the reveal (after a key,
timed out, on blur, not on delete, paste or a mid-insert), the control's size, place, words, keyboard and focus ring,
a refused press while blocked, copy/cut/drag withheld and paste allowed, the value absent from every exposed text in
all nine states, and no reveal under reduced motion. Not checked: Firefox and Safari (their password bullets and
caret), and a mobile keyboard's behaviour with `type="password"` plus `autocorrect="off"`.
