# Overlays: the notice, the sheet, the menu and the disclosure

The web port of convey's `ConveyNotice`, `ConveySheet`, `ConveyMenu` and `ConveyDisclosure`
(`foundation/*.kt`), built on [`ConveyStatefulElement`](STATES.md). Live in [`demo/overlays.html`](../demo/overlays.html).
None is ever `disabled`: a blocked one stays alive, leans, says why and refuses. Each renders the state it is
handed (`state`, `labels`, `lean` from the base; `refuse()`/`yieldWhile()` drive the transient ones). Palette is
`ConveyColorVar`, corners `followShape` (notice message, sheet and disclosure follow `surface`; buttons, the menu
trigger and items `control`), the font is inherited, reduced motion is honoured (below).

| Element | Replaces | Jobs registered |
|---|---|---|
| `<convey-notice>` | the toast and the snackbar | report, warn, confirm, invite |
| `<convey-sheet>` | the modal dialog and "discard changes?" | navigate, group, separate, interrupt, locate |
| `<convey-menu>` + `<convey-menu-item>` | the dropdown and the greyed entry | group, report, interrupt, confirm, invite |
| `<convey-disclosure>` | the snapping accordion and the disabled premium header | report, group, separate, progress, invite |

Motion runs on the grammar's meanings through one animated number per element (a registered custom property, so
spring overshoot reaches it) and CSS reads it; `conveyStaggerProgress` is the same function as `staggerCss`.

## `<convey-notice>`

Closed it takes no room; open it makes room (`reveal`) and gives it back (`dismiss`). Attributes: `action-label`,
`undo-label` ("Undo"), `undoable`, `escalate-after` (ms), `escalated-label`, `dot-label`, `reopen-label`,
`reopenable`. Events: `convey-action`, `convey-undo`, `convey-reopen`, `convey-escalate`.
`rest`/`pressed`/`focused`/`selected` close it (a dot stays with `reopenable`); `blocked` is pending and escalates to the
error container after `escalate-after` unattended (once; restarts on any state change); `yielding` compresses and fills;
`settled` morphs to the tone and overshoots; `refused` morphs to the error container, shakes and says why; `residue`
is a flat trace with Undo. Pure: `noticeLook`, `noticeText`, `noticeEscalationDelay`, `noticeMotionState`,
`noticeAssertive`, `noticeStateDescription`, `noticeAction`, `noticeDotVisible`, `noticeDotDescription`.
Semantics: the message is `role="status"` (polite) or `role="alert"` (refused, escalated), `aria-description` a token
(`needs attention`, `urgent`, `working`, `done`, `refused`, `removed`), `aria-hidden` and `inert` closed; action, undo and
dot are real 48px buttons.

## `<convey-sheet>`

Covers its positioned parent (`fixed` covers the viewport). Opens on `navigate`: a circle grows from the
`origin-key` element's centre (a `<convey-origin key>` in the nearest `<convey-system>`'s registry, `enter.ts`) or from
`origin` (default `0.5 0.84`), then title, body and the `actions` slot arrive in turn (share 0.5); closes on `dismiss`.
Inverse surface colours. `blocked` leans, prints `labels.blocked` under the title and refuses dismissal; `yielding`
runs a 4px bar along the top and refuses dismissal; `refused` shakes. Dismissal is Escape, any `[data-convey-dismiss]`
inside, or `dismiss()`: allowed states fire `convey-dismiss` (the page clears `open`, or `auto` does); blocked ones fire
cancelable `convey-blocked-dismiss` (`detail.reason`) and by default refuse. Pure: `conveySheetDismissAction`,
`conveySheetRevealRadius`, `conveySheetOriginPx`, `conveySheetStateDescription`, `parseSheetOrigin`.
Semantics: `role="dialog"` named by the heading, takes focus on open, returns it on close, no `aria-modal`, no Tab trap.

## `<convey-menu>` and `<convey-menu-item>`

Attributes: `label`, `expanded`, `auto`, `direction` (`up`|`down`), `trigger-width` (150). The trigger shrinks to a round
close button while open; items rise in order (`conveyMenuRiseDp`, `conveyStaggerProgress`) in a popover placed by
`conveyMenuPopupOffset`. Item 0 is nearest the trigger. `convey-expanded-change` (`detail.expanded`) is what the trigger,
an outside press and Escape ask; a press on the trigger within 400 ms of an outside dismissal is ignored. Items fire
`convey-item-click` (`detail: { key, label }`); the page hands the item `settled` and closes. Blocked items print the
reason, lean, and refuse. Height is `--convey-control-height` (44/52/64), at least 48. Pure: `conveyMenuCanOpen`,
`conveyMenuTriggerAction`, `conveyMenuShouldToggle`, `conveyMenuItemAction`, `conveyMenuItemGlyph`,
`conveyMenuItemReason`, `conveyMenuItemStateDescription`, `conveyMenuTriggerDescription`, `conveyMenuControlHeight`,
`conveyMenuRiseDp`, `conveyMenuPopupOffset`. Semantics: trigger `aria-haspopup="menu"`/`aria-expanded`; popup
`role="menu"` of `role="menuitem"` buttons; ArrowUp/Down on the trigger open it, arrows (in drawn order), Home/End move,
Escape closes and refocuses the trigger, Tab closes.

Icons, a rail (`unfold`), an icon-only trigger and nested items (inline `expand` or `drill`) are in [MENU.md](MENU.md).

## `<convey-disclosure>`

Attributes: `heading`, `expanded`, `auto`. Press fires `convey-toggle` (`detail.expanded`). The body's room is a
fraction of its natural height; the plus morphs to a minus; `yielding` opens the room and runs a 4px load bar while the
content waits; `blocked`/`refused` show a lock and the reason under the title (a press refuses). Pure:
`conveyDisclosurePhase`, `conveyDisclosurePress`, `conveyDisclosureCaption`, `conveyDisclosureStateDescription`,
`conveyDisclosureHeaderHeight` (control height + 4, at least 52), `conveyDisclosureToggle` (accordion).
Semantics: a real `<button aria-expanded aria-controls>`; closed content is `inert`.

## Reduced motion

Under `ConveyMotionPolicy` `rest` every change lands with nothing playing: notice and disclosure open to full size,
the sheet covers its box at once with every item arrived and is `display: none` the moment it closes, the menu's items
sit in place and the trigger is already the close button, load bars rest at half opacity.

## Differences from convey

`title` is `heading`; `label`/`labelText`; heights in px; callbacks are events with the page owning `open`/`expanded`
(`auto` applies them); items are elements; menu keyboard traversal and focus return are added; the menu popup is a
popover; the stagger is derived in CSS from one progress; the sheet returns focus and handles Escape on keydown.
