import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConveyBodyClassifier } from '../src/kinetic/body.js'
import type { ConveyBodyElement } from '../src/kinetic/body.js'
import { classify as classifyVerb, loadConveyVerbData, toConveyLife } from '../src/kinetic/verb.js'
import { loadConveyNounData } from '../src/kinetic/noun.js'
import { ConveyLife } from '../src/life.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t9\tmove very fast over a short distance',
  '00000002\t2\tthink about carefully before deciding',
  '##LEM',
  'sprint\t00000001',
  'consider\t00000002',
  '##EXC',
  '##REF',
].join('\n')

const NOUN_BLOB = [
  '##SYN',
  '00000001\t18\t1\t0\tfast feline of the plains',
  '00000002\t18\t0\t0\ta stretch of open level ground',
  '##LEM',
  'cheetah\t00000001',
  'plain\t00000002',
  '##EXC',
].join('\n')

beforeAll(async () => {
  await Promise.all([loadConveyVerbData(VERB_BLOB), loadConveyNounData(NOUN_BLOB)])
})

describe('ConveyBodyClassifier.verbWeightDelta', () => {
  it('is positive for forceful physical classes', () => {
    expect(ConveyBodyClassifier.verbWeightDelta('Competition')).toBeGreaterThan(0)
    expect(ConveyBodyClassifier.verbWeightDelta('Contact')).toBeGreaterThan(0)
    expect(ConveyBodyClassifier.verbWeightDelta('MannerAgent')).toBeGreaterThan(0)
  })

  it('is negative for mental or stative classes', () => {
    expect(ConveyBodyClassifier.verbWeightDelta('Cognition')).toBeLessThan(0)
    expect(ConveyBodyClassifier.verbWeightDelta('Stative')).toBeLessThan(0)
    expect(ConveyBodyClassifier.verbWeightDelta('Possession')).toBeLessThan(0)
  })

  it('is neutral for everything else', () => {
    expect(ConveyBodyClassifier.verbWeightDelta('Communication')).toBe(0)
    expect(ConveyBodyClassifier.verbWeightDelta('Emotion')).toBe(0)
    expect(ConveyBodyClassifier.verbWeightDelta('Unclassified')).toBe(0)
  })
})

describe('ConveyBodyClassifier.nounWeightDelta', () => {
  it('adds for animacy and subtracts for mass', () => {
    expect(ConveyBodyClassifier.nounWeightDelta('Inanimate', 'Count')).toBe(0)
    expect(ConveyBodyClassifier.nounWeightDelta('Animate', 'Count')).toBeGreaterThan(0)
    expect(ConveyBodyClassifier.nounWeightDelta('Inanimate', 'Mass')).toBeLessThan(0)
  })

  it('combines both buckets additively', () => {
    const animateOnly = ConveyBodyClassifier.nounWeightDelta('Animate', 'Count')
    const massOnly = ConveyBodyClassifier.nounWeightDelta('Inanimate', 'Mass')
    expect(ConveyBodyClassifier.nounWeightDelta('Animate', 'Mass')).toBe(animateOnly + massOnly)
  })
})

