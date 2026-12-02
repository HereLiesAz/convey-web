import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/kinetic/kinetic-text.js'
import { ConveyKineticTextElement, ConveyKineticSentenceElement } from '../src/kinetic/kinetic-text.js'
import { loadConveyVerbData } from '../src/kinetic/verb.js'
import { loadConveyNounData } from '../src/kinetic/noun.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import { ConveyLife } from '../src/life.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t9\tmove quickly using the legs on a path',
  '##LEM',
  'run\t00000001',
  '##EXC',
  'ran\trun',
  '##REF',
].join('\n')
const NOUN_BLOB = ['##SYN', '00000001\t18\t1\t0\tan animal', '##LEM', 'dog\t00000001', '##EXC'].join('\n')

interface Played {
  el: Element
  keyframes: Keyframe[]
  cancelled: boolean
}
let played: Played[] = []

beforeAll(async () => {
  await loadConveyVerbData(VERB_BLOB)
  await loadConveyNounData(NOUN_BLOB)
})

beforeEach(() => {
  played = []
  ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = function (this: HTMLElement, keyframes: Keyframe[]) {
    const record: Played = { el: this, keyframes, cancelled: false }
    played.push(record)
    return {
      addEventListener() {},
      cancel() { record.cancelled = true },
      commitStyles() {},
    } as unknown as Animation
  }
})

afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
  ConveyMotionPolicy.clear('test')
  document.body.replaceChildren()
  vi.useRealTimers()
})

function mount<T extends HTMLElement>(tag: string, attrs: Record<string, string> = {}, text?: string): T {
  const el = document.createElement(tag) as T
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (text !== undefined) el.textContent = text
  document.body.appendChild(el)
  return el
}

describe('convey-kinetic-text accessibility and structure', () => {
  it('exposes the whole text once as a single text node for assistive technology', () => {
    const el = mount('convey-kinetic-text', { text: 'KINETIC' })
    const sr = el.shadowRoot!.querySelector('.sr')!
    expect(sr.textContent).toBe('KINETIC')
    expect(sr.childNodes).toHaveLength(1)
    expect(sr.getAttribute('aria-hidden')).toBeNull()
  })

  it('hides the animated glyph row from assistive technology', () => {
    const el = mount('convey-kinetic-text', { text: 'KINETIC' })
    expect(el.shadowRoot!.querySelector('.row')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('renders light-DOM text when there is no text attribute, and follows edits to it', async () => {
    const el = mount('convey-kinetic-text', {}, 'Hello')
    expect(el.shadowRoot!.querySelectorAll('.glyph')).toHaveLength(5)
    el.textContent = 'Hello there'
    await Promise.resolve()
    expect(el.shadowRoot!.querySelector('.sr')!.textContent).toBe('Hello there')
    expect(el.textContent).toBe('Hello there')
  })

  it('does not split an emoji or an accented letter across glyph spans', () => {
    const el = mount('convey-kinetic-text', { text: '🐕é' })
    const glyphs = [...el.shadowRoot!.querySelectorAll('.glyph')].map((g) => g.textContent)
    expect(glyphs).toEqual(['🐕', 'é'])
  })

  it('renders a cursive word as one glyph', () => {
    const el = mount('convey-kinetic-text', { text: 'مرحبا' })
    expect(el.shadowRoot!.querySelectorAll('.glyph')).toHaveLength(1)
  })

  it('makes a clickable element a keyboard-operable button and removes what it added', () => {
    const el = mount('convey-kinetic-text', { text: 'GO', clickable: '' })
    expect(el.getAttribute('role')).toBe('button')
    expect(el.getAttribute('tabindex')).toBe('0')
    const clicks = vi.fn()
    el.addEventListener('convey-click', clicks)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(clicks).toHaveBeenCalledTimes(2)
    el.removeAttribute('clickable')
    expect(el.hasAttribute('role')).toBe(false)
    expect(el.hasAttribute('tabindex')).toBe(false)
  })

  it('leaves an author-supplied role alone', () => {
    const el = mount('convey-kinetic-text', { text: 'GO', clickable: '', role: 'link' })
    expect(el.getAttribute('role')).toBe('link')
    el.removeAttribute('clickable')
    expect(el.getAttribute('role')).toBe('link')
  })

  it('does not fire convey-click from the keyboard when it is not clickable', () => {
    const el = mount('convey-kinetic-text', { text: 'GO' })
    const clicks = vi.fn()
    el.addEventListener('convey-click', clicks)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(clicks).not.toHaveBeenCalled()
  })
})

describe('convey-kinetic-text motion', () => {
  it('starts one idle animation per glyph', () => {
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'AB' })
    el.idle = ConveyLife.Wobble()
    expect(played.filter((p) => !p.cancelled)).toHaveLength(2)
  })

  it('holds still under motion="off"', () => {
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'AB', motion: 'off' })
    el.idle = ConveyLife.Wobble()
    expect(played).toHaveLength(0)
  })

  it('holds still under the global rest policy and resumes when it lifts', () => {
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'AB' })
    el.idle = ConveyLife.Wobble()
    ConveyMotionPolicy.set('test', 'rest')
    expect(played.filter((p) => !p.cancelled)).toHaveLength(0)
    el.triggerBurst()
    expect(played.filter((p) => !p.cancelled)).toHaveLength(0)
    ConveyMotionPolicy.set('test', 'full')
    expect(played.filter((p) => !p.cancelled)).toHaveLength(2)
  })

  it('applies an idle profile assigned before the element was defined', () => {
    const el = document.createElement('convey-kinetic-text')
    // Own property, the way a framework or inline script sets it before upgrade.
    Object.defineProperty(el, 'idle', { value: ConveyLife.Twinkle(), writable: true, configurable: true, enumerable: true })
    el.setAttribute('text', 'AB')
    document.body.appendChild(el)
    expect((el as ConveyKineticTextElement).idle.kind).toBe('twinkle')
    expect(played.filter((p) => !p.cancelled)).toHaveLength(2)
  })

  it('cancels pending burst timers when it leaves the document', () => {
    vi.useFakeTimers()
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'ABCD' })
    el.triggerBurst()
    expect(vi.getTimerCount()).toBe(4)
    el.remove()
    expect(vi.getTimerCount()).toBe(0)
    vi.runAllTimers()
    expect(played).toHaveLength(0)
  })

  it('a new burst replaces the pending one instead of stacking', () => {
    vi.useFakeTimers()
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'ABCD' })
    el.triggerBurst()
    el.triggerBurst()
    expect(vi.getTimerCount()).toBe(4)
  })

  it('never animates to a NaN scale for an unparseable peak-burst-scale', () => {
    vi.useFakeTimers()
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'A', 'peak-burst-scale': 'big' })
    el.triggerBurst()
    vi.runAllTimers()
    expect(played).toHaveLength(1)
    const text = JSON.stringify(played[0]!.keyframes)
    expect(text).not.toContain('NaN')
    expect(text).toContain('scale(1.4)')
  })

  it('falls back to the default stagger for a malformed stagger-ms', () => {
    vi.useFakeTimers()
    const el = mount<ConveyKineticTextElement>('convey-kinetic-text', { text: 'AB', 'stagger-ms': 'fast' })
    el.triggerBurst()
    vi.advanceTimersByTime(89)
    expect(played).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(played).toHaveLength(2)
  })
})

