import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/seal.js'
import {
  ConveySealElement,
  ConveySealState,
  SEAL_STEP_MS,
  conveySealDurationMillis,
  conveySealProgress,
  type ConveySealDetail,
} from '../src/seal.js'
import { ConveyAct } from '../src/act.js'
import { ConveyViolationError } from '../src/weight.js'

// Kotlin's sealDurationScalesWithCoreActWeightAndReversibility, then the state and the element.

const alter = () => ConveyAct.alter({ id: 'a', subject: 's', target: 'e', property: 'name' })
const send = () => ConveyAct.send({ id: 's', subject: 's', to: 'e' })
const restore = () => ConveyAct.create({ id: 'r', subject: 's', into: 'e' })
const destroyReversible = () => ConveyAct.destroy({ id: 'd1', subject: 's', target: 'e', inverse: restore() })
const destroyIrreversible = () => ConveyAct.destroyIrreversibly({ id: 'd2', subject: 's', target: 'e' })

describe('conveySealDurationMillis', () => {
  it("scales with the act's weight and reversibility (Kotlin's test, act for act)", () => {
    expect(conveySealDurationMillis(alter())).toBe(0)
    expect(conveySealDurationMillis(send())).toBe(450)
    expect(conveySealDurationMillis(destroyReversible())).toBe(900)
    expect(conveySealDurationMillis(destroyIrreversible())).toBe(1600)
  })

  it('is the table: light 0, medium 450, heavy 900 when reversible and 1600 when not', () => {
    expect(conveySealDurationMillis({ weight: 'light', reversible: true })).toBe(0)
    expect(conveySealDurationMillis({ weight: 'light', reversible: false })).toBe(0)
    expect(conveySealDurationMillis({ weight: 'medium', reversible: true })).toBe(450)
    expect(conveySealDurationMillis({ weight: 'medium', reversible: false })).toBe(450)
    expect(conveySealDurationMillis({ weight: 'heavy', reversible: true })).toBe(900)
    expect(conveySealDurationMillis({ weight: 'heavy', reversible: false })).toBe(1600)
  })
})

describe('conveySealProgress', () => {
  it('is the fraction of the press covered, clamped to 0..1', () => {
    expect(conveySealProgress(0, 900)).toBe(0)
    expect(conveySealProgress(450, 900)).toBe(0.5)
    expect(conveySealProgress(900, 900)).toBe(1)
    expect(conveySealProgress(5000, 900)).toBe(1)
    expect(conveySealProgress(-10, 900)).toBe(0)
  })

  it('treats a press of no length as complete', () => {
    expect(conveySealProgress(0, 0)).toBe(1)
  })
})

describe('ConveySealState', () => {
  it('clamps progress, seals to 1, and cancels an unsealed press only', () => {
    const state = new ConveySealState()
    state.updateProgress(0.4)
    expect(state.progress).toBe(0.4)
    state.updateProgress(7)
    expect(state.progress).toBe(1)
    state.updateProgress(-1)
    expect(state.progress).toBe(0)
    state.updateProgress(Number.NaN)
    expect(state.progress).toBe(0)

    state.updateProgress(0.6)
    state.cancel()
    expect(state.progress).toBe(0)

    state.markSealed()
    expect(state.sealed).toBe(true)
    expect(state.progress).toBe(1)
    state.cancel()
    expect(state.sealed).toBe(true)
    expect(state.progress).toBe(1)

    state.reset()
    expect(state.sealed).toBe(false)
    expect(state.progress).toBe(0)
  })

  it('tells listeners about changes and not about nothing', () => {
    const state = new ConveySealState()
    let calls = 0
    state.onChange(() => calls++)
    state.updateProgress(0.5)
    state.updateProgress(0.5)
    state.markSealed()
    state.markSealed()
    state.reset()
    expect(calls).toBe(3)
  })
})