describe('ConveyBodyClassifier.classifyWord', () => {
  it('resolves a verb consistently with verbWeightDelta and toConveyLife', () => {
    const context = 'The cheetah sprints across the plain'
    const verbClass = classifyVerb('sprints', context)
    expect(verbClass).not.toBe('Unclassified')
    const result = ConveyBodyClassifier.classifyWord('sprints', context)
    expect(result.weight).toBe(ConveyBodyClassifier.BASE_WEIGHT + ConveyBodyClassifier.verbWeightDelta(verbClass))
    expect(result.idle).toEqual(toConveyLife(verbClass))
  })

  it('classifies a word carrying punctuation as the bare word', () => {
    const bare = ConveyBodyClassifier.classifyWord('sprints', 'The cheetah sprints, then rests')
    const punctuated = ConveyBodyClassifier.classifyWord('sprints,', 'The cheetah sprints, then rests')
    expect(punctuated.weight).toBe(bare.weight)
    expect(punctuated.weight).not.toBe(ConveyBodyClassifier.BASE_WEIGHT)
  })

  it('resolves a noun with no verb sense to weight-only, no motion', () => {
    const result = ConveyBodyClassifier.classifyWord('cheetah', 'The cheetah sprints across the plain')
    expect(result.idle).toEqual(ConveyLife.None)
    expect(result.weight).toBe(ConveyBodyClassifier.BASE_WEIGHT + ConveyBodyClassifier.nounWeightDelta('Animate', 'Count'))
  })

  it('falls back to base weight and no motion for an unrecognized token', () => {
    const result = ConveyBodyClassifier.classifyWord('xyzzy123', 'xyzzy123 is not a word')
    expect(result.weight).toBe(ConveyBodyClassifier.BASE_WEIGHT)
    expect(result.idle).toEqual(ConveyLife.None)
  })
})

// ── The element ──────────────────────────────────────────────────────────────────────────

interface Played {
  el: Element
  keyframes: Keyframe[]
  state: 'paused' | 'running' | 'cancelled'
}
let played: Played[] = []

const observers = { intersection: [] as FakeIntersectionObserver[], resize: [] as FakeResizeObserver[] }

class FakeIntersectionObserver {
  targets = new Set<Element>()
  constructor(public callback: IntersectionObserverCallback) {
    observers.intersection.push(this)
  }
  observe(el: Element): void {
    this.targets.add(el)
  }
  unobserve(el: Element): void {
    this.targets.delete(el)
  }
  disconnect(): void {
    this.targets.clear()
    observers.intersection = observers.intersection.filter((o) => o !== this)
  }
  reveal(el: Element): void {
    this.callback([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}

class FakeResizeObserver {
  constructor(public callback: ResizeObserverCallback) {
    observers.resize.push(this)
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    observers.resize = observers.resize.filter((o) => o !== this)
  }
}

const geometry = { scrollHeight: 80, clientHeight: 80 }

function resizeAll(): void {
  for (const observer of [...observers.resize]) observer.callback([], observer as unknown as ResizeObserver)
}

function entranceObserver(): FakeIntersectionObserver {
  const observer = observers.intersection.find((o) => o.targets.size > 0)
  if (observer === undefined) throw new Error('no entrance observer is watching any row')
  return observer
}

function mount(lines?: ConveyBodyElement['lines'], attrs: Record<string, string> = {}): ConveyBodyElement {
  const el = document.createElement('convey-body') as ConveyBodyElement
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (lines !== undefined) el.lines = lines
  document.body.appendChild(el)
  return el
}

function rows(el: ConveyBodyElement): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.column > .row')]
}

function weightOf(word: Element): number {
  const match = /"wght" (\d+)/.exec((word as HTMLElement).style.getPropertyValue('font-variation-settings'))
  if (match === null) throw new Error('word has no wght')
  return Number(match[1])
}

function wordNamed(el: ConveyBodyElement, text: string): HTMLElement {
  const word = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.w')].find((w) => w.textContent === text)
  if (word === undefined) throw new Error(`no word "${text}"`)
  return word
}

beforeAll(async () => {
  await import('../src/kinetic/body.js')
})

beforeEach(() => {
  played = []
  observers.intersection = []
  observers.resize = []
  geometry.scrollHeight = 80
  geometry.clientHeight = 80
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('viewport') ? geometry.scrollHeight : 0 },
  })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('viewport') ? geometry.clientHeight : 0 },
  })
  ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = function (this: HTMLElement, keyframes: Keyframe[]) {
    const record: Played = { el: this, keyframes, state: 'running' }
    played.push(record)
    return {
      addEventListener() {},
      pause() { record.state = 'paused' },
      play() { record.state = 'running' },
      cancel() { record.state = 'cancelled' },
      commitStyles() {},
    } as unknown as Animation
  }
})

