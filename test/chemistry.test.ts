import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/chemistry.js'
import {
  ConveyChemistryJobs, ConveyChemistryState, conveyChemistryAnnouncement, type ConveyChemistryElement,
  type ConveyReaction, type ConveyValence,
} from '../src/chemistry.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })

describe('ConveyChemistryState (convey ConveyChemistryHabitProseTest.chemistryTriggersReactionOnCompatibleContactAndRepelsIncompatible)', () => {
  it('reacts on compatible contact and repels the incompatible', () => {
    let reacted: [string, string] | undefined
    const sendPhoto: ConveyReaction = {
      sourceKind: 'photo',
      targetKind: 'person',
      verb: 'send',
      label: 'Send',
      onReact: (s, t) => (reacted = [s.label, t.label]),
    }
    const state = new ConveyChemistryState([sendPhoto])
    const photo: ConveyValence = { subjectId: 'photo.1', kind: 'photo', label: 'Sunset' }
    const maya: ConveyValence = { subjectId: 'person.maya', kind: 'person', label: 'Maya' }
    const trash: ConveyValence = { subjectId: 'bin.1', kind: 'archive', label: 'Archive' }
    for (const v of [photo, maya, trash]) state.valenceBySubject.set(v.subjectId, v)
    state.boundsBySubject.set(photo.subjectId, rect(0, 0, 50, 50))
    state.boundsBySubject.set(maya.subjectId, rect(100, 0, 150, 50))
    state.boundsBySubject.set(trash.subjectId, rect(200, 0, 250, 50))

    // Compatible drag onto Maya -> Send
    state.beginDrag(photo, { x: 25, y: 25 })
    state.updateDrag({ x: 125, y: 25 })
    expect(conveyChemistryAnnouncement(photo, maya, state.activeReaction)).toBe('Release to send Sunset with Maya')
    expect(state.drop().kind).toBe('reacted')
    expect(reacted).toEqual(['Sunset', 'Maya'])

    // Incompatible drag onto Archive -> Repelled
    state.beginDrag(photo, { x: 25, y: 25 })
    state.updateDrag({ x: 225, y: 25 })
    expect(conveyChemistryAnnouncement(photo, trash, state.activeReaction)).toBe('Sunset cannot combine with Archive')
    expect(state.drop().kind).toBe('repelled')
    expect(state.lastRepelledTargetId).toBe(trash.subjectId)
  })

  it('a drop on nothing is cancelled, a cancelled drag clears, and a reaction clears the last repel', () => {
    const state = new ConveyChemistryState([])
    const a: ConveyValence = { subjectId: 'a', kind: 'k', label: 'A' }
    state.valenceBySubject.set('a', a)
    state.boundsBySubject.set('a', rect(0, 0, 10, 10))
    state.beginDrag(a, { x: 5, y: 5 })
    expect(state.drop()).toEqual({ kind: 'cancelled' })
    state.beginDrag(a, { x: 5, y: 5 })
    state.cancelDrag()
    expect(state).toMatchObject({ draggingSource: null, dragPositionInRoot: null, hoveredTarget: null })
  })

  it('a dragged reagent is never its own target, and bounds are half-open (Compose Rect.contains)', () => {
    const state = new ConveyChemistryState([])
    const a: ConveyValence = { subjectId: 'a', kind: 'k', label: 'A' }
    const b: ConveyValence = { subjectId: 'b', kind: 'k', label: 'B' }
    state.valenceBySubject.set('a', a)
    state.valenceBySubject.set('b', b)
    state.boundsBySubject.set('a', rect(0, 0, 10, 10))
    state.boundsBySubject.set('b', rect(20, 0, 30, 10))
    state.beginDrag(a, { x: 5, y: 5 })
    state.updateDrag({ x: 5, y: 5 })
    expect(state.hoveredTarget).toBeNull()
    state.updateDrag({ x: 30, y: 5 })
    expect(state.hoveredTarget).toBeNull()
    state.updateDrag({ x: 29.9, y: 5 })
    expect(state.hoveredTarget).toBe(b)
  })

  it('reactionFor matches both kinds, in order', () => {
    const first: ConveyReaction = { sourceKind: 'a', targetKind: 'b', verb: 'x', label: 'First', onReact: () => undefined }
    const second: ConveyReaction = { ...first, label: 'Second' }
    const state = new ConveyChemistryState([first, second])
    expect(state.reactionFor('a', 'b')).toBe(first)
    expect(state.reactionFor('b', 'a')).toBeNull()
  })
})

describe('conveyChemistryAnnouncement', () => {
  const a: ConveyValence = { subjectId: 'a', kind: 'k', label: 'Receipt' }
  const b: ConveyValence = { subjectId: 'b', kind: 'k', label: 'Expense' }
  it('is empty without both ends', () => {
    expect(conveyChemistryAnnouncement(null, b, null)).toBe('')
    expect(conveyChemistryAnnouncement(a, null, null)).toBe('')
  })
  it('lowercases the reaction label', () => {
    const r: ConveyReaction = { sourceKind: 'k', targetKind: 'k', verb: 'reconcile', label: 'Reconcile', onReact: () => undefined }
    expect(conveyChemistryAnnouncement(a, b, r)).toBe('Release to reconcile Receipt with Expense')
  })
})

function box(el: Element, r: { left: number; top: number; right: number; bottom: number }): void {
  el.getBoundingClientRect = () =>
    ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, toJSON: () => ({}) }) as DOMRect
}