describe('convey-kinetic-sentence', () => {
  it('exposes the sentence once, whole, and hides the animated words', () => {
    const el = mount('convey-kinetic-sentence', { text: 'The dog ran.' })
    expect(el.shadowRoot!.querySelector('.sr')!.textContent).toBe('The dog ran.')
    expect(el.shadowRoot!.querySelector('.row')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('classifies a word that carries punctuation', () => {
    const el = mount('convey-kinetic-sentence', { text: 'The dog ran.' })
    const words = [...el.shadowRoot!.querySelectorAll('convey-kinetic-text')] as ConveyKineticTextElement[]
    const ran = words.find((w) => w.getAttribute('text') === 'ran.')!
    expect(ran.idle.kind).not.toBe('none')
  })

  it('reads light-DOM text when there is no text attribute', () => {
    const el = mount<ConveyKineticSentenceElement>('convey-kinetic-sentence', {}, 'The dog ran')
    expect(el.shadowRoot!.querySelectorAll('convey-kinetic-text')).toHaveLength(3)
  })

  it('applies a fallback profile assigned before the element was defined', () => {
    const el = document.createElement('convey-kinetic-sentence')
    Object.defineProperty(el, 'fallback', { value: ConveyLife.Twinkle(), writable: true, configurable: true, enumerable: true })
    el.setAttribute('text', 'zzz')
    document.body.appendChild(el)
    const word = el.shadowRoot!.querySelector('convey-kinetic-text') as ConveyKineticTextElement
    expect(word.idle.kind).toBe('twinkle')
  })

  it('passes motion="off" down to every word', () => {
    const el = mount('convey-kinetic-sentence', { text: 'The dog ran', motion: 'off' })
    for (const word of el.shadowRoot!.querySelectorAll('convey-kinetic-text')) expect(word.getAttribute('motion')).toBe('off')
    expect(played).toHaveLength(0)
  })

  it('re-renders once the lexicon data arrives', async () => {
    const { loadConveyVerbData: reload } = await import('../src/kinetic/verb.js')
    // Install data that does not know "ran"; the word renders still...
    await reload(VERB_BLOB.replace('run\t', 'walk\t').replace('ran\trun', ''))
    const el = mount('convey-kinetic-sentence', { text: 'The dog ran' })
    const before = [...el.shadowRoot!.querySelectorAll('convey-kinetic-text')].find((w) => w.getAttribute('text') === 'ran') as ConveyKineticTextElement
    expect(before.idle.kind).toBe('none')
    // ...then the real blob lands and the same element picks it up on its own.
    await reload(VERB_BLOB)
    const ran = [...el.shadowRoot!.querySelectorAll('convey-kinetic-text')].find((w) => w.getAttribute('text') === 'ran') as ConveyKineticTextElement
    expect(ran.idle.kind).not.toBe('none')
  })
})