afterEach(() => {
  document.body.replaceChildren()
  ConveyMotionPolicy.clear('test')
  vi.unstubAllGlobals()
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
  delete (HTMLElement.prototype as unknown as { scrollHeight?: unknown }).scrollHeight
  delete (HTMLElement.prototype as unknown as { clientHeight?: unknown }).clientHeight
})

describe('convey-body structure', () => {
  it('renders each line as a real paragraph or blockquote whose text is exactly the line', () => {
    const el = mount([
      { text: 'The cheetah sprints, then rests.' },
      { text: 'Speed is a kind of patience.', role: 'quote' },
    ])
    const [p, quote] = rows(el)
    expect(p!.tagName).toBe('P')
    expect(p!.textContent).toBe('The cheetah sprints, then rests.')
    expect(quote!.tagName).toBe('BLOCKQUOTE')
    expect(quote!.textContent).toBe('Speed is a kind of patience.')
  })

  it('separates words with real space characters so the text can wrap and be selected', () => {
    const el = mount([{ text: 'one two three' }])
    const nodes = [...rows(el)[0]!.childNodes]
    expect(nodes.filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent)).toEqual([' ', ' '])
    expect(nodes.filter((n) => n instanceof HTMLElement)).toHaveLength(3)
  })

  it('does not hide anything from assistive technology', () => {
    const el = mount([{ text: 'The cheetah sprints.' }])
    expect(el.shadowRoot!.querySelector('[aria-hidden]')).toBeNull()
  })

  it('reads light-DOM paragraphs and blockquotes when no lines are given', () => {
    const el = document.createElement('convey-body') as ConveyBodyElement
    el.innerHTML = '<p>The cheetah   sprints.</p><blockquote>Patience.</blockquote>'
    document.body.appendChild(el)
    const [p, quote] = rows(el)
    expect(p!.textContent).toBe('The cheetah sprints.')
    expect(quote!.tagName).toBe('BLOCKQUOTE')
  })

  it('follows edits to its light-DOM text', async () => {
    const el = document.createElement('convey-body') as ConveyBodyElement
    el.innerHTML = '<p>First.</p>'
    document.body.appendChild(el)
    el.querySelector('p')!.textContent = 'Changed.'
    await Promise.resolve()
    expect(rows(el)[0]!.textContent).toBe('Changed.')
  })

  it('uses a lines property assigned before the element was defined', () => {
    const el = document.createElement('convey-body')
    Object.defineProperty(el, 'lines', { value: [{ text: 'Early.' }], writable: true, configurable: true, enumerable: true })
    document.body.appendChild(el)
    expect(rows(el as ConveyBodyElement)[0]!.textContent).toBe('Early.')
  })

  it('renders nothing for a line list that is empty', () => {
    expect(rows(mount([]))).toHaveLength(0)
  })
})

describe('convey-body weights', () => {
  it('sets each word weight from one classification pass: heavy verb, light verb, animate noun, base', () => {
    const el = mount([{ text: 'The cheetah sprints, considered plain xyzzy.' }])
    expect(weightOf(wordNamed(el, 'sprints,'))).toBe(550)
    expect(weightOf(wordNamed(el, 'considered'))).toBe(300)
    expect(weightOf(wordNamed(el, 'cheetah'))).toBe(450)
    expect(weightOf(wordNamed(el, 'xyzzy.'))).toBe(400)
  })

  it('keeps the weights when motion is off', () => {
    const el = mount([{ text: 'The cheetah sprints.' }], { motion: 'off' })
    expect(weightOf(wordNamed(el, 'sprints.'))).toBe(550)
  })
})

