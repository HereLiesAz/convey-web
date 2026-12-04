/**
 * @internal Whether `e` reached `surface` from a control of its own nested inside it: a button,
 * link, form field, editable region, an element with an interactive role or a tab stop, or one of
 * this library's controls. A clickable surface (`<convey-card clickable>`, `<convey-list-item
 * clickable>`) does not also activate for a press that belonged to a slotted trailing action or
 * an inline field.
 */
export function fromNestedControl(e: Event, surface: Element): boolean {
  for (const node of e.composedPath()) {
    if (node === surface) return false
    if (node instanceof Element && isControl(node)) return true
  }
  return false
}

const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="textbox"]',
  'convey-switch',
  'convey-chip',
  'convey-offer',
  'convey-expressive-offer',
  'convey-escorted',
  'convey-scrub-field',
].join(',')

function isControl(el: Element): boolean {
  if (el.matches(CONTROL_SELECTOR)) return true
  const tabIndex = el.getAttribute('tabindex')
  return tabIndex !== null && Number.parseInt(tabIndex, 10) >= 0
}
