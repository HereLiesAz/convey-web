/**
 * @internal Whether `e` reached `surface` from a control of its own nested inside it: a button,
 * link, label, form field, editable region (any `contenteditable` but `false`), an element with an
 * interactive role or a tab stop, or a `<convey-escorted>`. A clickable surface
 * (`<convey-card clickable>`, `<convey-list-item clickable>`) does not also activate for a press
 * that belonged to a slotted trailing action or an inline field.
 */
export function fromNestedControl(e: Event, surface: Element): boolean {
  for (const node of e.composedPath()) {
    if (node === surface) return false
    if (node instanceof Element && isControl(node)) return true
  }
  return false
}

// Only elements that are themselves controls. A library element counts through what it renders:
// a clickable <convey-chip> and its remove button are role="button"/<button> in its shadow root,
// which the composed path passes through, so a chip that is only a label never blocks a click.
const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  ...[
    'button',
    'link',
    'checkbox',
    'radio',
    'switch',
    'combobox',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'tab',
    'slider',
    'spinbutton',
    'searchbox',
    'textbox',
    'treeitem',
  ].map((role) => `[role="${role}"]`),
  'convey-escorted',
].join(',')

function isControl(el: Element): boolean {
  if (el.matches(CONTROL_SELECTOR)) return true
  const tabIndex = el.getAttribute('tabindex')
  return tabIndex !== null && Number.parseInt(tabIndex, 10) >= 0
}
