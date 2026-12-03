import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/kinetic/svo-scene.js'
import type { ConveySvoSceneElement } from '../src/kinetic/svo-scene.js'
import { parseSvoHeuristic } from '../src/kinetic/svo-scene.js'
import { loadConveyVerbData } from '../src/kinetic/verb.js'
import { loadConveyNounData } from '../src/kinetic/noun.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t6\tcatch up to and touch another that is fleeing',
  '00000002\t8\tfeel a strong sensation without moving toward anything',
  '00000003\t9\tfollow persistently like a hound',
  '00000004\t9\tpush off with the legs and rise into the air',
  '##LEM',
  'chase\t00000001',
  'love\t00000002',
  'dog\t00000003',
  'jump\t00000004',
  '##EXC',
  '##REF',
].join('\n')

const NOUN_BLOB = [
  '##SYN',
  '00000001\t18\t1\t0\tan animal that runs on four legs',
  '00000002\t18\t1\t0\tanother animal that runs on four legs',
  '00000003\t18\t1\t0\ta small domesticated feline',
  '##LEM',
  'cheetah\t00000001',
  'gazelle\t00000002',
  'cat\t00000003',
  '##EXC',
].join('\n')

beforeAll(async () => {
  await loadConveyVerbData(VERB_BLOB)
  await loadConveyNounData(NOUN_BLOB)
})

describe('parseSvoHeuristic', () => {
  it('returns null for fewer than 3 words', () => {
    expect(parseSvoHeuristic('cheetah chase')).toBeNull()
  })

  it('finds the classified verb and head-final subject/object', () => {
    expect(parseSvoHeuristic('The cheetah chased the gazelle')).toEqual({
      subject: 'cheetah',
      verb: 'chased',
      obj: 'gazelle',
    })
  })

  it('does not take a noun that is also a verb as the verb ("dog" has a verb sense)', () => {
    expect(parseSvoHeuristic('The dog chased the cat')).toEqual({ subject: 'dog', verb: 'chased', obj: 'cat' })
  })

  it('skips adjectives and the preposition phrase after the verb', () => {
    expect(parseSvoHeuristic('The quick brown fox jumps over the lazy dog')).toEqual({
      subject: 'fox',
      verb: 'jumps',
      obj: 'dog',
    })
  })

  it('strips leading/trailing punctuation from each token', () => {
    expect(parseSvoHeuristic('The cheetah chased the gazelle.')?.obj).toBe('gazelle')
  })

  it('ends a noun phrase at a comma', () => {
    expect(parseSvoHeuristic('The cheetah chased the gazelle, quickly')?.obj).toBe('gazelle')
  })

  it('is not fooled into taking a comma for the verb', () => {
    expect(parseSvoHeuristic('Hi, there')).toBeNull()
  })

  it('falls back to assuming the second word is the verb when nothing classifies', () => {
    expect(parseSvoHeuristic('big blue small fox')).toEqual({ subject: 'big', verb: 'blue', obj: 'fox' })
  })

  it('splits a bare three-word sentence', () => {
    expect(parseSvoHeuristic('cheetah chased gazelle')).toEqual({ subject: 'cheetah', verb: 'chased', obj: 'gazelle' })
  })
})

// ── The scene, against a controllable frame clock and layout ─────────────────────────────

const FRAME_MS = 1000 / 60

class FrameClock {
  #next = 1
  #queue = new Map<number, FrameRequestCallback>()
  #now = 0
  requests = 0

