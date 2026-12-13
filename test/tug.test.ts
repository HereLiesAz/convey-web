import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/tug.js'
import {
  ConveyTugState, ConveyTugJobs, conveyTugAnnouncement, conveyTugOffset, type ConveyTugElement,
  TUG_HOVER_TENSION, TUG_PRESS_TENSION,
} from '../src/tug.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('conveyTugOffset (convey ConveyTugTest.tugOffsetPullsDependentTowardSourceAndCapsDisplacement)', () => {
  it('pulls toward the source, scaled by tension, capped by distance', () => {
    const dep = { x: 0, y: 0 }
    const src = { x: 100, y: 0 }
    expect(conveyTugOffset(dep, src, 0, 16)).toEqual({ x: 0, y: 0 })
    const half = conveyTugOffset(dep, src, 0.5, 16)
    expect(half.x).toBeCloseTo(8, 2)
    expect(half.y).toBeCloseTo(0, 2)
    const close = conveyTugOffset({ x: 0, y: 0 }, { x: 20, y: 0 }, 1, 16)
    expect(close.x).toBeCloseTo(5, 2)
  })

  it('does nothing at zero tension, zero cap or on top of the source', () => {
    expect(conveyTugOffset({ x: 0, y: 0 }, { x: 10, y: 10 }, 0, 8)).toEqual({ x: 0, y: 0 })
    expect(conveyTugOffset({ x: 0, y: 0 }, { x: 10, y: 10 }, 1, 0)).toEqual({ x: 0, y: 0 })
    expect(conveyTugOffset({ x: 5, y: 5 }, { x: 5, y: 5 }, 1, 8)).toEqual({ x: 0, y: 0 })
  })

  it('clamps tension into 0..1 and follows the direction on both axes', () => {
    const o = conveyTugOffset({ x: 0, y: 0 }, { x: 30, y: 40 }, 5, 8)
    expect(Math.hypot(o.x, o.y)).toBeCloseTo(8, 4)
    expect(o.x / o.y).toBeCloseTo(0.75, 4)
    const up = conveyTugOffset({ x: 0, y: 100 }, { x: 0, y: 0 }, 1, 8)
    expect(up.y).toBeCloseTo(-8, 4)
  })
})

describe('ConveyTugState (convey ConveyTugTest.tugImportsThreadLinksAsSingleRelationalGraph)', () => {
  it('imports thread links as one relational graph', () => {
    const tug = new ConveyTugState()
    tug.importThreadLinks(
      [
        { fromId: 'proj.1', toId: 'hook.1' },
        { fromId: 'proj.1', toId: 'key.1' },
      ],
      (id) => (id === 'hook.1' ? 'Billing webhook' : 'Auth key'),
    )
    const deps = tug.dependentsOf('proj.1').sort((a, b) => a.label.localeCompare(b.label))
    expect(deps).toHaveLength(2)
    expect(conveyTugAnnouncement(deps.slice(0, 1), deps.slice(1))).toBe(
      'Affects 2 items (1 off screen): Auth key, Billing webhook',
    )
  })

  it('engages, clamps tension and releases only its own source', () => {
    const tug = new ConveyTugState()
    tug.engage('a', 2, false)
    expect(tug).toMatchObject({ activeSourceId: 'a', tension: 1, activeReversible: false })
    tug.release('b')
    expect(tug.activeSourceId).toBe('a')
    tug.release('a')
    expect(tug).toMatchObject({ activeSourceId: null, tension: 0 })
  })

  it('refuses blank ids', () => {
    const tug = new ConveyTugState()
    expect(() => tug.engage(' ', 1)).toThrow('sourceId must not be blank')
    expect(() => tug.registerDependent({ dependentId: '', parentId: 'a', label: 'x' })).toThrow('dependentId')
    expect(() => tug.registerDependent({ dependentId: 'a', parentId: ' ', label: 'x' })).toThrow('parentId')
  })

  it('unregistering forgets the link and its bounds', () => {
    const tug = new ConveyTugState()
    tug.registerDependent({ dependentId: 'd', parentId: 'p', label: 'D' })
    tug.setDependentBounds('d', { center: { x: 1, y: 1 }, onScreen: true })
    expect(tug.isVisible('d')).toBe(true)
    tug.unregisterDependent('d')
    expect(tug.dependentsOf('p')).toEqual([])
    expect(tug.isVisible('d')).toBe(false)
  })
})

