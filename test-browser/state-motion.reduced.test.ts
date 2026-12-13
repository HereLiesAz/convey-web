import { afterEach, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import { applyInputYieldPulse, applyStateMotion } from '../src/state-motion.js'
import { ConveyStatefulElement } from '../src/stateful.js'
import '../src/input-message.js'
import '../src/state-host.js'
import { ConveyGrammar } from '../src/grammar.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyStateHostElement } from '../src/state-host.js'

// With `prefers-reduced-motion: reduce` every change still lands and nothing plays: the same
// contract as <convey-yield> and the reversal code (ConveyMotionPolicy 'rest').

class Reduced extends ConveyStatefulElement {}
customElements.define('reduced-stateful', Reduced)

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const scaleOf = (el: Element): number => {
  const s = getComputedStyle(el).scale
  return s === 'none' ? 1 : Number.parseFloat(s)
}
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}

afterEach(() => {
  document.body.innerHTML = ''
})

function plain(): HTMLElement {
  const el = document.createElement('div')
  el.style.cssText = 'width:100px;height:40px;position:relative'
  document.body.append(el)
  return el
}

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

it('a blocked element still leans, at once, with no animation', () => {
  const el = plain()
  const motion = applyStateMotion(el, 'rest')
  motion.update('blocked')
  expect(el.getAnimations()).toHaveLength(0)
  expect(translateX(el)).toBe(10)
  motion.update('rest')
  expect(translateX(el)).toBe(0)
})

it('pressed and yielding still change scale at once, with no animation', () => {
  const el = plain()
  const motion = applyStateMotion(el, 'rest')
  motion.update('pressed')
  expect(scaleOf(el)).toBeCloseTo(0.96)
  motion.update('yielding')
  expect(scaleOf(el)).toBeCloseTo(0.97)
  expect(el.getAnimations()).toHaveLength(0)
})

it('refused does not shake and settled does not overshoot', async () => {
  const el = plain()
  const motion = applyStateMotion(el, 'rest')
  motion.update('refused')
  expect(el.getAnimations()).toHaveLength(0)
  expect(translateX(el)).toBe(0)
  motion.update('settled')
  expect(scaleOf(el)).toBe(1)
  await motion.finished()
  expect(el.getAnimations()).toHaveLength(0)
  expect(scaleOf(el)).toBe(1)
})

it('a yielding fill does not loop: it rests at half opacity, full width', () => {
  const host = plain()
  const fill = document.createElement('div')
  fill.style.cssText = 'position:absolute;top:0;bottom:0;inset-inline-end:0;width:0'
  host.append(fill)
  const motion = applyStateMotion(host, 'yielding', { fill })
  expect(fill.getAnimations()).toHaveLength(0)
  expect(fill.style.width).toBe('100%')
  expect(fill.style.opacity).toBe('0.5')
  motion.update('rest')
  expect(fill.style.width).toBe('0px')
  expect(fill.style.opacity).toBe('')
})

it('the in-place pulse never pulses', () => {
  const el = plain()
  applyInputYieldPulse(el, true, ConveyGrammar.Default)
  expect(el.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(el).opacity).toBe('1')
})

it('the stateful base lands each state without moving, and still says why', async () => {
  document.body.innerHTML = `<convey-system><reduced-stateful tabindex="0" state="blocked" labels='{"blocked":"Needs a recipient"}'>x</reduced-stateful></convey-system>`
  const el = document.querySelector('reduced-stateful') as Reduced
  expect(el.getAnimations()).toHaveLength(0)
  expect(translateX(el)).toBe(10)
  el.state = 'refused'
  expect(el.getAnimations()).toHaveLength(0)
  expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('Needs a recipient')
  el.focus()
  await sleep(50)
  const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement
  expect(ring.getAnimations()).toHaveLength(0)
})

it('<convey-input-message> appears and disappears without moving, with the same words', async () => {
  document.body.innerHTML = '<convey-input-message style="width:240px"></convey-input-message>'
  const el = document.querySelector('convey-input-message') as HTMLElement & { text: string | null }
  el.text = 'Locked.'
  const box = el.shadowRoot!.querySelector('.box') as HTMLElement
  expect(box.getAnimations()).toHaveLength(0)
  expect(el.getBoundingClientRect().height).toBe(28)
  expect(el.shadowRoot!.querySelector('.line')!.textContent).toBe('Locked.')
  el.text = null
  expect(el.getBoundingClientRect().height).toBe(0)
  await sleep(0)
  expect(el.shadowRoot!.querySelector('.line')!.textContent).toBe('')
})

it('<convey-state-host> lands on each state\'s size and shape at once', () => {
  document.body.innerHTML = `
    <convey-state-host state="idle">
      <span data-state="idle">Submit</span><span data-state="done">Ok</span>
    </convey-state-host>`
  const el = document.querySelector('convey-state-host') as ConveyStateHostElement
  el.targets = { idle: { width: '160px', height: '52px' }, done: { shape: 'circle', width: '52px', height: '52px' } }
  expect(el.getBoundingClientRect().width).toBe(160)
  el.state = 'done'
  expect(el.getAnimations()).toHaveLength(0)
  expect(el.getBoundingClientRect().width).toBe(52)
  expect(getComputedStyle(el).borderRadius).not.toBe('0px')
})

class InnerReduced extends ConveyStatefulElement {
  static get bodyTemplate(): string {
    return '<button part="inner" type="button">Go</button>'
  }
  static get stylesheet(): string {
    return ':host { width: 160px; height: 40px; border-radius: 20px; }'
  }
}
customElements.define('inner-reduced', InnerReduced)

it('the ring still appears at once for keyboard focus on a control inside the shadow root', async () => {
  document.body.innerHTML = '<inner-reduced></inner-reduced>'
  const el = document.querySelector('inner-reduced') as InnerReduced
  const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement
  const inner = el.shadowRoot!.querySelector('button') as HTMLElement
  expect(getComputedStyle(ring).opacity).toBe('0')
  await userEvent.tab()
  expect(el.shadowRoot!.activeElement).toBe(inner)
  await vi.waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'), { timeout: 3000, interval: 50 })
  expect(ring.getAnimations()).toHaveLength(0)
  inner.blur()
  await vi.waitFor(() => expect(getComputedStyle(ring).opacity).toBe('0'), { timeout: 3000, interval: 50 })
})
