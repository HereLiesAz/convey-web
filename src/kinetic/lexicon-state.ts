/**
 * Who is waiting on the lexicons. The verb and noun loaders announce every completed load
 * here; components that classify text subscribe so they re-render with real classifications
 * the moment data arrives instead of waiting for the caller to nudge them.
 */

const loaded = new Set<'verb' | 'noun'>()
const listeners = new Set<() => void>()

/** Called by the loaders after parsed data is installed. */
export function announceLexiconLoaded(kind: 'verb' | 'noun'): void {
  loaded.add(kind)
  for (const listener of [...listeners]) listener()
}

/** True once both lexicons are installed. */
export function lexiconsLoaded(): boolean {
  return loaded.has('verb') && loaded.has('noun')
}

/**
 * Calls `listener` whenever a lexicon finishes loading (or is replaced by an explicit blob),
 * and once right away if data is already there. Returns the unsubscribe function.
 */
export function subscribeLexicons(listener: () => void): () => void {
  listeners.add(listener)
  if (loaded.size > 0) queueMicrotask(() => { if (listeners.has(listener)) listener() })
  return () => {
    listeners.delete(listener)
  }
}