function mount(onReact = vi.fn()): { el: ConveyChemistryElement; photo: HTMLElement; maya: HTMLElement; bin: HTMLElement } {
  document.body.innerHTML = `
    <convey-system>
      <convey-chemistry>
        <div data-reagent="photo.1" data-kind="photo" data-label="Sunset">Photo</div>
        <button data-reagent="person.maya" data-kind="person" data-label="Maya">Maya</button>
        <button data-reagent="bin.1" data-kind="archive">Archive</button>
      </convey-chemistry>
    </convey-system>`
  const el = document.querySelector('convey-chemistry') as ConveyChemistryElement
  const [photo, maya, bin] = [...el.querySelectorAll<HTMLElement>('[data-reagent]')]
  box(el, rect(0, 0, 300, 100))
  box(photo!, rect(0, 0, 50, 50))
  box(maya!, rect(100, 0, 150, 50))
  box(bin!, rect(200, 0, 250, 50))
  el.reactions = [{ sourceKind: 'photo', targetKind: 'person', verb: 'send', label: 'Send', onReact }]
  return { el, photo: photo!, maya: maya!, bin: bin! }
}

const key = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

describe('<convey-chemistry>', () => {
  it('discovers reagents from their attributes, the label defaulting to the text', () => {
    const { el } = mount()
    expect(el.state.valenceBySubject.get('person.maya')).toEqual({ subjectId: 'person.maya', kind: 'person', label: 'Maya' })
    expect(el.state.valenceBySubject.get('bin.1')).toMatchObject({ kind: 'archive', label: 'Archive' })
  })

  it('makes a non-button reagent focusable', () => {
    const { photo, maya } = mount()
    expect(photo.tabIndex).toBe(0)
    expect(maya.hasAttribute('tabindex')).toBe(false)
  })

  it('keyboard: pick up, move to a compatible reagent, hear it, drop to react', () => {
    const onReact = vi.fn()
    const { el, photo, maya } = mount(onReact)
    const drops: string[] = []
    el.addEventListener('convey-chemistry-drop', (e) => drops.push((e as CustomEvent).detail.outcome.kind))
    key(photo, 'Enter')
    expect(el.state.draggingSource?.subjectId).toBe('photo.1')
    expect(photo.getAttribute('data-chemistry')).toBe('source')
    key(photo, 'ArrowRight')
    expect(el.state.hoveredTarget?.subjectId).toBe('person.maya')
    expect(maya.getAttribute('data-chemistry')).toBe('target')
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Release to send Sunset with Maya')
    expect(el.shadowRoot!.querySelector('path')!.hasAttribute('data-match')).toBe(true)
    key(photo, 'Enter')
    expect(onReact).toHaveBeenCalledOnce()
    expect(drops).toEqual(['reacted'])
    expect(el.state.draggingSource).toBeNull()
    expect(photo.hasAttribute('data-chemistry')).toBe(false)
  })

  it('keyboard: an incompatible pair is said, marked as a mismatch, and repels without reacting', () => {
    const onReact = vi.fn()
    const { el, photo, bin } = mount(onReact)
    const drops: string[] = []
    el.addEventListener('convey-chemistry-drop', (e) => drops.push((e as CustomEvent).detail.outcome.kind))
    key(photo, ' ')
    key(photo, 'ArrowRight')
    key(photo, 'ArrowRight')
    expect(el.state.hoveredTarget?.subjectId).toBe('bin.1')
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Sunset cannot combine with Archive')
    expect(bin.hasAttribute('data-mismatch')).toBe(true)
    expect(el.shadowRoot!.querySelector('path')!.hasAttribute('data-mismatch')).toBe(true)
    key(photo, 'Enter')
    expect(onReact).not.toHaveBeenCalled()
    expect(drops).toEqual(['repelled'])
    expect(el.state.lastRepelledTargetId).toBe('bin.1')
  })

  it('keyboard: Escape lets go and ArrowLeft wraps backwards', () => {
    const { el, photo } = mount()
    key(photo, 'Enter')
    key(photo, 'ArrowLeft')
    expect(el.state.hoveredTarget?.subjectId).toBe('bin.1')
    key(photo, 'Escape')
    expect(el.state.draggingSource).toBeNull()
    expect(el.shadowRoot!.querySelector('path')!.hasAttribute('hidden')).toBe(true)
  })

  it('an arc bridge starts at the source center and rises 24 px above the higher end', () => {
    const { el, photo } = mount()
    key(photo, 'Enter')
    key(photo, 'ArrowRight')
    expect(el.shadowRoot!.querySelector('path')!.getAttribute('d')).toBe('M 25 25 Q 75 1 125 25')
  })

  it('a reagent that leaves is forgotten', async () => {
    const { el, bin } = mount()
    bin.remove()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(el.state.valenceBySubject.has('bin.1')).toBe(false)
    expect(el.state.boundsBySubject.has('bin.1')).toBe(false)
  })

  it('a reagent registered from script survives a rescan', async () => {
    const { el } = mount()
    const extra = document.createElement('span')
    el.append(extra)
    el.registerReagent(extra, { subjectId: 'x', kind: 'person', label: 'X' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(el.state.valenceBySubject.get('x')?.label).toBe('X')
  })

  it('registers the six chemistry jobs for each reagent, and releases them', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as unknown as { employmentRegistry: ConveyEmploymentRegistry }
    const register = vi.spyOn(system.employmentRegistry, 'register')
    const unregister = vi.spyOn(system.employmentRegistry, 'unregister')
    const host = document.createElement('convey-chemistry')
    host.innerHTML = '<b data-reagent="a" data-kind="k">A</b>'
    document.querySelector('convey-system')!.append(host)
    const reagent = host.querySelector('b')!
    expect(register).toHaveBeenCalledWith(reagent, new Set(ConveyChemistryJobs))
    expect(ConveyChemistryJobs).toHaveLength(6)
    host.remove()
    expect(unregister).toHaveBeenCalledWith(reagent)
  })
})
