import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/field.js'
import '../src/stepper.js'
import '../src/choice.js'
import '../src/hold.js'
import type { ConveyFieldElement } from '../src/field.js'
import type { ConveyStepperElement } from '../src/stepper.js'
import type { ConveyChoiceElement } from '../src/choice.js'
import type { ConveyHoldElement } from '../src/hold.js'

// The inputs against a real layout, real animations, real focus and real time.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

// Waits for every finite animation (shadow trees included) to finish, so a position or size is read settled.
const allAnimations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations())
    if (el.shadowRoot) out.push(...allAnimations(el.shadowRoot))
  }
  return out
}
const settled = async (): Promise<void> => {
  await frame()
  await frame()
  for (let i = 0; i < 20; i++) {
    const running = allAnimations(document.body).filter(
      (a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState !== 'finished',
    )
    if (running.length === 0) break
    await Promise.all(running.map((a) => a.finished.catch(() => undefined)))
    await frame()
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string): T {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px">${html}</convey-system>`
  return document.querySelector(selector) as T
}
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const within = <T extends Element>(el: Element, sel: string): T => el.querySelector(sel) as T
const scaleOfTransform = (el: Element): number => {
  const m = new DOMMatrix(getComputedStyle(el).transform)
  return m.a
}

describe('<convey-field>', () => {
  it('is at least 56px tall, with a real input that takes typing and a label that travels up on focus', async () => {
    const el = mount<ConveyFieldElement>('<convey-field label="Email"></convey-field>', 'convey-field')
    await frame()
    expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(56)
    const label = q<HTMLElement>(el, 'label')
    const restTop = label.getBoundingClientRect().top
    expect(scaleOfTransform(label)).toBe(1)
    await userEvent.click(q(el, 'input'))
    await settled()
    expect(el.shadowRoot!.activeElement).toBe(q(el, 'input'))
    expect(label.getBoundingClientRect().top).toBeLessThan(restTop - 10)
    expect(scaleOfTransform(label)).toBeCloseTo(0.7, 2)
    await userEvent.keyboard('a@b.c')
    expect(el.value).toBe('a@b.c')
    // The bar is full with focus.
    expect(new DOMMatrix(getComputedStyle(q(el, '.bar')).transform).a).toBeCloseTo(1, 2)
    // Blur with a value: the label stays up, the bar empties.
    await userEvent.click(document.body)
    await settled()
    expect(scaleOfTransform(label)).toBeCloseTo(0.7, 2)
    expect(new DOMMatrix(getComputedStyle(q(el, '.bar')).transform).a).toBeCloseTo(0, 2)
  })

  it('shows the focus ring for the keyboard (the host sees the inner input\'s focus)', async () => {
    const el = mount<ConveyFieldElement>('<convey-field label="Email"></convey-field>', 'convey-field')
    await userEvent.tab()
    await settled()
    expect(el.shadowRoot!.activeElement).toBe(q(el, 'input'))
    expect(getComputedStyle(q(el, '.focusring')).opacity).toBe('1')
    const ring = q<HTMLElement>(el, '.focusring').getBoundingClientRect()
    expect(ring.height).toBe(q<HTMLElement>(el, '.surface').getBoundingClientRect().height)
  })

  it('a blocked field leans 8px toward its gate, stays focusable, and a press shakes it once and says why', async () => {
    const el = mount<ConveyFieldElement>(
      `<convey-field label="Email" state="blocked" labels='{"blocked":"Verified elsewhere."}'></convey-field>`,
      'convey-field',
    )
    await settled()
    expect(translateX(el)).toBeCloseTo(8, 1)
    expect(q<HTMLInputElement>(el, 'input').readOnly).toBe(true)
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(q(el, 'input'))
    q<HTMLElement>(el, '.surface').click()
    expect(el.state).toBe('refused')
    expect(el.getAnimations().length).toBeGreaterThan(0)
    await settled()
    expect(el.state).toBe('blocked')
    const message = q<HTMLElement>(el, 'convey-input-message')
    expect(message.getBoundingClientRect().height).toBeGreaterThan(10)
  })

  it('a yielding field breathes its bar in place (an opacity pulse), a refused one turns it to the error colour', async () => {
    const el = mount<ConveyFieldElement>('<convey-field label="Email" state="yielding"></convey-field>', 'convey-field')
    await sleep(100)
    const bar = q<HTMLElement>(el, '.bar')
    expect(bar.getAnimations().some((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => 'opacity' in k))).toBe(true)
    expect(el.shadowRoot!.querySelector('input')!.getAttribute('aria-busy')).toBe('true')
    el.state = 'refused'
    await settled()
    expect(getComputedStyle(bar).backgroundColor).not.toBe(getComputedStyle(q(el, '.mark')).color)
    expect(bar.getAnimations().length).toBe(0)
  })

  it('submits its value with a form when it has a name', async () => {
    document.body.innerHTML = '<form><convey-field label="Email" name="email" value="a@b.c"></convey-field></form>'
    await frame()
    const form = document.querySelector('form') as HTMLFormElement
    expect(new FormData(form).get('email')).toBe('a@b.c')
  })

  it('follows the corner family: a square family squares the surface', async () => {
    document.body.innerHTML =
      '<convey-system shape="none, none" style="display:block"><convey-field label="Email"></convey-field></convey-system>'
    await frame()
    const el = document.querySelector('convey-field') as ConveyFieldElement
    expect(getComputedStyle(q(el, '.surface')).borderTopLeftRadius).toBe('0px')
  })
})

describe('<convey-stepper>', () => {
  it('has 48px buttons and a 76px by 48px number in a 60px row, with a bar along the bottom edge while yielding', async () => {
    const el = mount<ConveyStepperElement>('<convey-stepper label="Quantity" value="2" max="5" state="yielding"></convey-stepper>', 'convey-stepper')
    await frame()
    // Layout sizes (offset*), since a yielding control is mid-compression.
    const minus = q<HTMLElement>(el, '.minus')
    const number = q<HTMLElement>(el, '.number')
    const row = q<HTMLElement>(el, '.row')
    expect([minus.offsetWidth, minus.offsetHeight]).toEqual([48, 48])
    expect([number.offsetWidth, number.offsetHeight]).toEqual([76, 48])
    expect(row.offsetHeight).toBe(60)
    const fillbox = q<HTMLElement>(el, '.fillbox')
    expect(fillbox.offsetHeight).toBe(4)
    expect(fillbox.offsetTop + fillbox.offsetHeight).toBe(row.offsetHeight)
    expect(q<HTMLElement>(el, '.fill').getAnimations().length).toBeGreaterThan(0)
  })

  it('rolls the number the way it was pushed: up when it grew, down when it fell', async () => {
    const el = mount<ConveyStepperElement>('<convey-stepper label="Quantity" value="2" max="5"></convey-stepper>', 'convey-stepper')
    await frame()
    const shown = q<HTMLElement>(el, '.shown')
    const startY = (a: Animation) => new DOMMatrix(String((a.effect as KeyframeEffect).getKeyframes()[0]!.transform)).f
    el.value = 3
    const grew = shown.getAnimations()[0]!
    expect(startY(grew)).toBeGreaterThan(0)
    await settled()
    el.value = 1
    const fell = shown.getAnimations()[0]!
    expect(startY(fell)).toBeLessThan(0)
  })

  it('answers the keyboard as a spin button and refuses at a limit with a shake and the limit in words', async () => {
    const el = mount<ConveyStepperElement>(
      `<convey-stepper label="Quantity" value="4" max="5" auto labels='{"refused":"Five is the most per order."}'></convey-stepper>`,
      'convey-stepper',
    )
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.number'))
    await userEvent.keyboard('{ArrowUp}')
    expect(el.value).toBe(5)
    await userEvent.keyboard('{ArrowUp}')
    expect(el.value).toBe(5)
    expect(el.state).toBe('refused')
    expect(el.getAnimations().length).toBeGreaterThan(0)
    await sleep(80)
    expect(q<HTMLElement>(el, 'convey-input-message').getBoundingClientRect().height).toBeGreaterThan(0)
    await settled()
    expect(el.state).toBe('rest')
    await userEvent.keyboard('{Home}')
    expect(el.value).toBe(0)
  })

  it('squeezes the button under the finger, not the whole control', async () => {
    const el = mount<ConveyStepperElement>('<convey-stepper label="Quantity" value="2" max="5"></convey-stepper>', 'convey-stepper')
    await frame()
    const plus = q<HTMLElement>(el, '.plus')
    plus.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }))
    await sleep(500)
    expect(Number.parseFloat(getComputedStyle(plus).scale)).toBeCloseTo(0.96, 2)
    expect(getComputedStyle(el).scale).toBe('none')
    window.dispatchEvent(new PointerEvent('pointerup'))
  })
})

