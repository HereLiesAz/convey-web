import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import { applyStateMotion } from '../src/state-motion.js'
import { ConveyStatefulElement } from '../src/stateful.js'
import '../src/input-message.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

// The state engine against a real layout and real animations: the lean, the squeeze, the shake,
// the overshoot, the yield fill and the focus ring, on the grammar's meanings.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

class Box extends ConveyStatefulElement {
  static get stylesheet(): string {
    return ':host { width: 120px; height: 40px; border-radius: 20px; }'
  }
}
customElements.define('box-stateful', Box)

// A host that is not focusable itself: its only focus is a button inside its shadow root (the field,
// stepper, hold and every overlay's case).
class Inner extends ConveyStatefulElement {
  static get bodyTemplate(): string {
    return '<button part="inner" type="button">Go</button><button part="other" type="button">More</button>'
  }
  static get stylesheet(): string {
    return ':host { width: 160px; height: 40px; border-radius: 20px; }'
  }
}
customElements.define('inner-stateful', Inner)

afterEach(() => {
  document.body.innerHTML = ''
})

function plain(): HTMLElement {
  const el = document.createElement('div')
  el.style.cssText = 'width:100px;height:40px'
  document.body.append(el)
  return el
}

const scaleOf = (el: Element): number => {
  const s = getComputedStyle(el).scale
  return s === 'none' ? 1 : Number.parseFloat(s)
}
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}

describe('the lean', () => {
  it('a blocked element leans 10px toward the inline end on morph, and comes home', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('blocked')
    expect(el.getAnimations().length).toBeGreaterThan(0)
    await sleep(900)
    expect(translateX(el)).toBeCloseTo(10, 1)
    motion.update('rest')
    await sleep(900)
    expect(translateX(el)).toBe(0)
    expect(el.style.translate).toBe('')
  })

  it('leans the other way in a right-to-left page', async () => {
    document.body.dir = 'rtl'
    const el = plain()
    const motion = applyStateMotion(el, 'blocked')
    await sleep(900)
    expect(translateX(el)).toBeCloseTo(-10, 1)
    motion.destroy()
    document.body.dir = ''
  })

  it('an interrupted lean retargets from where it is drawn, not from its start', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('blocked')
    await sleep(60)
    const mid = translateX(el)
    expect(mid).toBeGreaterThan(0)
    motion.update('rest')
    const first = el.getAnimations()[0]!
    const frames = (first.effect as KeyframeEffect).getKeyframes()
    expect(Number.parseFloat(String(frames[0]!.translate))).toBeGreaterThan(0)
    motion.destroy()
  })
})

describe('the squeeze, the overshoot and the compress', () => {
  it('a pressed element squeezes to 96% and returns to 1', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('pressed')
    await sleep(900)
    expect(scaleOf(el)).toBeCloseTo(0.96, 2)
    motion.update('rest')
    await sleep(900)
    expect(scaleOf(el)).toBe(1)
  })

  it('a settled element overshoots past 1 once, then rests at exactly 1', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('settled')
    let peak = 1
    const end = performance.now() + 1500
    while (performance.now() < end) {
      peak = Math.max(peak, scaleOf(el))
      await frame()
    }
    await motion.finished()
    expect(peak).toBeGreaterThan(1.02)
    expect(peak).toBeLessThan(1.2)
    expect(scaleOf(el)).toBe(1)
    expect(el.style.scale).toBe('')
    expect(el.getAnimations()).toHaveLength(0)
  })

  it('a yielding element compresses to 97% in 150ms', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('yielding')
    await sleep(250)
    expect(scaleOf(el)).toBeCloseTo(0.97, 2)
    motion.update('rest')
    await sleep(900)
    expect(scaleOf(el)).toBe(1)
  })
})

