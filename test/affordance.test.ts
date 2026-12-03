import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/affordance.js'
import { applyConveyAffordance, ConveyAffordance } from '../src/affordance.js'
import type { ConveyAffordanceElement } from '../src/affordance.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

interface Played {
  el: HTMLElement
  keyframes: Keyframe[]
  options: KeyframeAnimationOptions
  cancelled: boolean
  finish: () => void
}

/** Patches Element.animate (absent in jsdom) so every call is recorded, across all elements. */
function recordAnimate(): { played: Played[]; restore: () => void } {
  const played: Played[] = []
  const proto = HTMLElement.prototype as unknown as { animate?: unknown }
  const original = proto.animate
  proto.animate = function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const listeners: Array<() => void> = []
    const entry: Played = {
      el: this,
      keyframes,
      options,
      cancelled: false,
      finish: () => listeners.forEach((fn) => fn()),
    }
    played.push(entry)
    return {
      addEventListener: (type: string, fn: () => void) => {
        if (type === 'finish') listeners.push(fn)
      },
      cancel() {
        entry.cancelled = true
      },
      commitStyles() {},
    }
  }
  return {
    played,
    restore: () => {
      if (original === undefined) delete proto.animate
      else proto.animate = original
    },
  }
}

let rec: ReturnType<typeof recordAnimate>
beforeEach(() => {
  rec = recordAnimate()
})
afterEach(() => {
  rec.restore()
  ConveyMotionPolicy.clear('test')
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('applyConveyAffordance', () => {
  it('none plays nothing', () => {
    const el = document.createElement('div')
    const handle = applyConveyAffordance(el, ConveyAffordance.None)
    expect(rec.played).toHaveLength(0)
    expect(handle.played).toBe(false)
    handle.stop()
  })

  it('press-hint plays its press keyframes only after its delay, and reports that it played', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    const handle = applyConveyAffordance(el, ConveyAffordance.PressHint({ delay: 400, scale: 0.8 }))
    vi.advanceTimersByTime(399)
    expect(rec.played).toHaveLength(0)
    expect(handle.played).toBe(false)
    vi.advanceTimersByTime(1)
    expect(rec.played).toHaveLength(1)
    expect(rec.played[0]!.keyframes.map((k) => k.transform)).toEqual(['scale(1)', 'scale(0.8)', 'scale(1)'])
    expect(handle.played).toBe(true)
  })

  it('stop() before the delay means the hint never plays and never counts as taught', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    const handle = applyConveyAffordance(el, ConveyAffordance.PressHint({ delay: 400 }))
    handle.stop()
    vi.advanceTimersByTime(1000)
    expect(rec.played).toHaveLength(0)
    expect(handle.played).toBe(false)
  })

  it('swipe-hint translates along the chosen axis and returns', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    applyConveyAffordance(el, ConveyAffordance.SwipeHint({ delay: 100, directionPx: 30, horizontal: false }))
    vi.advanceTimersByTime(100)
    expect(rec.played[0]!.keyframes.map((k) => k.transform)).toEqual(['translateY(0px)', 'translateY(30px)', 'translateY(0px)'])
  })

  it('expand-hint scales up and back', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    applyConveyAffordance(el, ConveyAffordance.ExpandHint({ delay: 100, scale: 1.2 }))
    vi.advanceTimersByTime(100)
    expect(rec.played[0]!.keyframes.map((k) => k.transform)).toEqual(['scale(1)', 'scale(1.2)', 'scale(1)'])
  })

  it('a meaning the grammar lacks throws at the call site, not later from the timer', () => {
    const el = document.createElement('div')
    expect(() => applyConveyAffordance(el, ConveyAffordance.PressHint({ meaning: 'nope' }))).toThrow(/nope/)
  })

  it('under rest no hint moves, and the hint is not reported as played', () => {
    vi.useFakeTimers()
    ConveyMotionPolicy.set('test', 'rest')
    const el = document.createElement('div')
    const handle = applyConveyAffordance(el, ConveyAffordance.PressHint({ delay: 10 }))
    vi.advanceTimersByTime(100)
    expect(rec.played).toHaveLength(0)
    const drag = applyConveyAffordance(el, ConveyAffordance.DragHint())
    expect(rec.played).toHaveLength(0)
    expect(drag.played).toBe(false)
    handle.stop()
  })

  it('drag-hint loops while motion is full and stops once the policy leaves full', () => {
    const el = document.createElement('div')
    applyConveyAffordance(el, ConveyAffordance.DragHint({ amplitudePx: 6 }))
    expect(rec.played).toHaveLength(1)
    expect(rec.played[0]!.keyframes[1]!.transform).toBe('translateY(6px)')
    rec.played[0]!.finish()
    expect(rec.played).toHaveLength(2) // looped
    ConveyMotionPolicy.set('test', 'rest')
    rec.played[1]!.finish()
    expect(rec.played).toHaveLength(2) // did not loop again
  })

  it('drag-hint stops and cancels the running cycle once the element is touched', () => {
    const el = document.createElement('div')
    applyConveyAffordance(el, ConveyAffordance.DragHint())
    el.dispatchEvent(new Event('pointerdown'))
    expect(rec.played[0]!.cancelled).toBe(true)
    rec.played[0]!.finish()
    expect(rec.played).toHaveLength(1)
  })

  it('stop() cancels a running animation and ends a drag loop', () => {
    const el = document.createElement('div')
    const handle = applyConveyAffordance(el, ConveyAffordance.DragHint())
    handle.stop()
    expect(rec.played[0]!.cancelled).toBe(true)
    rec.played[0]!.finish()
    expect(rec.played).toHaveLength(1)
  })

  it("stop() leaves the element's own inline transform alone", () => {
    const el = document.createElement('div')
    el.style.transform = 'scale(2)'
    const handle = applyConveyAffordance(el, ConveyAffordance.None)
    handle.stop()
    expect(el.style.transform).toBe('scale(2)')
  })
})