describe('<convey-choice>', () => {
  const MARKUP = `<convey-choice label="Formats" value="print">
    <convey-option key="print">Print</convey-option>
    <convey-option key="poster">Poster</convey-option>
    <convey-option key="sticker" blocked-reason="Needs Pro">Sticker</convey-option>
  </convey-choice>`

  it('draws square marks for many-of and round ones for one-of, rows at least 48px tall', async () => {
    const el = mount<ConveyChoiceElement>(MARKUP, 'convey-choice')
    await frame()
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.row')]
    expect(rows).toHaveLength(3)
    expect(rows.every((r) => r.getBoundingClientRect().height >= 48)).toBe(true)
    const mark = within<HTMLElement>(rows[0]!, '.mark')
    expect(getComputedStyle(mark).borderTopLeftRadius).toBe('8px')
    el.mode = 'one'
    await settled()
    expect(getComputedStyle(mark).borderTopLeftRadius).toBe('14px')
    expect(mark.getBoundingClientRect().width).toBe(28)
  })

  it('the blocked option leans 8px, shows its reason on the row, and a press shakes only that row', async () => {
    const el = mount<ConveyChoiceElement>(MARKUP, 'convey-choice')
    await settled()
    const [print, , sticker] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.row')]
    expect(translateX(sticker!)).toBeCloseTo(8, 1)
    expect(translateX(print!)).toBe(0)
    expect(translateX(el)).toBe(0)
    expect(within<HTMLElement>(sticker!, '.reason').getBoundingClientRect().width).toBeGreaterThan(20)
    expect(getComputedStyle(within(sticker!, '.reason')).textTransform).toBe('uppercase')
    sticker!.click()
    await sleep(30)
    expect(sticker!.getAnimations().length).toBeGreaterThan(0)
    expect(print!.getAnimations().length).toBe(0)
    await settled()
    expect(translateX(sticker!)).toBeCloseTo(8, 1)
  })

  it('with the keyboard: Tab into the radios, arrows move focus, Space chooses, and the focus ring shows on the row', async () => {
    const el = mount<ConveyChoiceElement>(MARKUP.replace('label="Formats"', 'label="Formats" mode="one" auto'), 'convey-choice')
    await frame()
    await userEvent.tab()
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.row')]
    expect(el.shadowRoot!.activeElement).toBe(rows[0])
    await settled()
    expect(getComputedStyle(within(rows[0]!, '.ring')).opacity).toBe('1')
    await userEvent.keyboard('{ArrowDown}')
    expect(el.shadowRoot!.activeElement).toBe(rows[1])
    await userEvent.keyboard(' ')
    expect(el.selection).toEqual(['poster'])
    await settled()
    expect(rows[1]!.getAttribute('aria-checked')).toBe('true')
    expect(getComputedStyle(rows[1]!).backgroundColor).not.toBe(getComputedStyle(rows[0]!).backgroundColor)
    // A blocked row can be reached and pressed without choosing it.
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard('{Enter}')
    expect(el.selection).toEqual(['poster'])
  })

  it('a row has its own rounded shape from the corner family', async () => {
    document.body.innerHTML = `<convey-system shape="none, none" style="display:block">${MARKUP}</convey-system>`
    await frame()
    const el = document.querySelector('convey-choice') as ConveyChoiceElement
    expect(getComputedStyle(q(el, '.row')).borderTopLeftRadius).toBe('0px')
  })
})

