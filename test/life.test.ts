import { afterEach, describe, expect, it } from 'vitest'
import { applyConveyLife, ConveyLife, triggerConveyLifeBurst } from '../src/life.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

interface Played {
  keyframes: Keyframe[]
  options: KeyframeAnimationOptions
  cancelled: boolean
}

function recordAnimate(el: HTMLElement): Played[] {
  const played: Played[] = []
  ;(el as unknown as { animate: unknown }).animate = (keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    const entry: Played = { keyframes, options, cancelled: false }
    played.push(entry)
    return {
      addEventListener() {},
      cancel() {
        entry.cancelled = true
      },
      commitStyles() {},
    }
  }
  return played
}

afterEach(() => ConveyMotionPolicy.clear('test'))

describe('applyConveyLife', () => {
  it('None and enabled:false play nothing', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    applyConveyLife(el, ConveyLife.None).stop()
    applyConveyLife(el, ConveyLife.Breathe(), { enabled: false }).stop()
    expect(played).toHaveLength(0)
  })

  it('breathe plays an endless linear loop over its period, with no held fill', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    applyConveyLife(el, ConveyLife.Breathe({ period: 1000 }))
    expect(played).toHaveLength(1)
    expect(played[0]!.options).toMatchObject({ duration: 1000, iterations: Infinity, easing: 'linear' })
    expect(played[0]!.options.fill).toBeUndefined()
    expect(played[0]!.keyframes[0]).toHaveProperty('transform')
    expect(played[0]!.keyframes[0]).toHaveProperty('opacity')
  })

  it('twinkle animates opacity only; wobble animates rotation', () => {
    const t = document.createElement('div')
    const w = document.createElement('div')
    const tp = recordAnimate(t)
    const wp = recordAnimate(w)
    applyConveyLife(t, ConveyLife.Twinkle())
    applyConveyLife(w, ConveyLife.Wobble())
    expect(Object.keys(tp[0]!.keyframes[0]!)).toEqual(['opacity'])
    expect(String(wp[0]!.keyframes[0]!.transform)).toMatch(/rotate\(/)
  })

  it('phaseOffsetMs becomes a fractional iterationStart, wrapping negative offsets', () => {
    const a = document.createElement('div')
    const b = document.createElement('div')
    const ap = recordAnimate(a)
    const bp = recordAnimate(b)
    applyConveyLife(a, ConveyLife.Breathe({ period: 1000 }), { phaseOffsetMs: 250 })
    applyConveyLife(b, ConveyLife.Breathe({ period: 1000 }), { phaseOffsetMs: -250 })
    expect(ap[0]!.options.iterationStart).toBeCloseTo(0.25)
    expect(bp[0]!.options.iterationStart).toBeCloseTo(0.75)
  })

  it('stop() cancels the loop', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    applyConveyLife(el, ConveyLife.Breathe()).stop()
    expect(played[0]!.cancelled).toBe(true)
  })

  it('under rest the loop never starts; it starts if the level rises, and stops again when it falls', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    ConveyMotionPolicy.set('test', 'rest')
    const handle = applyConveyLife(el, ConveyLife.Breathe())
    expect(played).toHaveLength(0)

    ConveyMotionPolicy.clear('test')
    expect(played).toHaveLength(1)

    ConveyMotionPolicy.set('test', 'rest')
    expect(played[0]!.cancelled).toBe(true)
    handle.stop()
  })

  it('under economy the endless loop plays a single halved cycle', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    ConveyMotionPolicy.set('test', 'economy')
    applyConveyLife(el, ConveyLife.Breathe({ period: 1000 }))
    expect(played[0]!.options).toMatchObject({ iterations: 1, duration: 500 })
  })

  it('a stopped loop does not restart when the policy changes', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    applyConveyLife(el, ConveyLife.Breathe()).stop()
    ConveyMotionPolicy.set('test', 'economy')
    ConveyMotionPolicy.clear('test')
    expect(played).toHaveLength(1)
  })
})

describe('triggerConveyLifeBurst', () => {
  it('plays a three-keyframe transient (no fill) peaking at the requested scale', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    triggerConveyLifeBurst(el, { peakScale: 1.5 })
    expect(played).toHaveLength(1)
    expect(played[0]!.keyframes.map((k) => k.transform)).toEqual(['scale(1)', 'scale(1.5)', 'scale(1)'])
    expect(played[0]!.options.fill).toBeUndefined()
  })

  it('is skipped under rest and leaves the element untouched', () => {
    const el = document.createElement('div')
    const played = recordAnimate(el)
    ConveyMotionPolicy.set('test', 'rest')
    triggerConveyLifeBurst(el)
    expect(played).toHaveLength(0)
    expect(el.style.transform).toBe('')
  })

  it('an undeclared meaning fails at the call site', () => {
    const el = document.createElement('div')
    expect(() => triggerConveyLifeBurst(el, { meaning: 'nope' })).toThrow(/nope/)
  })
})