describe('convey-body motion is offered, not forced', () => {
  const lines = [{ text: 'The cheetah sprints.' }, { text: 'A quiet quote.', role: 'quote' as const }]

  it('plays idle motion for classified words and an entrance per line by default', () => {
    mount(lines)
    expect(played.filter((p) => p.state !== 'cancelled').length).toBeGreaterThan(0)
    expect(played.some((p) => JSON.stringify(p.keyframes).includes('translateX'))).toBe(true)
    expect(played.some((p) => JSON.stringify(p.keyframes).includes('translateY'))).toBe(true)
  })

  it('plays nothing under motion="off"', () => {
    const el = mount(lines, { motion: 'off' })
    expect(played).toHaveLength(0)
    expect(observers.intersection).toHaveLength(0)
    for (const row of rows(el)) expect(row.style.opacity).toBe('')
  })

  it('plays nothing under the rest policy and starts again when it lifts', () => {
    ConveyMotionPolicy.set('test', 'rest')
    mount(lines)
    expect(played).toHaveLength(0)
    ConveyMotionPolicy.set('test', 'full')
    expect(played.filter((p) => p.state !== 'cancelled').length).toBeGreaterThan(0)
  })

  it('stops everything when removed from the document', () => {
    const el = mount(lines)
    el.remove()
    expect(played.every((p) => p.state === 'cancelled' || JSON.stringify(p.keyframes).includes('scale'))).toBe(true)
    expect(played.filter((p) => JSON.stringify(p.keyframes).includes('translate')).every((p) => p.state === 'cancelled')).toBe(true)
    expect(observers.intersection).toHaveLength(0)
    expect(observers.resize).toHaveLength(0)
  })
})

describe('convey-body entrance', () => {
  const lines = [{ text: 'First line.' }, { text: 'Second line.' }, { text: 'Third line.', role: 'quote' as const }]

  function entrances(): Played[] {
    return played.filter((p) => JSON.stringify(p.keyframes).includes('translate'))
  }

  it('in a text block that does not scroll, holds each line until it reaches the viewport, then plays it', () => {
    const el = mount(lines)
    expect(entrances()).toHaveLength(3)
    expect(entrances().every((p) => p.state === 'paused')).toBe(true)

    const second = rows(el)[1]!
    entranceObserver().reveal(second)
    const states = entrances().map((p) => [(p.el as HTMLElement).textContent, p.state])
    expect(states).toEqual([
      ['First line.', 'paused'],
      ['Second line.', 'running'],
      ['Third line.', 'paused'],
    ])
  })

  it('never leaves a line faded through inline styles when the text does not scroll', () => {
    const el = mount(lines)
    for (const row of rows(el)) {
      expect(row.style.opacity).toBe('')
      expect(row.style.transform).toBe('')
    }
  })

  it('in a text block that does scroll, ties the entrance to scroll position instead', () => {
    geometry.scrollHeight = 400
    geometry.clientHeight = 80
    const el = mount(lines)
    expect(entrances()).toHaveLength(0)
    expect(observers.intersection).toHaveLength(0)
    for (const row of rows(el)) expect(row.style.opacity).not.toBe('')
  })

  it('drops a scroll-linked fade the moment the block stops scrolling (auto height), instead of leaving rows faded', () => {
    geometry.scrollHeight = 400
    geometry.clientHeight = 80
    const el = mount(lines)
    expect(rows(el).some((r) => r.style.opacity !== '')).toBe(true)

    geometry.scrollHeight = 80
    resizeAll()

    for (const row of rows(el)) {
      expect(row.style.opacity).toBe('')
      expect(row.style.transform).toBe('')
    }
    expect(entrances()).toHaveLength(3)
  })

  it('does not clip held lines while the text sits in the page flow, so the observer can see them arrive', () => {
    const el = mount(lines)
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('.viewport')!
    expect(viewport.dataset.entrance).toBe('flow')
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toMatch(/\.viewport\[data-entrance="flow"\]\s*\{[^}]*overflow-y:\s*visible/)

    geometry.scrollHeight = 400
    resizeAll()
    expect(viewport.dataset.entrance).toBe('scroll')
  })

  it('switches to scroll-linked when the block starts to scroll', () => {
    const el = mount(lines)
    expect(entrances()).toHaveLength(3)
    geometry.scrollHeight = 400
    resizeAll()
    expect(entrances().every((p) => p.state === 'cancelled')).toBe(true)
    expect(rows(el).some((r) => r.style.opacity !== '')).toBe(true)
  })
})