describe('convey-affordance', () => {
  it('with no kind it applies nothing', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance><button>+</button></convey-affordance>'
    vi.advanceTimersByTime(5000)
    expect(rec.played).toHaveLength(0)
  })

  it('an unknown kind applies nothing rather than guessing', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance kind="press-hnit"><button>+</button></convey-affordance>'
    vi.advanceTimersByTime(5000)
    expect(rec.played).toHaveLength(0)
  })

  it('animates the first element child, never the display:contents wrapper', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance kind="press-hint" delay="10"><button>+</button></convey-affordance>'
    const host = document.querySelector('convey-affordance') as HTMLElement
    expect(host.style.display).toBe('contents')
    vi.advanceTimersByTime(10)
    expect(rec.played).toHaveLength(1)
    expect(rec.played[0]!.el).toBe(host.firstElementChild)
    expect(rec.played[0]!.el).not.toBe(host)
  })

  it('with no element child the wrapper is an inline-block box and moves itself', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance kind="press-hint" delay="10">+</convey-affordance>'
    const host = document.querySelector('convey-affordance') as HTMLElement
    expect(host.style.display).toBe('inline-block')
    vi.advanceTimersByTime(10)
    expect(rec.played[0]!.el).toBe(host)
  })

  it('re-applies with the new parameters when an attribute changes', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance kind="press-hint" delay="400"><button>+</button></convey-affordance>'
    const el = document.querySelector('convey-affordance') as ConveyAffordanceElement
    el.setAttribute('delay', '800')
    vi.advanceTimersByTime(400)
    expect(rec.played).toHaveLength(0) // the 400ms timer was replaced
    vi.advanceTimersByTime(400)
    expect(rec.played).toHaveLength(1)
  })

  it('a hint that already played is not replayed when the element is moved and reconnected', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="a"></div><div id="b"></div><convey-affordance kind="press-hint" delay="10"><button>+</button></convey-affordance>'
    const el = document.querySelector('convey-affordance') as ConveyAffordanceElement
    vi.advanceTimersByTime(10)
    expect(rec.played).toHaveLength(1)
    document.getElementById('b')!.appendChild(el)
    vi.advanceTimersByTime(1000)
    expect(rec.played).toHaveLength(1)
  })

  it('a hint that never played (removed before its delay) still runs when reconnected', () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<convey-affordance kind="press-hint" delay="100"><button>+</button></convey-affordance>'
    const el = document.querySelector('convey-affordance') as ConveyAffordanceElement
    el.remove()
    vi.advanceTimersByTime(1000)
    expect(rec.played).toHaveLength(0)
    document.body.appendChild(el)
    vi.advanceTimersByTime(100)
    expect(rec.played).toHaveLength(1)
  })

  it('stops its running animation on disconnect', () => {
    document.body.innerHTML = '<convey-affordance kind="drag-hint"><button>+</button></convey-affordance>'
    const el = document.querySelector('convey-affordance') as ConveyAffordanceElement
    expect(rec.played).toHaveLength(1)
    el.remove()
    expect(rec.played[0]!.cancelled).toBe(true)
  })
})

describe('conveyInert', () => {
  it('sets data-convey-inert with the reason', async () => {
    const { conveyInert } = await import('../src/affordance.js')
    const el = document.createElement('div')
    conveyInert(el, 'decorative divider')
    expect(el.dataset.conveyInert).toBe('decorative divider')
  })
})