describe('<convey-seal>', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function mount(act: ConveyAct | null, label = 'Send payment'): { el: ConveySealElement; seals: ConveySealDetail[] } {
    document.body.innerHTML = `<convey-seal label="${label}"></convey-seal>`
    const el = document.querySelector('convey-seal') as ConveySealElement
    el.act = act
    const seals: ConveySealDetail[] = []
    el.addEventListener('convey-seal', (e) => seals.push((e as CustomEvent<ConveySealDetail>).detail))
    return { el, seals }
  }
  const button = (el: ConveySealElement) => el.shadowRoot!.querySelector('.seal') as HTMLButtonElement
  const live = (el: ConveySealElement) => el.shadowRoot!.querySelector('[role="status"]')!
  const pointerDown = (el: ConveySealElement) => button(el).dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }))
  const pointerUp = (el: ConveySealElement) => button(el).dispatchEvent(new MouseEvent('pointerup', { button: 0, bubbles: true }))
  const key = (el: ConveySealElement, type: 'keydown' | 'keyup', k: string, repeat = false) =>
    button(el).dispatchEvent(new KeyboardEvent(type, { key: k, repeat, bubbles: true, cancelable: true }))

  it('a light act seals on a tap, with no hold', () => {
    const { el, seals } = mount(alter())
    expect(el.holdMillis).toBe(0)
    expect(button(el).getAttribute('aria-label')).toBe('Send payment')
    button(el).click()
    expect(seals).toHaveLength(1)
    expect(seals[0]!.act).not.toBeNull()
    expect(el.sealed).toBe(true)
    expect(button(el).textContent).toContain('Send payment · Sealed')
  })

  it('a medium act needs its 450 ms, fills as it goes, and seals once', () => {
    const { el, seals } = mount(send())
    expect(button(el).getAttribute('aria-label')).toBe('Send payment, hold to seal')
    pointerDown(el)
    vi.advanceTimersByTime(SEAL_STEP_MS * 5)
    expect(el.state.progress).toBeGreaterThan(0.2)
    expect(el.state.progress).toBeLessThan(0.5)
    expect(seals).toHaveLength(0)
    vi.advanceTimersByTime(450)
    expect(seals).toHaveLength(1)
    expect(el.state.progress).toBe(1)
    pointerUp(el)
    button(el).click()
    expect(seals).toHaveLength(1)
  })

  it('letting go early seals nothing and drops the fill', () => {
    const { el, seals } = mount(destroyReversible())
    pointerDown(el)
    vi.advanceTimersByTime(600)
    expect(el.state.progress).toBeGreaterThan(0.5)
    pointerUp(el)
    expect(el.state.progress).toBe(0)
    vi.advanceTimersByTime(2000)
    expect(seals).toHaveLength(0)
    expect(el.sealed).toBe(false)
  })

  it('an irreversible heavy act takes 1600 ms', () => {
    const { el, seals } = mount(destroyIrreversible())
    expect(el.holdMillis).toBe(1600)
    pointerDown(el)
    vi.advanceTimersByTime(1500)
    expect(seals).toHaveLength(0)
    vi.advanceTimersByTime(200)
    expect(seals).toHaveLength(1)
  })

  it('the keyboard holds Enter or Space for the same time, and a press is not also a click', () => {
    const { el, seals } = mount(send())
    key(el, 'keydown', 'Enter')
    key(el, 'keydown', 'Enter', true)
    vi.advanceTimersByTime(200)
    key(el, 'keyup', 'Enter')
    expect(seals).toHaveLength(0)
    expect(el.state.progress).toBe(0)
    key(el, 'keydown', ' ')
    vi.advanceTimersByTime(500)
    key(el, 'keyup', ' ')
    expect(seals).toHaveLength(1)
  })

  it('a click with no press before it (assistive technology) runs the hold itself, and Escape cancels it', () => {
    const { el, seals } = mount(send())
    button(el).click()
    expect(live(el).textContent).toBe('Sealing send payment')
    vi.advanceTimersByTime(200)
    key(el, 'keydown', 'Escape')
    expect(el.state.progress).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(seals).toHaveLength(0)
    button(el).click()
    vi.advanceTimersByTime(500)
    expect(seals).toHaveLength(1)
  })

  it('says it is sealed, to assistive technology, and stops being pressable', () => {
    const { el, seals } = mount(alter())
    const describedBy = button(el).getAttribute('aria-describedby')!
    expect(el.shadowRoot!.getElementById(describedBy)!.textContent).toBe('ready')
    expect(button(el).getAttribute('aria-disabled')).toBe('false')
    button(el).click()
    expect(el.shadowRoot!.getElementById(describedBy)!.textContent).toBe('sealed')
    expect(button(el).getAttribute('aria-disabled')).toBe('true')
    expect(live(el).textContent).toBe('Send payment sealed')
    button(el).click()
    expect(seals).toHaveLength(1)
  })

  it('reset makes it pressable again', () => {
    const { el, seals } = mount(alter())
    button(el).click()
    el.reset()
    expect(el.sealed).toBe(false)
    button(el).click()
    expect(seals).toHaveLength(2)
  })

  it('with no act it is a plain tap; a non-act is refused', () => {
    const { el, seals } = mount(null)
    expect(el.holdMillis).toBe(0)
    button(el).click()
    expect(seals).toHaveLength(1)
    expect(seals[0]!.act).toBeNull()
    expect(() => {
      el.act = { weight: 'heavy', reversible: false } as unknown as ConveyAct
    }).toThrow(ConveyViolationError)
  })

  it('a change of the act changes what the hold is', () => {
    const { el } = mount(alter())
    expect(el.holdMillis).toBe(0)
    el.act = destroyIrreversible()
    expect(el.holdMillis).toBe(1600)
    expect(button(el).getAttribute('aria-label')).toBe('Send payment, hold to seal')
  })

  it('leaving the page mid-press seals nothing', () => {
    const { el, seals } = mount(send())
    pointerDown(el)
    vi.advanceTimersByTime(200)
    el.remove()
    vi.advanceTimersByTime(2000)
    expect(seals).toHaveLength(0)
  })
})
