# Slider: `<convey-slider>`

The web port of convey's `ConveySlider` (as of convey main: 0.8.9 plus the decimals label, the idle wiggle and the
no-jump-on-touch-down gesture). Live: [demo/slider.html](../demo/slider.html). It extends `ConveyStatefulElement`
([STATES.md](STATES.md)).

~~~html
<convey-slider label="Opacity" value="40" step="1" auto state="blocked" gate="plan"
  locked-ranges="[[80,100]]" labels='{"blocked":"Above 80 needs Pro"}'></convey-slider>
~~~

A value in a range with stretches that are locked. There is no track: the handle (a scrub field's circle, square or
rounded square, same metrics) carries the value, the `label` sits on the far side of the area from it and slides across
(on `navigate`) when the handle passes half-way, and only locked stretches are drawn, as hatched bands. The label never
sits on a band: when the end it would take lies on one it takes the other end, if that is clear of the bands and the
handle (`conveySliderTitleEnd`). With bands under both ends it goes in the widest free gap between the bands, clear of
every band and the handle and centred in it (`conveySliderTitleStart`, which returns where it starts along the slider).
Only when no gap is wide enough does it stay at the end the handle is not on, over the band; that is the one residual
overlap. A web-only refinement: convey draws it over the band.

## Attributes and properties

`state`, `labels`, `lean` come from the base. Plus:

| | Default | |
|---|---|---|
| `value`, `min`, `max` | 0, 0, 100 | `value` is clamped. |
| `step` | 0 | Snap from `min`; 0 is continuous. |
| `auto` | off | The slider writes its own `value`. Without it, it only reports (`convey-change`) and the page sets `value`. |
| `locked-ranges` / `lockedRanges` | none | JSON `[[80,100]]` or an array of `[a, b]`. Normalised: clipped, sorted, merged. |
| `label` | | The name; also `aria-label`. |
| `orientation` | `horizontal` | `vertical` has its minimum at the bottom; horizontal mirrors in a right-to-left page. |
| `title-orientation` | `horizontal` | For a vertical slider: across (widens the area) or `vertical`, along, reading bottom to top. |
| `length` | fills the line (vertical: 240) | CSS px along the slider. |
| `diameter` or `font-size` + `padding`, `shape`, `text-color`, `fill-color`, `outline-color`, `no-fill`, `outline`, `title-color` | 56, `circle` | As `<convey-scrub-field>`. `circle` follows the control corner family; colours default to `Primary`/`OnPrimary` (`ConveyColorVar`). |
| `gate` / `gate` property, `escortRegistry` | | An identity (or `ConveyGate`) escorted to when a gesture that reached a lock ends, or at once for a key. |
| `tell`, `practice-key`, `practiceRegistry` | on, `ConveySlider` | First-use Tell; every slider shares one count by default. |
| `wiggle`, `wiggleRegistry` | on | Idle wiggle. |
| `jump-to-touch` | on | `false`: a tap off the handle does not move it. |
| `valueLabel` (property) | `conveySliderDefaultLabel` | `(value) => string`, wins over the default. |

Events (bubbling, composed): `convey-change` `{value}`, `convey-change-end` `{value}`, `convey-locked-attempt` `{range}`,
`convey-wiggle` `{phase: 'begin'|'end'}`, and from the base `convey-state-change` and `convey-refuse`. `refresh()` re-reads
the practice count after you `seed` it.

## Gestures

- Press the **handle**: nothing moves on touch-down; it follows the finger from where it was held. Its `touch-action` is `none`.
- Press **elsewhere**: nothing moves. Drag **along** the axis past the slop (8px) and the handle goes to the finger and follows.
  Drag **across**: left alone. The area's `touch-action` is `pan-y` (`pan-x` for vertical) and nothing is `preventDefault`ed,
  so a scrolling parent scrolls and the browser's `pointercancel` ends the gesture. A **tap** (released, within the slop in every
  direction, not cancelled) moves the handle to the touch, on release, unless `jump-to-touch="false"`.
- Keys: arrows one step (right and up count up; a hundredth of the range when continuous), Page Up/Down ten, Home/End.
- The handle grows to 1.25 while held (`confirm`).

## Locks, states and the reason

Locks are enforced in every state. A request that reaches into or jumps past a lock stops at the edge it came from; the edges are
open. The handle strains past the edge by a quarter of what was asked (at most 8px) and settles back on release. A reach is
reported once (`convey-locked-attempt`) until the request leaves the lock. While `blocked`, a locked attempt also refuses in
place (`convey-refuse`, the reason, the handle shakes and turns the error colour, `refused`, then back).

- `blocked`: bands in full and breathing (`yield` pulse); the caption and live region say `labels.blocked`. With **no** locks it is
  blocked as a whole: no movement, every press refused, the host leans 8px. (While `refused`, the 260 ms between, it is not, as in convey.)
- `refused`: `labels.refused`, falling back to `blocked`. `yielding`: takes no movement, the host compresses and fills.

## Semantics

Host `role="slider"`, `tabindex=0`, `aria-valuenow/min/max/orientation`, `aria-label`, `aria-valuetext` = the value's words, then
", reason" while blocked or refused (`conveySliderStateDescription`), `aria-busy` while yielding, a polite live region for the
reason. Never `disabled` or `aria-disabled`. Jobs: report, warn, invite, locate.

## Default value label

`conveySliderDecimals`: a `step` with decimals sets them (up to 3); continuous: span <= 2 gives 2, <= 10 gives 1, else 0. No locale,
sign kept unless all digits are zero (`-0.001` reads `0.00`). `0..1` at 0.4 reads `0.40`.

## First-use Tell and idle wiggle

The Tell (until three uses of the practice key, never after this slider was used or while blocked as a whole or yielding): after
500 ms the handle nudges 14px toward the open side twice, each leg the `tell` spec `decayed` by `practiceDecay * 0.5`.

The wiggle: each slider waits a random 7 to 15 s (`conveyWiggleWaitMillis`), asks its `ConveyWiggleRegistry` for the turn
(`tryBegin()`/`end()`; one at a time, a 2 s quiet gap after each), then plays four legs of the `tell` spring (`decayed` 0.5) of about
6px along the axis: 0, +6, -6, +3, 0. The default registry is the nearest `<convey-system>`'s (`system.wiggleRegistry`), else one
for the page. It does not play while held, focused, yielding, blocked, refused or blocked as a whole, while the Tell is due, or
under reduced motion (the Tell neither). Reduced motion also makes the title move and the strain instant.

## Differences from convey

Pointer events and `touch-action` replace Compose's `awaitHorizontalTouchSlopOrCancellation`: the browser cancels the pointer when it
scrolls. There is no `setProgress` action (assistive technology uses the keys). Elements are `display: block`; a vertical slider has
no "fill what the parent offers" length, so it is 240px unless `length` says. The yield fill colour is the base's, not an accent
alpha; the host lean is 8px as convey. A locked attempt in `blocked` refuses by itself (convey leaves that to `onLockedAttempt`).
A fully blocked press escorts on release only (not on cancel). The registries use ms numbers and a clock function, not `Duration`/`TimeSource`.
