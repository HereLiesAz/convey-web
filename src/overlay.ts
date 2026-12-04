/** A rectangle in the overlay's own CSS px, relative to its origin. */
export interface OverlayRect {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly width: number
  readonly height: number
}

/**
 * Converts viewport rectangles (`getBoundingClientRect`) into the coordinates of the host's
 * absolutely placed overlay layers: relative to the padding box's corner, moved by the host's own
 * scroll (so an overlay drawn inside a scrolling host stays on what it marks), and divided by the
 * host's rendered scale (so a `transform: scale()` on the host or an ancestor is not applied
 * twice). Used by `<convey-dog-ear>` and `<convey-palimpsest>`.
 */
export function overlayLocal(host: HTMLElement): (rect: DOMRectReadOnly) => OverlayRect {
  const b = host.getBoundingClientRect()
  const sx = host.offsetWidth > 0 && b.width > 0 ? b.width / host.offsetWidth : 1
  const sy = host.offsetHeight > 0 && b.height > 0 ? b.height / host.offsetHeight : 1
  const x = b.left + (host.clientLeft - host.scrollLeft) * sx
  const y = b.top + (host.clientTop - host.scrollTop) * sy
  return (rect) => ({
    left: (rect.left - x) / sx,
    top: (rect.top - y) / sy,
    right: (rect.right - x) / sx,
    width: rect.width / sx,
    height: rect.height / sy,
  })
}

/**
 * Whether `el` is not rendered (`hidden`, `display: none`, or under either): an overlay control
 * for it would be an invisible tab stop. Uses `checkVisibility()` where it exists, else the
 * `hidden` attribute on it or an ancestor.
 */
export function notRendered(el: Element): boolean {
  if (typeof (el as Element & { checkVisibility?: unknown }).checkVisibility === 'function') return !el.checkVisibility()
  return el.closest('[hidden]') !== null
}
