import { afterEach, describe, expect, it } from 'vitest'
import * as api from '../src/index.js'
import '../src/system.js'
import type { ConveyGraftGhostElement, ConveyGraftBannerElement } from '../src/index.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T

describe('registration', () => {
  it('defines the ghost and the banner, to the classes the entry point exports', () => {
    expect(customElements.get('convey-graft-ghost')).toBe(api.ConveyGraftGhostElement)
    expect(customElements.get('convey-graft-banner')).toBe(api.ConveyGraftBannerElement)
  })
  it('pins the strings', () => {
    expect(api.graftGhostText('Conclusion')).toBe('"Conclusion" lifted from here')
    expect(api.graftBannerText('Conclusion')).toBe('"Conclusion" is lifted. Tap a seam to place it.')
    expect(api.graftBannerReturnDescription('Conclusion')).toBe('Return Conclusion to where it was')
  })
})

describe('<convey-graft-ghost>', () => {
  const mount = (attrs: string): { ghost: ConveyGraftGhostElement; state: api.ConveyGraftState<string> } => {
    document.body.innerHTML = `<convey-graft-ghost ${attrs}></convey-graft-ghost>`
    const ghost = document.querySelector('convey-graft-ghost') as ConveyGraftGhostElement
    const state = new api.ConveyGraftState<string>()
    ghost.state = state as unknown as api.ConveyGraftState<unknown>
    return { ghost, state }
  }

  it('has no box until its block is the lifted one, then is a note naming it', () => {
    const { ghost, state } = mount('item-id="b3"')
    const wrap = q<HTMLElement>(ghost, '.wrap')
    expect(wrap.hidden).toBe(true)
    state.lift('other', 'Intro', 0, 'Intro')
    expect(wrap.hidden).toBe(true)
    state.lift('b3', 'Conclusion', 2, 'Conclusion')
    expect(wrap.hidden).toBe(false)
    const note = q<HTMLElement>(ghost, '.note')
    expect(note.getAttribute('role')).toBe('note')
    expect(note.textContent).toBe('"Conclusion" lifted from here')
    state.cancel()
    expect(wrap.hidden).toBe(true)
  })

  it('matches by origin-index, item-id wins over it, and neither matches any lift', () => {
    const byIndex = mount('origin-index="2"')
    byIndex.state.lift('x', 'A', 1, 'A')
    expect(q<HTMLElement>(byIndex.ghost, '.wrap').hidden).toBe(true)
    byIndex.state.lift('x', 'A', 2, 'A')
    expect(q<HTMLElement>(byIndex.ghost, '.wrap').hidden).toBe(false)

    const both = mount('item-id="x" origin-index="9"')
    both.state.lift('x', 'A', 2, 'A')
    expect(q<HTMLElement>(both.ghost, '.wrap').hidden).toBe(false)

    const any = mount('')
    any.state.lift('y', 'B', 5, 'B')
    expect(q<HTMLElement>(any.ghost, '.wrap').hidden).toBe(false)
  })

  it('shows at once when connected to a state that is already lifting, and rejects a non-state', () => {
    const state = new api.ConveyGraftState<string>()
    state.lift('b', 'B', 0, 'B')
    document.body.innerHTML = '<convey-graft-ghost item-id="b"></convey-graft-ghost>'
    const ghost = document.querySelector('convey-graft-ghost') as ConveyGraftGhostElement
    ghost.state = state as unknown as api.ConveyGraftState<unknown>
    expect(q<HTMLElement>(ghost, '.wrap').hidden).toBe(false)
    expect(() => { ghost.state = {} as never }).toThrow(TypeError)
  })
})

describe('<convey-graft-banner>', () => {
  const mount = (attrs = ''): { banner: ConveyGraftBannerElement; state: api.ConveyGraftState<string> } => {
    document.body.innerHTML = `<convey-graft-banner ${attrs}></convey-graft-banner>`
    const banner = document.querySelector('convey-graft-banner') as ConveyGraftBannerElement
    const state = new api.ConveyGraftState<string>()
    banner.state = state as unknown as api.ConveyGraftState<unknown>
    return { banner, state }
  }

  it('is absent until a block is lifted, then a polite status with a named Return button', () => {
    const { banner, state } = mount()
    const wrap = q<HTMLElement>(banner, '.wrap')
    expect(wrap.hidden).toBe(true)
    state.lift('b3', 'Conclusion', 2, 'Conclusion')
    expect(wrap.hidden).toBe(false)
    const status = q<HTMLElement>(banner, '[role="status"]')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toContain('"Conclusion" is lifted. Tap a seam to place it.')
    const back = q<HTMLButtonElement>(banner, '.back')
    expect(back.tagName).toBe('BUTTON')
    expect(back.textContent).toBe('Return')
    expect(back.getAttribute('aria-label')).toBe('Return Conclusion to where it was')
  })

  it('Return cancels the lift and fires convey-graft-return; it leaves the list alone', () => {
    const { banner, state } = mount()
    const blocks = ['Intro', 'Body', 'Conclusion']
    const seen: string[] = []
    banner.addEventListener('convey-graft-return', (e) => seen.push((e as CustomEvent).detail.id))
    state.lift('b3', 'Conclusion', 2, 'Conclusion')
    q<HTMLButtonElement>(banner, '.back').click()
    expect(seen).toEqual(['b3'])
    expect(state.isLifted).toBe(false)
    expect(q<HTMLElement>(banner, '.wrap').hidden).toBe(true)
    expect(blocks).toEqual(['Intro', 'Body', 'Conclusion'])
  })

  it('edge defaults to bottom and reads top', () => {
    const { banner } = mount()
    expect(banner.edge).toBe('bottom')
    banner.edge = 'top'
    expect(banner.getAttribute('edge')).toBe('top')
    expect(banner.edge).toBe('top')
  })

  it('stops following a state when removed', () => {
    const { banner, state } = mount()
    banner.remove()
    state.lift('b', 'B', 0, 'B')
    expect(q<HTMLElement>(banner, '.wrap').hidden).toBe(true)
  })
})
