import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/field.js'
import '../src/stepper.js'
import '../src/choice.js'
import '../src/hold.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyFieldElement } from '../src/field.js'
import type { ConveyStepperElement } from '../src/stepper.js'
import type { ConveyChoiceElement } from '../src/choice.js'
import type { ConveyHoldElement } from '../src/hold.js'

// With `prefers-reduced-motion: reduce` (ConveyMotionPolicy 'rest') nothing plays and every change
// still lands: the same contract as the state engine. The hold time is a safety duration, not an
// animation, so a hold still takes its time and still fills.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}
const playing = (el: Element): number => el.getAnimations({ subtree: true }).length

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string): T {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px">${html}</convey-system>`
  return document.querySelector(selector) as T
}

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

describe('reduced motion: field', () => {
  it('the label lands up and the bar lands full on focus with nothing playing; a blocked field leans at once; a refusal does not shake', async () => {
    const el = mount<ConveyFieldElement>(
      `<convey-field label="Email" labels='{"blocked":"Locked."}'></convey-field>`,
      'convey-field',
    )
    await userEvent.click(q(el, 'input'))
    expect(playing(q(el, '.surface'))).toBe(0)
    expect(new DOMMatrix(getComputedStyle(q(el, 'label')).transform).a).toBeCloseTo(0.7, 2)
    expect(new DOMMatrix(getComputedStyle(q(el, '.bar')).transform).a).toBe(1)
    el.state = 'blocked'
    expect(translateX(el)).toBe(8)
    expect(el.getAnimations()).toHaveLength(0)
    q<HTMLElement>(el, '.surface').click()
    expect(el.state).toBe('refused')
    expect(el.getAnimations()).toHaveLength(0)
    el.state = 'yielding'
    expect(playing(el)).toBe(0)
    expect(q<HTMLElement>(el, '.bar').style.opacity).toBe('')
  })
})

describe('reduced motion: stepper', () => {
  it('the number lands on the new value without rolling, and the limit refusal says its words without a shake', async () => {
    const el = mount<ConveyStepperElement>(
      `<convey-stepper label="Quantity" value="5" max="5" auto labels='{"refused":"Five is the most."}'></convey-stepper>`,
      'convey-stepper',
    )
    el.value = 4
    expect(playing(el)).toBe(0)
    expect(q(el, '.shown').textContent).toBe('4')
    q<HTMLElement>(el, '.plus').click()
    q<HTMLElement>(el, '.plus').click()
    expect(el.value).toBe(5)
    expect(el.state).toBe('refused')
    expect(playing(el)).toBe(0)
    expect(q(el, 'convey-input-message').getAttribute('text')).toBe('Five is the most.')
    el.state = 'yielding'
    // The yield bar rests full-width at half opacity instead of looping.
    expect(playing(el)).toBe(0)
    expect(q<HTMLElement>(el, '.fill').style.width).toBe('100%')
  })
})

describe('reduced motion: choice', () => {
  it('a selection lands on the row, a blocked row leans at once, and pressing it does not shake', async () => {
    const el = mount<ConveyChoiceElement>(
      `<convey-choice label="Formats" auto><convey-option key="a">A</convey-option><convey-option key="b" blocked-reason="Needs Pro">B</convey-option></convey-choice>`,
      'convey-choice',
    )
    const [a, b] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.row')]
    expect(translateX(b!)).toBe(8)
    a!.click()
    expect(a!.getAttribute('aria-checked')).toBe('true')
    expect(playing(a!)).toBe(0)
    expect(getComputedStyle(a!.querySelector('.check')!).opacity).toBe('1')
    b!.click()
    expect(playing(b!)).toBe(0)
    expect(el.shadowRoot!.querySelector('.said')!.textContent).toBe('Needs Pro')
  })
})

describe('reduced motion: hold', () => {
  const MARKUP = `<convey-hold hold-millis="600" undo labels='{"rest":"Hold to delete"}'></convey-hold>`
  const down = (btn: HTMLElement) => btn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, composed: true }))
  const up = () => window.dispatchEvent(new PointerEvent('pointerup'))

  it('still takes the full hold time and still fills, because the hold time is not an animation', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    const btn = q<HTMLElement>(el, '.btn')
    const seen: string[] = []
    el.addEventListener('convey-confirm', () => seen.push('confirm'))
    el.addEventListener('convey-cancel', () => seen.push('cancel'))
    down(btn)
    await sleep(300)
    const fraction = q<HTMLElement>(el, '.progress').getBoundingClientRect().width / btn.getBoundingClientRect().width
    expect(fraction).toBeGreaterThan(0.25)
    expect(fraction).toBeLessThan(0.75)
    expect(seen).toEqual([])
    await sleep(500)
    expect(seen).toEqual(['confirm'])
    up()
  })

  it('release springs the fill back at once, and the shrink, the check, the collapse and the Undo land without playing', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    const btn = q<HTMLElement>(el, '.btn')
    down(btn)
    await sleep(200)
    up()
    expect(q<HTMLElement>(el, '.progress').getBoundingClientRect().width).toBe(0)
    expect(playing(el)).toBe(0)
    el.state = 'settled'
    expect(btn.getBoundingClientRect().width).toBe(52)
    expect(getComputedStyle(q(el, '.check path')).strokeDashoffset).toBe('0px')
    expect(playing(el)).toBe(0)
    el.state = 'residue'
    expect(btn.hidden).toBe(true)
    expect(q<HTMLElement>(el, '.undo').hidden).toBe(false)
    expect(q<HTMLElement>(el, '.undo').getBoundingClientRect().width).toBeGreaterThan(40)
    expect(playing(el)).toBe(0)
  })
})