describe('the refuse shake', () => {
  it('plays once over the refuse duration, additive, and leaves the element where it was', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'blocked')
    await sleep(900)
    motion.update('refused')
    const shake = el.getAnimations().find((a) => (a.effect as KeyframeEffect).composite === 'add')
    expect(shake).toBeDefined()
    const timing = shake!.effect!.getTiming()
    expect(timing.duration).toBe(260)
    expect(timing.iterations).toBe(1)
    const offsets = (shake!.effect as KeyframeEffect).getKeyframes().map((k) => k.offset)
    expect(offsets).toEqual([0, 0.2, 0.5, 0.75, 1])
    // Mid-shake (35%: between the left and the right extreme) the element is displaced from rest.
    shake!.pause()
    shake!.currentTime = 52
    const atLeft = translateX(el)
    shake!.currentTime = 130
    const atRight = translateX(el)
    expect(atRight).toBeGreaterThan(atLeft)
    shake!.play()
    await motion.finished()
    expect(el.getAnimations().filter((a) => (a.effect as KeyframeEffect).composite === 'add')).toHaveLength(0)
    motion.destroy()
  })

  it('leaving refused early cancels the shake', async () => {
    const el = plain()
    const motion = applyStateMotion(el, 'rest')
    motion.update('refused')
    expect(el.getAnimations().some((a) => (a.effect as KeyframeEffect).composite === 'add')).toBe(true)
    motion.update('rest')
    expect(el.getAnimations().some((a) => (a.effect as KeyframeEffect).composite === 'add')).toBe(false)
  })

  it('a snap refuse grammar plays nothing', async () => {
    const { buildConveyGrammar } = await import('../src/grammar.js')
    const el = plain()
    const motion = applyStateMotion(el, 'rest', { grammar: buildConveyGrammar((b) => b.meaning('refuse', 't', { kind: 'snap' })) })
    motion.update('refused')
    expect(el.getAnimations().some((a) => (a.effect as KeyframeEffect).composite === 'add')).toBe(false)
  })
})

describe('the yield fill', () => {
  function withFill(): { host: HTMLElement; fill: HTMLElement } {
    const host = document.createElement('div')
    host.style.cssText = 'position:relative;width:200px;height:40px;overflow:hidden;color:#fff'
    const fill = document.createElement('div')
    fill.style.cssText = 'position:absolute;top:0;bottom:0;inset-inline-end:0;width:0'
    host.append(fill)
    document.body.append(host)
    return { host, fill }
  }

  it('fills in place from the trailing edge while yielding, on a loop, and recedes at rest', async () => {
    const { host, fill } = withFill()
    const motion = applyStateMotion(host, 'rest', { fill })
    motion.update('yielding')
    const loop = fill.getAnimations().find((a) => a.effect!.getTiming().iterations === Infinity)
    expect(loop).toBeDefined()
    expect(loop!.effect!.getTiming().duration).toBe(550) // half of the 1100 ms yield period
    expect(loop!.effect!.getTiming().direction).toBe('alternate')
    await sleep(300)
    const w = fill.getBoundingClientRect().width
    expect(w).toBeGreaterThan(0)
    expect(fill.getBoundingClientRect().right).toBeCloseTo(host.getBoundingClientRect().right, 0)
    expect(getComputedStyle(fill).backgroundColor).toMatch(/0\.25/)
    motion.update('rest')
    await sleep(400)
    expect(fill.getBoundingClientRect().width).toBe(0)
    expect(fill.getAnimations()).toHaveLength(0)
  })

  it('economy lets it fill once, then rests at half opacity full width', async () => {
    ConveyMotionPolicy.set('test', 'economy')
    try {
      const { host, fill } = withFill()
      const motion = applyStateMotion(host, 'yielding', { fill })
      await sleep(900)
      expect(fill.getAnimations().filter((a) => a.effect!.getTiming().iterations === Infinity || a.playState === 'running')).toHaveLength(0)
      expect(fill.style.width).toBe('100%')
      expect(fill.style.opacity).toBe('0.5')
      motion.destroy()
    } finally {
      ConveyMotionPolicy.clear('test')
    }
  })
})