describe('<convey-hold>', () => {
  const MARKUP = `<convey-hold hold-millis="900" undo labels='{"rest":"Hold to delete","settled":"Deleted","residue":"Deleted. Undo"}'></convey-hold>`
  const down = (btn: HTMLElement) => btn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, composed: true, clientX: 5, clientY: 5 }))
  const up = () => window.dispatchEvent(new PointerEvent('pointerup'))

  it('is 220px by the control height, fills by real elapsed time while the finger is down, and squeezes', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    await frame()
    const btn = q<HTMLElement>(el, '.btn')
    const r = btn.getBoundingClientRect()
    expect([r.width, r.height]).toEqual([220, 52])
    const progress = q<HTMLElement>(el, '.progress')
    const started = performance.now()
    down(btn)
    await sleep(450)
    const elapsed = performance.now() - started
    const fraction = progress.getBoundingClientRect().width / r.width
    expect(Math.abs(fraction - elapsed / 900)).toBeLessThan(0.15)
    expect(Number.parseFloat(getComputedStyle(el).scale)).toBeLessThan(1)
    up()
  })

  it('releasing early springs the fill back to nothing and fires cancel; holding on fires confirm once', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    await frame()
    const btn = q<HTMLElement>(el, '.btn')
    const progress = q<HTMLElement>(el, '.progress')
    const seen: string[] = []
    el.addEventListener('convey-cancel', () => seen.push('cancel'))
    el.addEventListener('convey-confirm', () => seen.push('confirm'))
    down(btn)
    await sleep(300)
    up()
    expect(seen).toEqual(['cancel'])
    await settled()
    expect(progress.getBoundingClientRect().width).toBe(0)
    down(btn)
    await sleep(1200)
    expect(seen).toEqual(['cancel', 'confirm'])
    up()
    await sleep(100)
    expect(seen).toEqual(['cancel', 'confirm'])
  })

  it('holds with the real Space key and cancels on a short tap of it', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    await userEvent.tab()
    const seen: string[] = []
    el.addEventListener('convey-cancel', () => seen.push('cancel'))
    el.addEventListener('convey-confirm', () => seen.push('confirm'))
    await userEvent.keyboard(' ')
    expect(seen).toEqual(['cancel'])
    await userEvent.keyboard('{Enter>}')
    await sleep(1100)
    await userEvent.keyboard('{/Enter}')
    expect(seen).toEqual(['cancel', 'confirm'])
    await settled()
    expect(getComputedStyle(q(el, '.focusring')).opacity).toBe('1')
  })

  it('settles to a check, then collapses and leaves an Undo behind; undo returns it to rest', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    await frame()
    const btn = q<HTMLElement>(el, '.btn')
    el.state = 'settled'
    await settled()
    expect(btn.getBoundingClientRect().width).toBe(52)
    expect(getComputedStyle(q(el, '.check path')).strokeDashoffset).toBe('0px')
    expect(getComputedStyle(q(el, '.face')).opacity).toBe('0')
    el.state = 'residue'
    await settled()
    expect(btn.hidden).toBe(true)
    const undo = q<HTMLElement>(el, '.undo')
    expect(undo.hidden).toBe(false)
    expect(undo.getBoundingClientRect().width).toBeGreaterThan(40)
    expect(undo.getBoundingClientRect().height).toBeGreaterThanOrEqual(48)
    expect(getComputedStyle(undo).textDecorationLine).toBe('underline')
    el.state = 'rest'
    await settled()
    expect(btn.hidden).toBe(false)
    expect(btn.getBoundingClientRect().width).toBe(220)
    expect(undo.hidden).toBe(true)
  })

  it('is destructive by default (the error container) and takes the accent when told', async () => {
    const el = mount<ConveyHoldElement>(MARKUP, 'convey-hold')
    await frame()
    const destructive = getComputedStyle(q(el, '.btn')).backgroundColor
    el.setAttribute('destructive', 'false')
    expect(getComputedStyle(q(el, '.btn')).backgroundColor).not.toBe(destructive)
  })
})
