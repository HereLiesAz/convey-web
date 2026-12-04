/**
 * Where, in viewport px, the host's absolutely placed overlay layers have their origin: the
 * padding box's corner, moved by the host's own scroll, so an overlay drawn inside a
 * scrolling host stays on what it marks (the layer scrolls with the content). Used by
 * `<convey-dog-ear>` and `<convey-palimpsest>`.
 */
export function overlayOrigin(host: HTMLElement): { x: number; y: number } {
  const b = host.getBoundingClientRect()
  return { x: b.left + host.clientLeft - host.scrollLeft, y: b.top + host.clientTop - host.scrollTop }
}
