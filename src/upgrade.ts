/**
 * Re-assigns each named instance property that was set before the element upgraded, so it
 * reaches the class accessor instead of shadowing it.
 *
 * Markup parsed (or an element created with `document.createElement`) before its
 * `customElements.define` runs is a plain `HTMLElement`, so `el.gate = gate` on it creates an
 * own data property. When the element later upgrades, that own property sits in front of the
 * prototype's `gate` accessor: the setter never ran and never will, and the getter returns the
 * stale own value while the element's private state keeps its default. Every element that has a
 * settable JS property calls this for each of them in `connectedCallback`.
 */
export function upgradeProperty(el: HTMLElement, name: string): void {
  if (Object.prototype.hasOwnProperty.call(el, name)) {
    const value = (el as unknown as Record<string, unknown>)[name]
    delete (el as unknown as Record<string, unknown>)[name]
    ;(el as unknown as Record<string, unknown>)[name] = value
  }
}

/** `upgradeProperty` for each of `names`, in order. */
export function upgradeProperties(el: HTMLElement, names: readonly string[]): void {
  for (const name of names) upgradeProperty(el, name)
}