  request = (callback: FrameRequestCallback): number => {
    this.requests++
    const id = this.#next++
    this.#queue.set(id, callback)
    return id
  }
  cancel = (id: number): void => {
    this.#queue.delete(id)
  }
  /** Frame callbacks still scheduled. */
  get live(): number {
    return this.#queue.size
  }
  /** Runs every currently scheduled frame once, one frame-time later. */
  tick(frameMs = FRAME_MS): void {
    this.#now += frameMs
    const due = [...this.#queue.entries()]
    this.#queue.clear()
    for (const [, callback] of due) callback(this.#now)
  }
}

const observers = { intersection: [] as FakeIntersectionObserver[], resize: [] as FakeResizeObserver[] }

class FakeIntersectionObserver {
  constructor(public callback: IntersectionObserverCallback) {
    observers.intersection.push(this)
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    observers.intersection = observers.intersection.filter((o) => o !== this)
  }
  fire(isIntersecting: boolean): void {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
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

const layout = { box: 358, subject: 64, object: 52 }
let clock: FrameClock

function setVisible(visible: boolean): void {
  for (const observer of observers.intersection) (observer as FakeIntersectionObserver).fire(visible)
}

function xOf(el: Element): number {
  const match = /translate\((-?[\d.]+(?:e-?\d+)?)px/.exec((el as HTMLElement).style.transform)
  if (match === null) throw new Error(`no translate in "${(el as HTMLElement).style.transform}"`)
  return Number(match[1])
}

function mountScene(sentence = 'The cheetah chased the gazelle'): ConveySvoSceneElement {
  const el = document.createElement('convey-svo-scene') as ConveySvoSceneElement
  el.setAttribute('sentence', sentence)
  document.body.appendChild(el)
  return el
}

function stage(el: ConveySvoSceneElement): { subject: HTMLElement; object: HTMLElement } {
  const root = el.shadowRoot!
  return { subject: root.querySelector('.subject')!, object: root.querySelector('.object')! }
}

/** Ticks until the scene reports it has settled (bounded); returns frames used. */
function runToSettle(el: ConveySvoSceneElement, onFrame?: () => void): number {
  let settled = false
  el.addEventListener('convey-svo-settled', () => { settled = true })
  for (let frame = 1; frame <= 1500; frame++) {
    clock.tick()
    onFrame?.()
    if (settled) return frame
  }
  throw new Error('the scene never settled')
}

beforeEach(() => {
  clock = new FrameClock()
  observers.intersection = []
  observers.resize = []
  layout.box = 358
  layout.subject = 64
  layout.object = 52
  vi.stubGlobal('requestAnimationFrame', clock.request)
  vi.stubGlobal('cancelAnimationFrame', clock.cancel)
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement): number {
      if (this.classList.contains('box')) return layout.box
      if (this.classList.contains('subject')) return layout.subject
      if (this.classList.contains('object')) return layout.object
      return 0
    },
  })
})

afterEach(() => {
  document.body.replaceChildren()
  ConveyMotionPolicy.clear('test')
  vi.unstubAllGlobals()
  delete (HTMLElement.prototype as unknown as { offsetWidth?: number }).offsetWidth
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})

describe('convey-svo-scene structure', () => {
  it('renders a fallback convey-kinetic-sentence when the sentence cannot be split', () => {
    const el = mountScene('hi')
    expect(el.shadowRoot!.querySelector('convey-kinetic-sentence')).not.toBeNull()
  })

  it('renders subject/verb/object kinetic-text elements for a spatial verb', () => {
    const el = mountScene()
    const box = el.shadowRoot!.querySelector('.box')!
    expect(box.querySelector('.subject')!.getAttribute('text')).toBe('cheetah')
    expect(box.querySelector('.object')!.getAttribute('text')).toBe('gazelle')
    expect(box.querySelector('.verb')!.getAttribute('text')).toBe('chased')
  })

  it('falls back to kinetic-sentence for a non-spatial verb', () => {
    const el = mountScene('The cheetah loved the gazelle')
    expect(el.shadowRoot!.querySelector('convey-kinetic-sentence')).not.toBeNull()
  })

  it('splits "The dog chased the cat" with the real verb, not the noun "dog"', () => {
    const el = mountScene('The dog chased the cat')
    expect(el.shadowRoot!.querySelector('.subject')!.getAttribute('text')).toBe('dog')
    expect(el.shadowRoot!.querySelector('.verb')!.getAttribute('text')).toBe('chased')
    expect(el.shadowRoot!.querySelector('.object')!.getAttribute('text')).toBe('cat')
  })

  it('exposes the whole sentence once and hides the stage from assistive technology', () => {
    const el = mountScene('The cheetah chased the gazelle.')
    expect(el.shadowRoot!.querySelector('.sr')!.textContent).toBe('The cheetah chased the gazelle.')
    expect(el.shadowRoot!.querySelector('.box')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('sizes the stage to its container unless scene-width pins it', () => {
    const el = mountScene()
    const box = el.shadowRoot!.querySelector('.box') as HTMLElement
    expect(box.style.width).toBe('100%')
    el.setAttribute('scene-width', '500')
    expect(box.style.width).toBe('500px')
  })
})

describe('convey-svo-scene frame loop', () => {
  it('schedules nothing until it is on screen, then runs', () => {
    const el = mountScene()
    expect(clock.live).toBe(0)
    setVisible(true)
    expect(clock.live).toBe(1)
    expect(stage(el).subject.style.transform).not.toBe('')
  })

  it('re-rendering before the first frame leaves exactly one frame scheduled, not two', () => {
    const el = mountScene()
    setVisible(true)
    el.setAttribute('sentence', 'The gazelle chased the cheetah')
    el.setAttribute('sentence', 'The cheetah chased the gazelle')
    expect(clock.live).toBe(1)
  })

  it('connecting and disconnecting in the same tick leaves no frame behind', () => {
    const el = mountScene()
    setVisible(true)
    el.remove()
    expect(clock.live).toBe(0)
    const before = clock.requests
    clock.tick()
    expect(clock.requests).toBe(before)
  })

  it('leaves no frame scheduled after disconnecting mid-run, and a stale callback cannot restart it', () => {
    const el = mountScene()
    setVisible(true)
    clock.tick()
    clock.tick()
    expect(clock.live).toBe(1)
    el.remove()
    expect(clock.live).toBe(0)
  })

  it('stops scheduling frames once the impact has settled, and says so', () => {
    const el = mountScene()
    const detail = vi.fn()
    el.addEventListener('convey-svo-settled', (e) => detail((e as CustomEvent).detail))
    setVisible(true)
    const frames = runToSettle(el)
    expect(frames).toBeGreaterThan(5)
    expect(frames).toBeLessThan(600)
    expect(clock.live).toBe(0)
    const requests = clock.requests
    clock.tick()
    clock.tick()
    expect(clock.requests).toBe(requests)
    expect(detail).toHaveBeenCalledWith({ contact: true })
  })

  it('pauses while off screen and resumes where it left off', () => {
    const el = mountScene()
    setVisible(true)
    clock.tick()
    clock.tick()
    const x = xOf(stage(el).subject)
    setVisible(false)
    expect(clock.live).toBe(0)
    clock.tick()
    expect(xOf(stage(el).subject)).toBe(x)
    setVisible(true)
    expect(clock.live).toBe(1)
    clock.tick()
    clock.tick()
    expect(xOf(stage(el).subject)).toBeGreaterThan(x)
  })

  it('pauses while the tab is hidden', () => {
    const el = mountScene()
    setVisible(true)
    clock.tick()
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock.live).toBe(0)
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(clock.live).toBe(1)
    el.remove()
  })

  it('a long stall does not teleport the subject (the timestep is clamped)', () => {
    const el = mountScene()
    setVisible(true)
    clock.tick()
    clock.tick()
    const before = xOf(stage(el).subject)
    clock.tick(5000)
    expect(xOf(stage(el).subject) - before).toBeLessThan(60)
  })

  it('replay() runs the scene again from the start', () => {
    const el = mountScene()
    setVisible(true)
    runToSettle(el)
    const settled = vi.fn()
    el.addEventListener('convey-svo-settled', settled)
    el.replay()
    expect(clock.live).toBe(1)
    expect(xOf(stage(el).subject)).toBe(8)
    for (let i = 0; i < 1500 && settled.mock.calls.length === 0; i++) clock.tick()
    expect(settled).toHaveBeenCalledTimes(1)
  })
})

describe('convey-svo-scene geometry', () => {
  function assertOnStage(el: ConveySvoSceneElement): void {
    const { subject, object } = stage(el)
    expect(xOf(subject)).toBeGreaterThanOrEqual(0)
    expect(xOf(subject) + layout.subject).toBeLessThanOrEqual(layout.box)
    expect(xOf(object) + layout.object).toBeLessThanOrEqual(layout.box)
  }

  it('keeps subject and object inside a 358px stage for the whole run, and the collision lands on stage', () => {
    const el = mountScene()
    setVisible(true)
    runToSettle(el, () => assertOnStage(el))
    const { subject, object } = stage(el)
    // Contact: the subject's right edge meets the object's left edge.
    expect(xOf(subject) + layout.subject).toBeCloseTo(xOf(object), 0)
    expect(xOf(object) + layout.object).toBeLessThanOrEqual(358)
  })

  it('places the object against the far edge of a wide stage instead of at a fixed pixel offset', () => {
    layout.box = 1200
    const el = mountScene()
    setVisible(true)
    runToSettle(el, () => assertOnStage(el))
    expect(xOf(stage(el).object)).toBeCloseTo(1200 - 52 - 8, 0)
  })

  it('keeps the object on stage when the stage is narrower than a default width', () => {
    layout.box = 220
    const el = mountScene()
    setVisible(true)
    runToSettle(el, () => assertOnStage(el))
    expect(xOf(stage(el).object) + layout.object).toBeLessThanOrEqual(220)
  })

  it('re-lays out the settled scene when the stage resizes', () => {
    const el = mountScene()
    setVisible(true)
    runToSettle(el)
    layout.box = 300
    for (const observer of observers.resize) observer.callback([], observer as unknown as ResizeObserver)
    expect(xOf(stage(el).object)).toBeCloseTo(300 - 52 - 8, 0)
    assertOnStage(el)
  })

  it('stops observing sizes when disconnected', () => {
    const el = mountScene()
    expect(observers.resize.length).toBeGreaterThan(0)
    el.remove()
    expect(observers.resize).toHaveLength(0)
    expect(observers.intersection).toHaveLength(0)
  })
})

describe('convey-svo-scene reduced motion', () => {
  it('draws the final composition without running a frame, and reports it settled', () => {
    ConveyMotionPolicy.set('test', 'rest')
    const el = document.createElement('convey-svo-scene') as ConveySvoSceneElement
    el.setAttribute('sentence', 'The cheetah chased the gazelle')
    const settled = vi.fn()
    el.addEventListener('convey-svo-settled', settled)
    document.body.appendChild(el)
    setVisible(true)
    expect(clock.live).toBe(0)
    expect(clock.requests).toBe(0)
    const { subject, object } = stage(el)
    expect(settled).toHaveBeenCalledTimes(1)
    expect(xOf(object)).toBeCloseTo(358 - 52 - 8, 0)
    expect(xOf(subject) + layout.subject).toBeCloseTo(xOf(object), 0)
  })

  it('honours motion="off" the same way', () => {
    const el = document.createElement('convey-svo-scene') as ConveySvoSceneElement
    el.setAttribute('sentence', 'The cheetah chased the gazelle')
    el.setAttribute('motion', 'off')
    document.body.appendChild(el)
    setVisible(true)
    expect(clock.requests).toBe(0)
    for (const part of el.shadowRoot!.querySelectorAll('.subject, .object, .verb')) {
      expect(part.getAttribute('motion')).toBe('off')
    }
  })

  it('stops a running scene and settles it when the rest policy arrives', () => {
    const el = mountScene()
    setVisible(true)
    clock.tick()
    ConveyMotionPolicy.set('test', 'rest')
    expect(clock.live).toBe(0)
    const { subject, object } = stage(el)
    expect(xOf(subject) + layout.subject).toBeCloseTo(xOf(object), 0)
  })
})