describe('the stateful base, in a real engine', () => {
  const make = (attrs = ''): Box => {
    document.body.innerHTML = `<convey-system><box-stateful tabindex="0" style="border-radius:20px" ${attrs}>Send</box-stateful></convey-system>`
    return document.querySelector('box-stateful') as Box
  }

  it('shows the focus ring for keyboard focus and hides it on blur', async () => {
    const el = make()
    const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement
    expect(getComputedStyle(ring).opacity).toBe('0')
    await userEvent.tab()
    expect(document.activeElement).toBe(el)
    await sleep(900)
    expect(getComputedStyle(ring).opacity).toBe('1')
    expect(ring.getBoundingClientRect().width).toBeCloseTo(el.getBoundingClientRect().width, 0)
    el.blur()
    await sleep(900)
    expect(getComputedStyle(ring).opacity).toBe('0')
  })

  it('does not show the ring for a mouse press that focuses it', async () => {
    const el = make()
    const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement
    await userEvent.click(el)
    await sleep(900)
    expect(getComputedStyle(ring).opacity).toBe('0')
  })

  describe('a host whose only focus is inside its shadow root', () => {
    const makeInner = (): { el: Inner; ring: HTMLElement; inner: HTMLElement; other: HTMLElement } => {
      document.body.innerHTML = '<convey-system><inner-stateful></inner-stateful></convey-system>'
      const el = document.querySelector('inner-stateful') as Inner
      const root = el.shadowRoot!
      return {
        el,
        ring: root.querySelector('.ring') as HTMLElement,
        inner: root.querySelector('[part="inner"]') as HTMLElement,
        other: root.querySelector('[part="other"]') as HTMLElement,
      }
    }
    const opacity = (ring: HTMLElement) => Number.parseFloat(getComputedStyle(ring).opacity)

    it('shows the ring for keyboard focus on the inner control and hides it on blur', async () => {
      const { el, ring, inner } = makeInner()
      expect(el.matches(':focus-visible')).toBe(false)
      await userEvent.tab()
      expect(el.shadowRoot!.activeElement).toBe(inner)
      // The host itself is never :focus-visible here: that is the bug the ring used to have.
      expect(el.matches(':focus-visible')).toBe(false)
      await vi.waitFor(() => expect(opacity(ring)).toBe(1), { timeout: 3000, interval: 50 })
      expect(ring.getBoundingClientRect().width).toBeCloseTo(el.getBoundingClientRect().width, 0)
      inner.blur()
      await vi.waitFor(() => expect(opacity(ring)).toBe(0), { timeout: 3000, interval: 50 })
    })

    it('keeps the ring while focus moves between two inner controls', async () => {
      const { el, ring, other } = makeInner()
      await userEvent.tab()
      await vi.waitFor(() => expect(opacity(ring)).toBe(1), { timeout: 3000, interval: 50 })
      await userEvent.tab()
      expect(el.shadowRoot!.activeElement).toBe(other)
      await frame()
      await frame()
      expect(opacity(ring)).toBe(1)
    })

    it('does not show it for a mouse press that focuses the inner button', async () => {
      const { ring, inner } = makeInner()
      await userEvent.click(inner)
      await sleep(400)
      expect(opacity(ring)).toBe(0)
    })
  })

  it('squeezes while the pointer is down and releases on up', async () => {
    const el = make()
    el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))
    await sleep(900)
    expect(scaleOf(el)).toBeCloseTo(0.96, 2)
    window.dispatchEvent(new PointerEvent('pointerup'))
    await sleep(900)
    expect(scaleOf(el)).toBe(1)
  })

  it('a blocked element does not squeeze under a press (it refuses instead)', async () => {
    const el = make('state="blocked"')
    await sleep(900)
    el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))
    await sleep(300)
    expect(scaleOf(el)).toBe(1)
    window.dispatchEvent(new PointerEvent('pointerup'))
  })

  it('leans while blocked, with the focus ring inside its bounds and the yield fill clipped to its shape', async () => {
    const el = make('state="blocked"')
    await sleep(900)
    expect(translateX(el)).toBeCloseTo(10, 1)
    el.state = 'yielding'
    await sleep(300)
    const fillbox = el.shadowRoot!.querySelector('.fillbox') as HTMLElement
    expect(getComputedStyle(fillbox).overflow).toBe('hidden')
    expect(getComputedStyle(fillbox).borderRadius).toBe('20px')
    expect(el.shadowRoot!.querySelector('.fill')!.getBoundingClientRect().width).toBeGreaterThan(0)
    expect(el.getAttribute('aria-busy')).toBe('true')
  })
})

describe('<convey-input-message> in a real engine', () => {
  it('unfolds to its natural height on reveal and folds to nothing', async () => {
    document.body.innerHTML = '<convey-input-message style="width:240px"></convey-input-message>'
    const el = document.querySelector('convey-input-message') as HTMLElement & { text: string | null }
    expect(el.getBoundingClientRect().height).toBe(0)
    el.text = 'Needs an @.'
    expect(el.shadowRoot!.querySelector('.box')!.getAnimations().length).toBeGreaterThan(0)
    await sleep(1200)
    expect(el.getBoundingClientRect().height).toBe(28) // 20px line + 8px top padding
    const line = el.shadowRoot!.querySelector('.line') as HTMLElement
    expect(getComputedStyle(line).fontWeight).toBe('700')
    expect(getComputedStyle(line).fontSize).toBe('14px')
    el.text = null
    await sleep(1200)
    expect(el.getBoundingClientRect().height).toBe(0)
    expect(line.textContent).toBe('')
  })
})
