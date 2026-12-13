import { afterEach, describe, expect, it } from 'vitest'
import '../src/sweep.js'
import { ConveyNucleationState, type ConveyNucleationElement } from '../src/nucleation.js'
import {
  ConveySweepElement,
  ConveySweepState,
  conveySweepFrontRadius,
  conveySweepRowPadding,
  type ConveySweepChangeDetail,
} from '../src/sweep.js'

// Kotlin's sweepTogglesBetweenTriageAndDeepPostures, the nucleation radius it is built on, then the element.

afterEach(() => {
  document.body.innerHTML = ''
})

describe('conveySweepRowPadding', () => {
  it('is 6 in triage and 16 in deep', () => {
    expect(conveySweepRowPadding('triage')).toBe(6)
    expect(conveySweepRowPadding('deep')).toBe(16)
  })
})

describe('conveySweepFrontRadius', () => {
  const bounds = { width: 300, height: 400 }

  it('is nothing at the start and reaches the farthest corner at the end', () => {
    expect(conveySweepFrontRadius({ x: 0, y: 0 }, bounds, 0)).toBe(0)
    expect(conveySweepFrontRadius({ x: 0, y: 0 }, bounds, 1)).toBe(500)
    expect(conveySweepFrontRadius({ x: 300, y: 400 }, bounds, 1)).toBe(500)
    expect(conveySweepFrontRadius({ x: 150, y: 200 }, bounds, 1)).toBeCloseTo(250, 6)
  })

  it('is linear in progress, clamped to 0..1', () => {
    expect(conveySweepFrontRadius({ x: 0, y: 0 }, bounds, 0.5)).toBe(250)
    expect(conveySweepFrontRadius({ x: 0, y: 0 }, bounds, 2)).toBe(500)
    expect(conveySweepFrontRadius({ x: 0, y: 0 }, bounds, -1)).toBe(0)
  })

  it('reaches the farthest corner from a seed off centre', () => {
    // From (100, 100) the farthest corner is the bottom right: (200, 300).
    expect(conveySweepFrontRadius({ x: 100, y: 100 }, bounds, 1)).toBeCloseTo(Math.hypot(200, 300), 6)
  })
})

describe('ConveySweepState', () => {
  it('toggles between triage and deep postures (Kotlin\'s test)', () => {
    const sweep = new ConveySweepState('deep')
    expect(conveySweepRowPadding(sweep.posture)).toBe(16)

    sweep.toggle()
    expect(sweep.posture).toBe('triage')
    expect(conveySweepRowPadding(sweep.posture)).toBe(6)
    expect(sweep.isActive).toBe(true)

    sweep.toggle()
    expect(sweep.posture).toBe('deep')
    expect(sweep.isActive).toBe(false)
  })

  it('starts deep, and in triage without a front when told to', () => {
    expect(new ConveySweepState().posture).toBe('deep')
    const triage = new ConveySweepState('triage')
    expect(triage.posture).toBe('triage')
    expect(triage.isActive).toBe(false)
  })

  it('nucleates from the seed, grows, lands, and melts at once on the way out', () => {
    const sweep = new ConveySweepState()
    sweep.shiftTo('triage', { x: 20, y: 30 })
    expect(sweep.frontPhase).toBe('crystallizing')
    expect(sweep.seed).toEqual({ x: 20, y: 30 })
    sweep.finishCrystallizing()
    expect(sweep.frontPhase).toBe('solid')
    sweep.shiftTo('deep')
    expect(sweep.frontPhase).toBe('liquid')
    expect(sweep.seed).toBeNull()
  })

  it('shifting to the posture it is in does nothing', () => {
    const sweep = new ConveySweepState('deep')
    let calls = 0
    sweep.onChange(() => calls++)
    sweep.shiftTo('deep')
    expect(calls).toBe(0)
    sweep.shiftTo('triage')
    sweep.finishCrystallizing()
    sweep.finishCrystallizing()
    expect(calls).toBe(2)
  })
})

