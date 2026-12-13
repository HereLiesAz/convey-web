import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/tell.js'
import { ConveyPracticeRegistry } from '../src/practice.js'
import type { ConveyTellElement } from '../src/tell.js'

// The Tell against a real engine: the ghost finger and the lean play on the tell spec, shorten with
// practice, follow the writing direction and stop after enough uses.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.dir = ''
})

function mount(attrs = '', dir = ''): ConveyTellElement {
  document.body.innerHTML = `<div ${dir ? `dir="${dir}"` : ''}><convey-tell ${attrs} style="display:block;width:300px"><div style="height:60px">Groceries</div></convey-tell></div>`
  return document.querySelector('convey-tell') as ConveyTellElement
}

const dotOf = (el: ConveyTellElement) => el.shadowRoot!.querySelector('.dot') as HTMLElement
const leanOf = (el: ConveyTellElement) => el.shadowRoot!.querySelector('.lean') as HTMLElement
const pulseOf = (el: ConveyTellElement) => dotOf(el).getAnimations()[0]

/** Pins `anim` at `progress` of its duration and returns the dot's centre x and the content's lean x. */
function sampleAt(el: ConveyTellElement, progress: number): { dotX: number; lean: number; alpha: number } {
  const dot = pulseOf(el)!
  const lean = leanOf(el).getAnimations()[0]!
  for (const a of [dot, lean]) {
    // Pin to the keyframes' own scale: the spec's easing would shape the progress.
    a.effect!.updateTiming({ easing: 'linear' })
    a.pause()
    a.currentTime = progress * (a.effect!.getTiming().duration as number)
  }
  const host = el.getBoundingClientRect()
  const d = dotOf(el).getBoundingClientRect()
  const l = getComputedStyle(leanOf(el)).translate
  return {
    dotX: d.left + d.width / 2 - host.left,
    lean: l === 'none' ? 0 : Number.parseFloat(l),
    alpha: Number.parseFloat(getComputedStyle(dotOf(el)).opacity),
  }
}

describe('the pulse', () => {
  it('plays on the tell spec (1400 ms) the first time, with the finger and the lean on one easing', async () => {
    const el = mount('practice-key="a"')
    await sleep(50)
    expect(el.teaching).toBe(true)
    const dot = pulseOf(el)!
    const lean = leanOf(el).getAnimations()[0]!
    expect(dot.effect!.getTiming().duration).toBe(1400)
    expect(lean.effect!.getTiming().duration).toBe(1400)
    expect(dot.effect!.getTiming().easing).toBe(lean.effect!.getTiming().easing)
    expect(el.getAttribute('aria-description')).toBeNull()
  })

  it('the finger grows, drags two thirds of the way and fades out; the content leans toward it and returns', async () => {
    const el = mount('practice-key="b"')
    await sleep(50)
    const start = sampleAt(el, 0)
    expect(start.alpha).toBe(0)
    const dragging = sampleAt(el, 0.6)
    expect(dragging.alpha).toBeCloseTo(1, 1)
    expect(dragging.dotX).toBeGreaterThan(start.dotX)
    expect(dragging.lean).toBeGreaterThan(0)
    expect(dragging.lean).toBeLessThanOrEqual(26)
    const end = sampleAt(el, 1)
    expect(end.alpha).toBeLessThan(0.05)
    expect(Math.abs(end.lean)).toBeLessThan(0.5)
  })

  it('goes toward the start edge in a right-to-left page, and down for swipe-down', async () => {
    const el = mount('practice-key="c"', 'rtl')
    await sleep(50)
    const rtl = sampleAt(el, 0.6)
    expect(rtl.lean).toBeLessThan(0)
    const host = el.getBoundingClientRect()
    expect(rtl.dotX).toBeLessThan(host.width / 2)
    const down = mount('practice-key="d" gesture="swipe-down"')
    await sleep(50)
    const lean = leanOf(down).getAnimations()[0]!
    lean.pause()
    lean.currentTime = 0.6 * 1400
    const t = getComputedStyle(leanOf(down)).translate.split(' ')
    expect(Number.parseFloat(t[0]!)).toBeCloseTo(0)
    expect(Number.parseFloat(t[1]!)).toBeGreaterThan(0)
  })

  it('plays twice (repeat-count) and then stops', async () => {
    const el = mount('practice-key="e" repeat-count="2"')
    await sleep(50)
    let starts = 0
    const seen = new Set<Animation>()
    const end = performance.now() + 3500
    while (performance.now() < end) {
      for (const a of dotOf(el).getAnimations()) {
        if (!seen.has(a)) {
          seen.add(a)
          starts++
        }
      }
      await sleep(30)
    }
    expect(starts).toBe(2)
    expect(dotOf(el).getAnimations()).toHaveLength(0)
  })
})

describe('practice', () => {
  it('each recorded use shortens it (1400, then 1050 after a pause, then 787) and the third silences it', async () => {
    const el = mount('practice-key="f"')
    el.registry = new ConveyPracticeRegistry()
    await sleep(50)
    expect(pulseOf(el)!.effect!.getTiming().duration).toBe(1400)
    el.used()
    // After a real use the result gets a moment to be seen (900 ms) before teaching again.
    expect(pulseOf(el)).toBeUndefined()
    await sleep(1000)
    expect(pulseOf(el)!.effect!.getTiming().duration).toBe(1050)
    el.used()
    await sleep(1000)
    expect(pulseOf(el)!.effect!.getTiming().duration).toBe(787)
    el.used()
    await sleep(1200)
    expect(pulseOf(el)).toBeUndefined()
    expect(el.teaching).toBe(false)
  })

  it('stays silent when the count is already past silence-after (a seeded registry)', async () => {
    const registry = new ConveyPracticeRegistry()
    registry.seed('g', 3)
    document.body.innerHTML = '<convey-tell practice-key="g"><div style="height:40px">x</div></convey-tell>'
    const el = document.querySelector('convey-tell') as ConveyTellElement
    el.registry = registry
    await sleep(100)
    expect(el.teaching).toBe(false)
    expect(pulseOf(el)).toBeUndefined()
  })

  it('does not teach a blocked gesture, and says why instead', async () => {
    const el = mount(`practice-key="h" state="blocked" labels='{"rest":"Swipe to archive","blocked":"Nothing to archive"}'`)
    await sleep(900)
    expect(pulseOf(el)).toBeUndefined()
    expect(el.getAttribute('aria-description')).toBe('Nothing to archive')
    expect(getComputedStyle(el).translate).toBe('10px')
  })

  it('a refused gesture shakes and is announced', async () => {
    const el = mount(`practice-key="i" state="blocked" labels='{"refused":"Already archived"}'`)
    el.state = 'refused'
    expect(el.getAnimations().some((a) => (a.effect as KeyframeEffect).composite === 'add')).toBe(true)
    expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('Already archived')
  })
})
