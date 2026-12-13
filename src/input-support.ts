import { grammarOf } from './context.js'
import { ConveyGrammar } from './grammar.js'
import { ConveyState } from './state.js'
import { applyStateMotion } from './state-motion.js'
import { animateChange, toCss } from './tokens/motion.js'

/**
 * What the input elements (field, stepper, choice, hold) share. Internal: not exported from the
 * package entry point.
 */

/** The Web Animations timing of the grammar's `meaning` for `el`, falling back to the default grammar's. */
export function meaningTiming(el: Element, meaning: string): { duration: number; easing: string } {
  const grammar = grammarOf(el)
  const spec = grammar.has(meaning) ? grammar.get(meaning) : ConveyGrammar.Default.get(meaning)
  const { durationMs, easing } = toCss(spec)
  return { duration: durationMs, easing }
}

/**
 * Squeezes `target` (the engine's `pressed`) while a pointer is down on `source` (default
 * `target`), the per-part press of convey's `conveyPress`: the whole element does not squeeze,
 * the button under the finger does. Returns the function that removes it and settles `target`.
 */
export function attachPressSqueeze(
  host: Element,
  target: HTMLElement,
  accepts: () => boolean = () => true,
  source: HTMLElement = target,
): () => void {
  const motion = applyStateMotion(target, ConveyState.Rest, { grammar: () => grammarOf(host) })
  const release = (): void => motion.update(ConveyState.Rest)
  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || !accepts()) return
    motion.update(ConveyState.Pressed)
    window.addEventListener('pointerup', release, { once: true })
    window.addEventListener('pointercancel', release, { once: true })
  }
  source.addEventListener('pointerdown', down)
  return () => {
    source.removeEventListener('pointerdown', down)
    window.removeEventListener('pointerup', release)
    window.removeEventListener('pointercancel', release)
    motion.destroy()
  }
}

/**
 * Plays one change on several elements from the same "before": reads every part's `props`, runs
 * `mutate` once, then animates each part that moved (`animateChange` for each, nested so they all
 * read their start before the mutation and their end after it). A part that does not change plays
 * nothing.
 */
export function animateTogether(
  parts: ReadonlyArray<readonly [HTMLElement, readonly string[], Partial<{ duration: number; easing: string }>?]>,
  mutate: () => void,
  options: KeyframeAnimationOptions & { animate?: boolean },
): void {
  const run = parts.reduceRight<() => void>(
    (inner, [el, props, own]) => () => void animateChange(el, props, inner, { ...options, ...own }),
    mutate,
  )
  run()
}

/**
 * The base's `ring` part listens on the host, and a host that only contains the focused control
 * (a field's `<input>`, a hold's `<button>`) is `:focus` but never `:focus-visible`, so the element
 * draws its own ring inside the part that has focus and hides the base's. This is that ring's CSS.
 */
export function focusRingCss(ink: string): string {
  return `
      .ring { display: none; }
      .focusring {
        position: absolute; inset: 0; box-sizing: border-box; border-radius: inherit; pointer-events: none;
        border: 3px solid ${ink}; opacity: 0; clip-path: none;
      }`
}
