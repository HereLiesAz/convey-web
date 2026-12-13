# Navigation: tabs, rail, fab and morph control

The web port of convey's `ConveyTabs`, `ConveyRail`, `ConveyFab` and `ConveyMorphControl`
(`foundation/ConveyTabs.kt`, `ConveyRail.kt`, `ConveyFab.kt`, `ConveyMorphControl.kt`; the morph machinery is
`ConveyMorph.kt`, which convey-web already ports as `src/morph.ts`). Shown live in
[`demo/navigation.html`](../demo/navigation.html). The tabs and the rail extend
[`ConveyStatefulElement`](STATES.md), like [the inputs](INPUTS.md); the fab and the morph control take no state in
convey and take none here.

| Element | Replaces | Key behaviour |
|---|---|---|
| `<convey-tabs>` with `<convey-tab>` | the tab strip whose unavailable tabs are greyed out and dead, and the panel swap that cuts | one indicator that morphs; the view slides with it; a blocked tab leans, refuses and says why |
| `<convey-rail>` with `<convey-rail-step>` | the stepper that only fills a bar, the wizard header that greys out steps | the current step unfolds its name; done steps tick; a blocked step leans, refuses and escorts to its gate |
| `<convey-fab>` with `<convey-fab-action>` | the FAB that spawns a bottom sheet | one element: its own bounds grow to hold the actions |
| `<convey-morph-control>` | the button that opens "a slider dialog" | the button becomes the slider that sets the value |

Common: the palette comes from `ConveyColorVar` (override `--convey-primary` and the rest on `<convey-system>`), the
font is inherited (`<convey-system font-family>`), reduced motion is honoured (see the end), the corner family is read
with `followShape` where convey reads `style.shape` (below). A blocked element is never `disabled` or `aria-disabled`.

## `<convey-tabs>`

~~~html
<convey-tabs label="Studio" selected="0" auto>
  <convey-tab label="Sketches">Eleven drafts, two in progress.</convey-tab>
  <convey-tab label="Walls" badge="4">Four permits pending, one approved.</convey-tab>
  <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open">Needs a Pro studio to open.</convey-tab>
</convey-tabs>
~~~

Without `auto` the element is controlled (the `<convey-stepper>` contract) and the page drives it, convey's example
sequence:

~~~ts
tabs.addEventListener('convey-select', (e) => { tabs.selectedIndex = e.detail.index })       // detail: { index, previous }
tabs.addEventListener('convey-blocked-press', async (e) => {                                   // detail: { index, reason }
  tabs.blockedIndex = e.detail.index
  tabs.state = 'blocked'              // the pull
  await new Promise((r) => setTimeout(r, 400))
  await tabs.refuse('rest')           // the shake, then back
})
~~~

