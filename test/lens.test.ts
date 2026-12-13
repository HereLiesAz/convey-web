import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/lens.js'
import { ConveyLensState, lensScale, type ConveyLensElement } from '../src/lens.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyLensState (convey ConveyExplorationTest.lensSpotlightsOneAttributeAndRecedesOthers)', () => {
  it('spotlights one attribute and recedes the others', () => {
    const lens = new ConveyLensState()
    expect(lens.isHighlighted('Battery')).toBe(false)
    lens.toggle('Battery')
    expect(lens.isHighlighted('Battery')).toBe(true)
    expect(lens.isReceded('Weight')).toBe(true)
    lens.toggle('Battery')
    expect(lens.isReceded('Weight')).toBe(false)
  })

  it('focus sets, clear unsets, and nothing is receded while nothing is active', () => {
    const lens = new ConveyLensState()
    lens.focus('A')
    lens.focus('B')
    expect(lens.activeAttribute).toBe('B')
    expect(lens.isReceded('A')).toBe(true)
    expect(lens.isReceded('B')).toBe(false)
    lens.clear()
    expect(lens.activeAttribute).toBeNull()
    expect(lens.isReceded('A')).toBe(false)
  })

  it('notifies only on a real change', () => {
    const lens = new ConveyLensState()
    let n = 0
    lens.onChange(() => n++)
    lens.clear()
    lens.focus('A')
    lens.focus('A')
    lens.toggle('A')
    expect(n).toBe(2)
  })
})

describe('lensScale', () => {
  it('is convey 1.08 / 0.94 / 1, and 1 at rest', () => {
    expect(lensScale(true, false, 'full')).toBe(1.08)
    expect(lensScale(false, true, 'full')).toBe(0.94)
    expect(lensScale(false, false, 'full')).toBe(1)
    expect(lensScale(true, false, 'economy')).toBe(1.08)
    expect(lensScale(true, false, 'rest')).toBe(1)
    expect(lensScale(false, true, 'rest')).toBe(1)
  })
})

describe('<convey-lens>', () => {
  const mount = () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-lens attribute-names="Battery, Weight">
          <article><span data-lens-attribute="Battery">20 h</span><span data-lens-attribute="Weight">1.2 kg</span></article>
          <article><span data-lens-attribute="Battery">14 h</span><span data-lens-attribute="Weight">0.9 kg</span></article>
        </convey-lens>
      </convey-system>`
    return document.querySelector('convey-lens') as ConveyLensElement
  }
  const buttons = (el: ConveyLensElement) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]

  it('renders one named button per attribute and toggles through them', () => {
    const el = mount()
    const [battery, weight] = buttons(el)
    expect(buttons(el).map((b) => b.textContent)).toEqual(['Battery', 'Weight'])
    expect(battery!.getAttribute('aria-label')).toBe('Spotlight Battery across catalog')
    const events: unknown[] = []
    el.addEventListener('convey-lens-change', (e) => events.push((e as CustomEvent).detail.attribute))
    battery!.click()
    expect(el.active).toBe('Battery')
    expect(el.getAttribute('active')).toBe('Battery')
    expect(battery!.getAttribute('aria-label')).toBe('Clear Battery spotlight')
    expect(weight!.getAttribute('aria-label')).toBe('Spotlight Weight across catalog')
    const slots = [...el.querySelectorAll<HTMLElement>('[data-lens-attribute]')]
    expect(slots.filter((s) => s.dataset.lens === 'highlighted')).toHaveLength(2)
    expect(slots.filter((s) => s.dataset.lens === 'receded')).toHaveLength(2)
    battery!.click()
    expect(el.hasAttribute('active')).toBe(false)
    expect(slots.every((s) => s.dataset.lens === undefined)).toBe(true)
    expect(events).toEqual(['Battery', null])
  })

  it('follows the active attribute and a shared state', () => {
    const el = mount()
    el.setAttribute('active', 'Weight')
    expect(el.state.activeAttribute).toBe('Weight')
    const shared = new ConveyLensState()
    el.state = shared
    shared.focus('Battery')
    expect(el.getAttribute('active')).toBe('Battery')
  })

  it('scales the slots (convey numbers) and outlines the highlighted one', () => {
    const el = mount()
    el.active = 'Battery'
    const slots = [...el.querySelectorAll<HTMLElement>('[data-lens-attribute]')]
    const hi = slots.find((s) => s.dataset.lensAttribute === 'Battery')!
    const lo = slots.find((s) => s.dataset.lensAttribute === 'Weight')!
    expect(hi.style.transform).toBe('scale(1.08)')
    expect(hi.style.boxShadow).toContain('inset 0 0 0 1px')
    expect(lo.style.transform).toBe('scale(0.94)')
  })

  it('registers its four jobs with the system employment registry, and releases them', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as unknown as { employmentRegistry: ConveyEmploymentRegistry }
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const unregister = vi.spyOn(system.employmentRegistry, 'unregister')
    const el = document.createElement('convey-lens')
    document.querySelector('convey-system')!.append(el)
    expect(register).toHaveBeenCalledWith(el, new Set(['report', 'group', 'locate', 'invite']))
    el.remove()
    expect(unregister).toHaveBeenCalledWith(el)
  })
})
