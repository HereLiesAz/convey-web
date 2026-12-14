# Menu: icons, rail and nested options

`<convey-menu>` takes icons on its items and trigger, can unfold as a rail of icons with floating labels, and lets
each item carry nested options. The web port of convey's
[`docs/MENU.md`](https://github.com/HereLiesAz/convey/blob/main/docs/MENU.md) (convey PR #84). Everything below is
new and optional: a menu written before it renders and behaves exactly as before. The base menu is in
[OVERLAYS.md](OVERLAYS.md); shown live in [`demo/overlays.html`](../demo/overlays.html).

## Icons

~~~html
<convey-menu label="Actions" icon="+" icon-only auto>
  <convey-menu-item label="Open" icon="O"></convey-menu-item>
  <convey-menu-item label="Rename"></convey-menu-item>           <!-- text-only items mix freely -->
  <convey-menu-item label="Share"><svg slot="icon" ...></svg></convey-menu-item>
</convey-menu>
~~~

- Item: `icon` (text, a glyph or short word; property `icon`) or a child with `slot="icon"` (markup, drawn in the
  item's text colour in a 24px slot). Drawn before the label.
- Menu: `icon` / `slot="icon"` the same way, drawn in the trigger's `OnPrimary` before the label.
- `icon-only` (property `iconOnly`): the trigger is a square icon control (as wide as it is tall, so `trigger-width`
  is ignored) and `label` becomes its `aria-label` (the state's label while it has one). `icon-only` with no icon
  cannot draw anything: the menu `console.warn`s once (`<convey-menu icon-only> needs an icon ...`) and shows its
  label instead (convey throws; a custom element's callbacks should not).

## Rail

`unfold="down"` or `unfold="up"` (property `unfold`, `null` is the list) unfolds the menu as a column of icon
circles centred over the trigger, item 0 nearest it. Each has its label floating beside it in a pill that follows
`surface` and is `SurfaceContainerHighest`. An item without an icon shows the first letter of its label (upper-cased).
Motion is the list's (`reveal`/`dismiss`, the stagger); heights follow `--convey-control-height`. `unfold` overrides
`direction`, which stays as it was.

## Nested options

An item's children are `<convey-menu-item>`s inside it. (They are drawn through the parent's `kids` slot; the item
sets `slot="kids"` on them itself. `childItems` lists them; the DOM's `children` is unchanged.) Chosen per item with
`nested`:

- `nested="expand"` (default): the children unfold inline beneath the parent, indented 16px per depth, with a chevron.
  The parent button has `aria-expanded` (`expanded` attribute/property on the item mirrors it).
- `nested="drill"`: the list folds and unfolds again showing the children, with a **back row first** (at the top,
  whichever way the menu unfolds): an arrow icon and `back-label` (default `Back`, property `backLabel`). Any depth.
  The drill stack is internal; if the items change so that a path no longer exists, the menu falls back to the deepest
  level that does.

Pressing a parent never fires `convey-item-click`; pressing a leaf does and the page closes the menu as before. A
blocked parent refuses as before (`convey-refuse`, the reason printed) and does not expand or drill. An item's own
state wording (blocked, working, done) wins over any chevron. Expanded and drill state reset after the menu has fully
closed. Sibling `key`s must be distinct (they name an item in the drill path).

### Folding is animated

Expanding grows the children in on `reveal` (their room is a fraction of their natural height, so the list opens
up) and collapsing is the mirror on `dismiss`: the list closes up as they fade out. The parent reports
`aria-expanded="false"` at once; children that are still folding are `inert` (not focusable or pressable) and are
removed when the animation ends. Folding a parent folds its expanded descendants with it. Under reduced motion
(`ConveyMotionPolicy` `rest`) expanding and collapsing, and a drill's fold and unfold, land with nothing playing. It
works in the list and the rail, `up` and `down` (children stack under their parent, child 0 nearest the trigger).

### Keyboard

Arrow keys, Home/End, Enter and Escape work as before, over the rows as drawn (the back row, and the children of an
expanded parent). Left arrow on an item goes back one level in a drill; Escape in a drill goes back one level and only
closes the menu at the top level. Opening a drill moves focus to the back row (when focus was in the menu); going back
returns it to the item that was drilled into.

## API

| | |
|---|---|
| `<convey-menu>` attributes | `icon`, `icon-only`, `unfold` (`up`\|`down`), `back-label` (new); `label`, `expanded`, `auto`, `direction`, `trigger-width` (unchanged) |
| `<convey-menu>` slot | `icon` |
| `<convey-menu-item>` attributes | `icon`, `nested` (`expand`\|`drill`), `expanded` (new); `label`, `key`, `state`, `labels`, `lean` (unchanged) |
| `<convey-menu-item>` slot / parts | slot `icon`; children are nested items; parts `icon`, `pill`, `chevron`, `children`; menu part `icon`, `back` |
| Events | `convey-expanded-change`, `convey-item-click` (leaves only), `convey-refuse`: unchanged |
| Pure | `conveyMenuPressAction`, `conveyMenuLevel`, `conveyMenuBack`, `conveyMenuIndentPx`, `conveyMenuRailLetter`, `conveyMenuRailPopupOffset` |

## Differences from convey

Attributes and slots instead of lambdas; items are elements, so `children` are nested elements; an item's `key` is a
string. `icon-only` without an icon warns instead of throwing. Collapse is not staggered per sibling here: the
children fade and the list closes up as one. A drill folds the list by running the whole popup's `dismiss`, swapping
the level and running `reveal`.