describe('ConveySweepState on the real nucleation', () => {
  it('holds its front in a ConveyNucleationState whose mode is triage', () => {
    const sweep = new ConveySweepState()
    expect(sweep.nucleation).toBeInstanceOf(ConveyNucleationState)
    expect(sweep.nucleation.mode).toBeNull()
    sweep.shiftTo('triage', { x: 4, y: 5 })
    expect(sweep.nucleation.mode).toBe('triage')
    expect(sweep.nucleation.phase).toBe('crystallizing')
    expect(sweep.nucleation.seedInRoot).toEqual({ x: 4, y: 5 })
    sweep.shiftTo('deep')
    expect(sweep.nucleation.mode).toBeNull()
    expect(sweep.nucleation.phase).toBe('liquid')
  })

  it('leaves triage when the nucleation melts by itself, and tells its listeners once', () => {
    const sweep = new ConveySweepState()
    sweep.shiftTo('triage')
    sweep.finishCrystallizing()
    let calls = 0
    sweep.onChange(() => calls++)
    sweep.nucleation.meltImmediately()
    expect(sweep.posture).toBe('deep')
    expect(sweep.isActive).toBe(false)
    expect(calls).toBe(1)
  })

  it('stays in triage through a graze below the melt threshold', () => {
    const sweep = new ConveySweepState()
    sweep.shiftTo('triage')
    sweep.finishCrystallizing()
    expect(sweep.nucleation.pullMelt(0.3)).toBe(false)
    sweep.nucleation.cancelMelt()
    expect(sweep.posture).toBe('triage')
    expect(sweep.frontPhase).toBe('solid')
    expect(sweep.nucleation.pullMelt(0.9)).toBe(true)
    expect(sweep.posture).toBe('deep')
  })
})

describe('<convey-sweep>', () => {
  function mount(attrs = ''): ConveySweepElement {
    document.body.innerHTML = `<convey-sweep ${attrs}><div class="row">One</div></convey-sweep>`
    return document.querySelector('convey-sweep') as ConveySweepElement
  }
  // The live region belongs to the nucleation the sweep is hosted on.
  const status = (el: ConveySweepElement) =>
    el.shadowRoot!.querySelector('convey-nucleation')!.shadowRoot!.querySelector('.status')!

  it('reflects its posture, deep by default', () => {
    const el = mount()
    expect(el.posture).toBe('deep')
    expect(el.getAttribute('posture')).toBe('deep')
    expect(mount('posture="triage"').posture).toBe('triage')
  })

  it('shifts by attribute, property, method and toggle, and tells the page once per change', () => {
    const el = mount()
    const seen: ConveySweepChangeDetail[] = []
    el.addEventListener('convey-sweep-change', (e) => seen.push((e as CustomEvent<ConveySweepChangeDetail>).detail))
    el.setAttribute('posture', 'triage')
    expect(el.posture).toBe('triage')
    el.toggle()
    expect(el.posture).toBe('deep')
    expect(el.getAttribute('posture')).toBe('deep')
    el.posture = 'triage'
    el.shiftTo('triage')
    expect(seen.map((d) => d.posture)).toEqual(['triage', 'deep', 'triage'])
  })

  it('announces "Entered Triage mode" while triage is on, and nothing for deep', () => {
    const el = mount()
    expect(status(el).getAttribute('role')).toBe('status')
    expect(status(el).getAttribute('aria-live')).toBe('polite')
    expect(status(el).textContent).toBe('')
    el.toggle()
    expect(status(el).textContent).toBe('Entered Triage mode')
    el.toggle()
    expect(status(el).textContent).toBe('')
  })

  it('lands its front at once where animations are not available', () => {
    const el = mount()
    el.toggle({ x: 10, y: 10 })
    expect(el.state.frontPhase).toBe('solid')
    expect(el.dataset.front).toBe('solid')
    el.toggle()
    expect(el.dataset.front).toBe('liquid')
  })

  it('toggle takes a state of its own and a press as its seed', () => {
    const el = mount()
    const state = new ConveySweepState('triage')
    el.state = state
    expect(el.posture).toBe('triage')
    el.toggle({ x: 5, y: 6 })
    expect(state.posture).toBe('deep')
    el.toggle({ x: 5, y: 6 })
    expect(state.seed).toEqual({ x: 5, y: 6 })
  })

  it('hosts its content in a <convey-nucleation> driven by the state\'s nucleation, and Escape leaves triage', () => {
    const el = mount()
    const host = el.shadowRoot!.querySelector('convey-nucleation') as ConveyNucleationElement
    expect(host.state).toBe(el.state.nucleation)
    el.toggle({ x: 1, y: 1 })
    expect(el.posture).toBe('triage')
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
    expect(el.posture).toBe('deep')
    expect(el.getAttribute('posture')).toBe('deep')
    expect(el.dataset.front).toBe('liquid')
  })

  it('refuses a posture that is not one, and a state that is not a ConveySweepState', () => {
    const el = mount()
    expect(() => el.shiftTo('flat' as 'deep')).toThrow(TypeError)
    expect(() => {
      el.state = {} as ConveySweepState
    }).toThrow(TypeError)
  })
})