With `auto` the element selects an available tab itself and runs that same sequence for a blocked press
(`TABS_PULL_MILLIS`, 400 ms: the delay in convey's example, not a number its code holds).

- **The indicator** is one persistent 4px bar under the bar, as wide as a tab, on the primary role over a
  `surfaceContainerHigh` track. It moves from tab to tab on `morph` (it does not appear on the new tab and vanish from
  the old one).
- **The view** is the `surface`-shaped box under the bar: `surfaceContainerHigh`, 24px of padding, at least 64px tall,
  as tall as the tallest panel that is laid out. The panels sit side by side and slide on `navigate`, so the direction
  is never in doubt. Only panels within one panel-width of the indicator are laid out (`tabsVisiblePanels`), plus the
  panel the view is travelling from while it travels and a blocked target while the view leans toward it; the rest are
  `display: none`.
- **Blocked.** A tab with `blocked-reason` is *Blocked*, not disabled. While `state="blocked"` the indicator leans 12px
  toward the target tab and the view is pulled 14px the other way (`TABS_INDICATOR_LEAN_DP`, `TABS_PANEL_LEAN_DP`; both
  are CSS px here, convey's dp), on `morph`. The target is `blocked-index` if it is in range, else the first blocked tab
  that is not the selected one (`tabsBlockedTarget`). The panel of a blocked tab is laid out during the lean and
  peeks 14px into view when it is the selected tab's neighbour: keep it a stub or an explanation, not the gated content.
- **Refused.** `state="refused"` shakes the view once (`refuse`; the bar stays put). Both states say why, in place,
  under the bar (the target tab's reason, else `labels.blocked`, and for `refused` `labels.refused` first:
  `tabsWhy`), in the error colour once refused, through `<convey-input-message>` (the `reveal` unfold); the words stay
  while they fold away.
- Press logic is pure (`tabPress`): an available unselected tab selects, a blocked tab refuses (even the selected one)
  and is never selected, the selected tab and out-of-range indexes do nothing.

Attributes: `selected` (default 0, clamped), `blocked-index`, `label` (the tab list's name), `auto`, plus the base's
`state`, `labels` and `lean` (unused). Properties: `selectedIndex`, `blockedIndex`, `blockedTarget`, `tabs` (read-only),
`reason`. Events: `convey-select`, `convey-blocked-press`, `convey-state-change`.

Accessibility: the bar is a `tablist`; each tab a `<button role="tab">` with `aria-selected`, roving `tabindex` (the
selected tab is the one tab stop) and its badge in its accessible name ("Walls 4"). Keyboard: ArrowRight and ArrowLeft
(swapped in right-to-left pages), Home and End move focus and wrap; Enter and Space press (a press selects or refuses).
A blocked tab is a live control: its reason is its `aria-description`. The panel is the `<convey-tab>` itself, given
`role="tabpanel"`, named after its tab and `inert` while it is not the selected one. While blocked or refused the
tab list's `aria-description` is the reason, and a polite live region speaks it without moving focus. Tabs are at least
48px tall (`--convey-control-height`, 52px).

Corners: the tab's focus ring and the badge pip follow `control`, the view follows `surface`, exactly as the Kotlin
uses `style.shape.control` and `style.shape.surface`.

## `<convey-rail>`

~~~html
<convey-rail label="Sending" current="1" interactive auto>
  <convey-rail-step>Draft</convey-rail-step>
  <convey-rail-step>Review</convey-rail-step>
  <convey-rail-step id="send" blocked-label="Needs a recipient">Send</convey-rail-step>
  <convey-rail-step>Done</convey-rail-step>
</convey-rail>
~~~

~~~ts
send.gate = new ConveyGate('recipient', () => to.value !== '')   // blocks the step while unmet
to.addEventListener('input', () => rail.refresh())               // a gate's fact changed
rail.addEventListener('convey-step-select', (e) => { rail.current = e.detail.index })   // { index, previous }
await rail.yieldWhile(() => api.send(), 'rest')                  // yielding at the current step, then rest or refused
~~~

- **Roles** (`railNodeRole`): done, current, upcoming. **Node states** (`railNodeState`): done nodes are `settled` (a
  tick, one `confirm` overshoot as each completes, and as the rail appears if it is first connected with steps
  already done); the current node is `selected`, or takes the rail's own `yielding`, `refused` or `blocked`; a later
  node whose gate is unmet is `blocked` and leans 6px toward its gate; a node that was pressed while blocked shakes.
- **The current step is the chosen one.** It takes the primary role and *unfolds its name* (`navigate`); the others show
  only their number. Done nodes invert (`onSurface` container, `surface` ink), upcoming ones are `surfaceContainerHigh`;
  colours move on `morph`.
- **The line** between two steps (4px, the control shape, a 6px margin each side, at least 8px) fills with the primary
  role as its earlier step is done (`morph`; `railSegmentFilled`). The lines share the width the nodes leave equally.
- **Yielding.** The current node compresses (0.97, as every state's `yielding`) and a 4px bar fills along its bottom
  edge in its ink colour (`yield`); no spinner. Under `labels.yielding` the node's description says what is happening.
- **Pressing** (`railPressDecision`): the current step does nothing; a step with a gate in the way, itself or earlier
  (`railFirstBlocker`), refuses: the node shakes (`refuse`), the reason is spoken, `convey-refuse`
  (`detail: { index, blocker, reason }`) fires and the first gate in the way is escorted to
  (`nearestEscortRegistry(this).escortTo`, a `<convey-gate-location>` with that identity); otherwise
  `convey-step-select` fires. The rail shows progress and the page owns it: `current` does not move without `auto`.
- The reason is the step's `blocked-label`, else `labels.blocked` (`railBlockedReason`); a step with neither says only
  "Blocked".

Attributes: `current` (default 0, clamped), `interactive`, `label` (default "Progress"), `auto`, plus the base's `state`
(`rest`, `yielding`, `refused`, `blocked`: the current step's), `labels`. Properties: `current`, `interactive`, `steps`
and `blocked` (read-only), `refresh()`. Step: `blocked-label`, `gate`.

Accessibility: an ordered list (`role="list"`) of list items; each node publishes "Step 3 of 4, Send, upcoming. Blocked:
Needs a recipient" (`railNodeDescription`); the current node has `aria-current="step"`; the list's `aria-description` is
"Step 2 of 4: Review" (`railSummary`) and a polite live region says it when the step changes (not when the rail first
appears). With `interactive` the nodes are `<button>`s (named by the step, described by the sentence above), at least
48px wide and tall, answering Enter and Space, with a focus ring; without it they are plain boxes with the sentence as
hidden text. The lines are `aria-hidden`. Corners: the nodes, the lines and the ring follow `control`. The rail does not
scroll: many steps with long names in a narrow width squeeze the lines.

## `<convey-fab>`

~~~html
<convey-fab label="Create" auto>
  <convey-fab-action label="New note" icon="✎"></convey-fab-action>
  <convey-fab-action label="New folder" icon="▤"></convey-fab-action>
</convey-fab>
~~~

~~~ts
fab.actions = [{ label: 'New note', icon: 'N', onClick: () => createNote() }]   // replaces the markup ones
fab.addEventListener('convey-toggle', (e) => { fab.expanded = e.detail.expanded })   // without auto
fab.addEventListener('convey-action', (e) => { /* detail: { index, label } */ })
~~~

- **Collapsed:** a circle of `collapsed-size` (56px, `ConveySize.Component.Fab`) in `color` (primary) with the
  `icon` slot (default a plus) in `content-color` (onPrimary). **Expanded:** `expanded-width` (240px = 15rem) wide, the
  `expanded-shape` (extra-large, 28px) and, by default, as tall as the actions need and never under the collapsed size
  (that height is not animated, as in convey); with `expanded-height` it morphs to that height.
- **Morph.** Width (and a given height) and shape move on `morph`; shapes go through `ConveyMorphController`
  (`src/morph.ts`, reused, not duplicated): radii interpolate; a radius against a clip-path cuts. The colour moves on its
  own spring (stiffness 380, damping 0.82, `FAB_COLOR_SPRING`) when `color` changes. The actions fade in 200 ms after 150
  ms (`FAB_ACTIONS_IN`), and are gone at once on collapse. The icon turns 45 degrees and fades as the surface grows, so a
  plus reads as a cross; convey rotates it too but removes it in the same frame, so there it is never seen.
- **Choosing an action** calls its `onClick` and fires `convey-action`, then asks to close (`convey-toggle`), as convey's
  FAB closes after every action. The actions cover the whole surface, as in convey, so by pointer an action is the only
  way to close it; Escape closes without choosing.
- The shapes are the ones you give (`collapsed-shape`, `expanded-shape`: a shape name or a radius), not the corner family,
  because convey's FAB takes `Shape` parameters (default `Circle`, `ExtraLarge`) and does not read `style.shape`.

Attributes: `expanded`, `label` (default "Actions"), `auto`, `color`, `content-color`, `collapsed-size`, `expanded-width`,
`expanded-height` (a number is px, or any CSS length), `collapsed-shape`, `expanded-shape`. Properties: `expanded`,
`actions`. Events: `convey-toggle` (`detail: { expanded }`, what it asks for), `convey-action`.

Accessibility: the surface is a `<button aria-haspopup="menu" aria-expanded>` named by `label`; expanded, the actions are
a `role="menu"` of `role="menuitem"` buttons named by their labels (convey: one `Role.Button` each, labelled).
ArrowDown and ArrowUp move between them and wrap, Home and End go to the ends, Enter and Space choose, Escape closes and
returns focus to the surface. Opening from the keyboard puts focus on the first action. A focus ring (the surface) and an
outline (each action) show for keyboard focus; convey's FAB has neither.

## `<convey-morph-control>`

~~~html
<convey-morph-control label="Volume" value="50" auto>Set volume</convey-morph-control>
~~~

~~~ts
control.format = (n) => `${Math.round(n)}%`
control.addEventListener('convey-toggle', () => { control.expanded = true })
control.addEventListener('convey-change', (e) => { control.value = e.detail.value })   // { value, previous }
control.addEventListener('convey-collapse', () => { control.value = snap(control.value); control.expanded = false })
~~~

Persistent identity across *different kinds* of control: the button is the slider's collapsed form. The element's content
is the collapsed label. Collapsed it is a button of `collapsed-width` (150px) and `height` (44px); expanded it is a slider
and a value badge in `expanded-width` (230px). The height is constant, so surrounding layout never reflows. Width and
shape move on `morph` (`ConveyMorphController`); the body swaps at once and the surface carries the change. The
collapsed shape is `collapsed-shape` (default squircle), the expanded one is always a squircle.

A press on the collapsed form fires `convey-toggle` (`detail: { expanded: true }`). Collapsing back is the page's decision
(a slider mid-drag is never one stray tap from disappearing): it is asked for by `convey-collapse`, from the value badge
(a button named "Done, 50%") or Escape in the slider. Moving the slider fires `convey-change` (`detail: { value, previous
}`) and the thumb returns to `value` unless the page took it; `auto` does all of this itself.

Attributes: `expanded`, `value` (default `min`, held to range), `min` (0), `max` (100), `step` (default `any`), `label`
(the slider's name, default "Value"), `collapse-label` ("Done"), `collapsed-width`, `expanded-width`, `height`,
`collapsed-shape`, `color`, `content-color`, `auto`. Properties: `expanded`, `value`, `min`, `max`, `format`
(`(n) => string`, default the rounded number, for the badge and `aria-valuetext`).

Accessibility: collapsed, a `<button aria-expanded="false">` named by its content; expanded, a native
`<input type="range">` with `aria-valuetext` the formatted value (arrow keys, Home, End, PageUp, PageDown as the platform
gives them) and the badge as a button. Focus follows a keyboard toggle (to the slider on opening, to the button on
closing).

## What the tests cover

`test/tabs.test.ts` and `test/rail.test.ts` port `ConveyTabsTest` and `ConveyRailLogicTest` case for case (plus the
element's semantics, events, keyboard and dynamic children in jsdom); `test/fab.test.ts` ports `ConveyFabTest` (a collapsed
FAB hides its actions; an expanded one shows each label as a button that acts and closes it); `test/morph-control.test.ts`
and `test/navigation-index.test.ts` cover the morph control and the entry point. `test-browser/navigation.test.ts` runs the
four against a real layout: sizes (48px tabs and nodes, the 56px and 240px FAB, 150px and 230px by 44px morph control),
the indicator under the selected tab and the view under the viewport after the animations settle, the 12px and 14px lean
and the peeking panel, the shake on the view and not on the element, the unfolded name, the filled line, the yield bar at
the bottom edge, the escort to a gate, keyboard roving and rings, right-to-left, the corner family and the font and the
palette. `test-browser/navigation.reduced.test.ts` is the same under `prefers-reduced-motion: reduce`.

## Parity notes

Where this port differs from convey on purpose:

- Callbacks are events (`convey-select`, `convey-blocked-press`, `convey-step-select`, `convey-refuse`, `convey-toggle`,
  `convey-action`, `convey-change`, `convey-collapse`); the tabs, the rail, the fab and the morph control are controlled
  like `<convey-stepper>` (they ask for the change and do not make it) with an `auto` opt-out for plain markup.
  `auto` on tabs also runs convey's blocked-press example sequence (a 400 ms pull, then a refusal).
- The tab panels and the rail steps are children in markup (`<convey-tab>`, `<convey-rail-step>`) rather than a list plus a
  composable `panel(index)`; the pure functions take the same lists as plain objects.
- Navigating more than one tab at once slides only the panel you leave and the one you arrive at: convey composes every
  panel the indicator passes (they fly by). A panel is `display: none` until it is near.
- The tabs and the rail leave the whole element still (convey's conveyStateMotion is applied to the view and to each node):
  the base's host motion is switched off with `translate: none !important; scale: none !important` on `:host`, so the
  shake, lean and overshoot the base would put on the host never show. This is the only way to have it without changing
  the base.
- The rail's yield bar is the engine's looping fill, confined to the bottom 4px and drawn in the ink colour, where convey
  draws a bar that fills once and holds (the stepper's port makes the same change); a done node's overshoot plays when the
  node is first drawn, as in convey, but also again if the rail rebuilds its nodes (more steps, or `interactive` toggled).
- The rail's lines keep convey's 8px minimum and 6px margins, but a flex item cannot be narrower than its margins, so with
  many steps in a very narrow width a line can overflow its slot by a few px rather than shrink to nothing.
- Convey has no keyboard story for the tabs beyond tap, Enter and Space per tab; this port adds the ARIA roving
  (arrows, Home, End, wrapping) with manual activation, because a blocked tab can be reached and heard without being refused.
- A tab's panel and the rail's node description are ARIA `aria-label`/`aria-description` strings, not Compose's
  `stateDescription`; the tab's `aria-controls` is not set (an ID reference cannot cross the shadow root).
- The FAB and the morph control follow no corner family because convey's do not (they take `Shape` parameters); the tabs'
  badge and view and the rail's nodes and lines do, as convey's do. A percentage radius on the morph control and the FAB
  is a share of the short side (Compose's `RoundedCornerShape(percent)`), written as `calc(height * p)`, because CSS `35%` is
  an ellipse on a wide box; shapes that are lengths are used as written.
- The FAB's icon rotation is real here (convey computes it and removes the icon in the same frame); the FAB has a focus
  ring and menu semantics with a keyboard, and Escape, where convey's has only `clickable`.
- convey documents `ConveyMorphControl.onCollapse` ("the built-in collapse affordance") but never calls it, so a keyboard
  could never leave the expanded form; the value badge is that affordance here (and Escape), and the slider is a native
  `<input type="range">` styled in the content colour, not Material's `Slider`. The badge text is `format(value)`, default
  the rounded number, where convey's `valueBadge` is a composable of the float.
- There is no density lever on the web: the tab bar and the rail node height are `--convey-control-height` (52px), never
  under 48px.
- Jobs: the tabs register navigate, group and report (convey's declared set) plus locate and invite (which convey
  derives); the rail registers progress, report, navigate and locate. The fab and the morph control declare none, as in
  convey.

## Reduced motion

Everything goes through `safeAnimate` and `animateChange`, so under `prefers-reduced-motion: reduce` (the `rest` policy)
nothing plays and every change lands at once: the indicator and the view land on the selected tab, a blocked tab leans
immediately, a refusal does not shake (the words still appear), the rail's name unfolds and its line fills without moving, a
blocked step does not shake (it still escorts and speaks), the yield bar rests as a half-opacity tint along the bottom edge,
and the FAB and the morph control are at their new size and shape with nothing playing.