describe('conveyTugAnnouncement', () => {
  const link = (id: string) => ({ dependentId: id, parentId: 'p', label: id.toUpperCase() })
  it('is empty with nothing affected', () => {
    expect(conveyTugAnnouncement([], [])).toBe('')
  })
  it('counts, pluralises, previews three and notes off-screen ones', () => {
    expect(conveyTugAnnouncement([link('a')], [])).toBe('Affects 1 item: A')
    expect(conveyTugAnnouncement([link('a'), link('b'), link('c'), link('d')], [link('e')])).toBe(
      'Affects 5 items (1 off screen): A, B, C',
    )
  })
})

function mount(): ConveyTugElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-tug>
        <button data-tug-source="project">Delete</button>
        <button data-tug-source="keep" data-tug-reversible="false">Wipe</button>
        <p data-tug-dependent="b1" data-tug-of="project" data-tug-label="Build 1">Build 1</p>
        <p data-tug-dependent="h1" data-tug-of="project">Billing webhook</p>
      </convey-tug>
    </convey-system>`
  return document.querySelector('convey-tug') as ConveyTugElement
}

describe('<convey-tug>', () => {
  it('discovers dependents, labelled by attribute or text', () => {
    const el = mount()
    expect(el.state.dependentsOf('project').map((l) => l.label)).toEqual(['Build 1', 'Billing webhook'])
  })

  it('hover applies light tension, press full, leaving releases', () => {
    const el = mount()
    const button = el.querySelector<HTMLElement>('[data-tug-source="project"]')!
    button.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(el.state).toMatchObject({ activeSourceId: 'project', tension: TUG_HOVER_TENSION })
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(el.state.tension).toBe(TUG_PRESS_TENSION)
    window.dispatchEvent(new Event('pointerup'))
    expect(el.state.tension).toBe(TUG_HOVER_TENSION)
    button.dispatchEvent(new Event('pointerout', { bubbles: true }))
    expect(el.state.activeSourceId).toBeNull()
  })

  it('focus engages and blur releases; Enter presses', () => {
    const el = mount()
    const button = el.querySelector<HTMLElement>('[data-tug-source="project"]')!
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    expect(el.state.tension).toBe(TUG_HOVER_TENSION)
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.state.tension).toBe(TUG_PRESS_TENSION)
    button.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
    expect(el.state.tension).toBe(TUG_HOVER_TENSION)
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    expect(el.state.activeSourceId).toBeNull()
  })

  it('an irreversible source draws a solid filament, a reversible one dashes', () => {
    const el = mount()
    const wipe = el.querySelector<HTMLElement>('[data-tug-source="keep"]')!
    wipe.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(el.state.activeReversible).toBe(false)
    el.querySelector('[data-tug-source="project"]')!.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(el.state.activeReversible).toBe(true)
  })

  it('announces the blast radius while engaged (jsdom has no layout: all count as off screen)', () => {
    const el = mount()
    el.querySelector('[data-tug-source="project"]')!.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Affects 2 items (2 off screen): Build 1, Billing webhook')
    el.state.release()
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('')
  })

  it('shows a +N pill for dependents off screen (all of them, with no layout) and reports a press', () => {
    const el = mount()
    el.state.registerDependent({ dependentId: 'far', parentId: 'project', label: 'Far away' })
    const jump = vi.fn()
    el.onJumpToOffscreen = jump
    const events: unknown[] = []
    el.addEventListener('convey-tug-jump', (e) => events.push((e as CustomEvent).detail.link.dependentId))
    el.state.engage('project', 1)
    const pill = el.shadowRoot!.querySelector<HTMLButtonElement>('button')!
    expect(pill.hidden).toBe(false)
    expect(pill.textContent).toBe('+3')
    expect(pill.getAttribute('aria-label')).toBe('3 more affected off screen')
    pill.click()
    expect(events).toEqual(['b1'])
    expect(jump).toHaveBeenCalledOnce()
    el.state.release()
    expect(pill.hidden).toBe(true)
  })

  it('drops a dependent whose element is removed', () => {
    const el = mount()
    el.querySelector('[data-tug-dependent="b1"]')!.remove()
    return new Promise<void>((resolve) => setTimeout(resolve, 0)).then(() => {
      expect(el.state.dependentsOf('project').map((l) => l.dependentId)).toEqual(['h1'])
    })
  })

  it('registers the tug jobs for each dependent', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as unknown as { employmentRegistry: ConveyEmploymentRegistry }
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const host = document.createElement('convey-tug')
    host.innerHTML = '<p data-tug-dependent="d" data-tug-of="p">D</p>'
    document.querySelector('convey-system')!.append(host)
    expect(register).toHaveBeenCalledWith(host.querySelector('p'), new Set(ConveyTugJobs))
    expect(ConveyTugJobs).toHaveLength(6)
  })
})
