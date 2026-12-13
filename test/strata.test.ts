import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/strata.js'
import {
  ConveyStrataState,
  strataDescription,
  strataScale,
  type ConveyStrataElement,
} from '../src/strata.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const stratum = (id: string, label: string, value: string) => ({ id, label, value })
const threeLayers = () => {
  const state = new ConveyStrataState(stratum('r1', 'Initial', 'Hello'))
  state.commitRevision(stratum('r2', 'Expanded', 'Hello world'))
  state.commitRevision(stratum('r3', 'Final', 'Hello brave world'))
  return state
}

describe('ConveyStrataState (convey strataPromotesOlderRevisionAndRestoresGhostNewer)', () => {
  it('promotes an older revision and restores the Ghost newer ones', () => {
    const state = threeLayers()
    expect(state.current.id).toBe('r3')
    state.promote(0)
    expect(state.current.id).toBe('r1')
    expect(state.ghostNewer.map((g) => g.id)).toEqual(['r2', 'r3'])
    expect(state.restoreGhostNewer()).toBe(true)
    expect(state.current.id).toBe('r3')
    expect(state.ghostNewer).toHaveLength(0)
  })

  it('a commit makes the newest current and drops the Ghost', () => {
    const state = threeLayers()
    state.promote(1)
    expect(state.ghostNewer.map((g) => g.id)).toEqual(['r3'])
    state.commitRevision(stratum('r4', 'Edited', 'x'))
    expect(state.ghostNewer).toHaveLength(0)
    expect(state.current.id).toBe('r4')
    // convey does not truncate the stack on promote: r3 is still a layer, under r4.
    expect(state.layers.map((l) => l.id)).toEqual(['r1', 'r2', 'r3', 'r4'])
    expect(state.activeIndex).toBe(3)
  })

  it('clamps promote into the stack, folds the fan, and keeps an old Ghost on promoting the newest', () => {
    const state = threeLayers()
    state.toggleFan()
    expect(state.fanned).toBe(true)
    state.promote(99)
    expect(state.activeIndex).toBe(2)
    expect(state.fanned).toBe(false)
    expect(state.ghostNewer).toHaveLength(0)
    state.promote(-5)
    expect(state.activeIndex).toBe(0)
    expect(state.ghostNewer.map((g) => g.id)).toEqual(['r2', 'r3'])
    state.promote(2)
    expect(state.ghostNewer.map((g) => g.id)).toEqual(['r2', 'r3'])
  })

  it('has nothing to restore at first, and starts folded on the only stratum', () => {
    const state = new ConveyStrataState(stratum('r1', 'Initial', 'Hello'))
    expect(state.restoreGhostNewer()).toBe(false)
    expect([state.activeIndex, state.fanned, state.layers.length]).toEqual([0, false, 1])
  })

  it('describes and scales as convey does', () => {
    expect(strataDescription('Final', 3)).toBe('Revision Final, 3 strata')
    expect(strataScale(true, 'full')).toBe(0.985)
    expect(strataScale(true, 'economy')).toBe(0.985)
    expect(strataScale(true, 'rest')).toBe(1)
    expect(strataScale(false, 'full')).toBe(1)
  })
})

describe('<convey-strata>', () => {
  const mount = () => {
    document.body.innerHTML = '<convey-system><convey-strata></convey-strata></convey-system>'
    const el = document.querySelector('convey-strata') as ConveyStrataElement<string>
    el.state = threeLayers()
    return el
  }
  const $ = (el: ConveyStrataElement<string>, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement
  const fan = (el: ConveyStrataElement<string>) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.fan button')]

  it('shows the current stratum, the counter and the announcement', () => {
    const el = mount()
    expect($(el, '.content').textContent).toBe('Hello brave world')
    expect($(el, '.toggle').textContent).toBe('Strata (3/3)')
    expect($(el, '.toggle').getAttribute('aria-label')).toBe('Fan revision strata')
    expect($(el, '.status').textContent).toBe('Revision Final, 3 strata')
    expect(($(el, '.restore') as HTMLElement).hidden).toBe(true)
    expect(($(el, '.fan') as HTMLElement).hidden).toBe(true)
  })

  it('renders through render(), with strings or nodes', () => {
    const el = mount()
    el.render = (s) => {
      const b = document.createElement('b')
      b.textContent = s.value.toUpperCase()
      return b
    }
    expect($(el, '.content').innerHTML).toBe('<b>HELLO BRAVE WORLD</b>')
  })

  it('fans, promotes an older stratum, holds the newer as a Ghost and restores it', () => {
    const el = mount()
    const seen: number[] = []
    el.addEventListener('convey-strata-change', (e) => seen.push((e as CustomEvent).detail.activeIndex))
    $(el, '.toggle').click()
    expect($(el, '.toggle').getAttribute('aria-label')).toBe('Fold strata')
    expect($(el, '.toggle').getAttribute('aria-expanded')).toBe('true')
    expect(fan(el).map((b) => b.textContent)).toEqual(['○ Initial', '○ Expanded', '● Final'])
    expect(fan(el)[2]!.getAttribute('aria-current')).toBe('true')
    fan(el)[0]!.click()
    expect($(el, '.content').textContent).toBe('Hello')
    expect($(el, '.toggle').textContent).toBe('Strata (1/3)')
    expect(($(el, '.fan') as HTMLElement).hidden).toBe(true)
    expect($(el, '.restore').textContent).toBe('Restore newer (2)')
    expect($(el, '.status').textContent).toBe('Revision Initial, 3 strata')
    $(el, '.restore').click()
    expect($(el, '.content').textContent).toBe('Hello brave world')
    expect(($(el, '.restore') as HTMLElement).hidden).toBe(true)
    expect(seen).toEqual([2, 0, 2])
  })

  it('follows a revision committed from outside', () => {
    const el = mount()
    el.state!.commitRevision(stratum('r4', 'Edited', 'Hello again'))
    expect($(el, '.content').textContent).toBe('Hello again')
    expect($(el, '.toggle').textContent).toBe('Strata (4/4)')
  })

  it('hands focus back to the header when promoting folds the fan', () => {
    const el = mount()
    document.body.append(el)
    $(el, '.toggle').click()
    fan(el)[1]!.focus()
    fan(el)[1]!.click()
    expect(el.shadowRoot!.activeElement).toBe($(el, '.toggle'))
  })
})
