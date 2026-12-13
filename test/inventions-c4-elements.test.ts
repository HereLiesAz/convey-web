import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from '../src/index.js'
import '../src/system.js'
import type {
  ConveyMarginElement, ConveyFidelityElement, ConveyScopeBlockElement, ConveyScopeElement, ConveyGraftSeamElement,
  ConveyNucleationElement, ConveyBurnElement,
} from '../src/index.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const q = <T extends Element>(host: Element, sel: string): T => host.shadowRoot!.querySelector(sel) as T

describe('registration', () => {
  it('defines every tag, to the class the entry point exports', () => {
    expect(customElements.get('convey-margin')).toBe(api.ConveyMarginElement)
    expect(customElements.get('convey-fidelity')).toBe(api.ConveyFidelityElement)
    expect(customElements.get('convey-scope')).toBe(api.ConveyScopeElement)
    expect(customElements.get('convey-scope-block')).toBe(api.ConveyScopeBlockElement)
    expect(customElements.get('convey-graft-seam')).toBe(api.ConveyGraftSeamElement)
    expect(customElements.get('convey-graft')).toBe(api.ConveyGraftElement)
    expect(customElements.get('convey-nucleation')).toBe(api.ConveyNucleationElement)
    expect(customElements.get('convey-burn')).toBe(api.ConveyBurnElement)
  })
})

describe('<convey-margin>', () => {
  const mount = (): ConveyMarginElement => {
    document.body.innerHTML = '<convey-margin block-id="p1"><p>Prose</p></convey-margin>'
    return document.querySelector('convey-margin') as ConveyMarginElement
  }

  it('shows no tick and no thread without notes', () => {
    const m = mount()
    expect(q<HTMLElement>(m, '.tick').hidden).toBe(true)
    expect(q<HTMLElement>(m, '.thread').hidden).toBe(true)
    expect(m.open).toBe(false)
  })

  it('a quiet tick reading "│ n" opens and closes the thread in place, naming itself as convey does', () => {
    const m = mount()
    m.notes = [
      { id: 'n1', author: 'Ada', body: 'Cut this.' },
      { id: 'n2', author: 'Bo', body: 'Agreed.' },
    ]
    const tick = q<HTMLButtonElement>(m, '.tick')
    const thread = q<HTMLElement>(m, '.thread')
    expect(tick.hidden).toBe(false)
    expect(tick.tagName).toBe('BUTTON')
    expect(tick.textContent).toBe('│ 2')
    expect(tick.getAttribute('aria-label')).toBe('Open 2 margin notes')
    expect(tick.getAttribute('aria-live')).toBe('polite')
    expect(tick.getAttribute('aria-expanded')).toBe('false')
    expect(thread.hidden).toBe(true)

    const events: boolean[] = []
    m.addEventListener('convey-margin-toggle', (e) => events.push((e as CustomEvent).detail.open))
    tick.click()
    expect(m.open).toBe(true)
    expect(thread.hidden).toBe(false)
    expect(thread.textContent).toBe('Ada: Cut this.Bo: Agreed.')
    expect(thread.getAttribute('role')).toBe('region')
    expect(tick.getAttribute('aria-label')).toBe('Close 2 margin notes')
    expect(tick.getAttribute('aria-expanded')).toBe('true')

    tick.click()
    expect(m.open).toBe(false)
    expect(thread.hidden).toBe(true)
    expect(events).toEqual([true, false])
  })

  it('a shared state keeps blocks independent, and closeAll closes the open ones', () => {
    document.body.innerHTML = '<convey-margin block-id="a"></convey-margin><convey-margin block-id="b"></convey-margin>'
    const [a, b] = [...document.querySelectorAll('convey-margin')] as ConveyMarginElement[]
    const state = new api.ConveyMarginState()
    for (const m of [a!, b!]) {
      m.state = state
      m.notes = [{ id: 'x', author: 'A', body: 'b' }]
    }
    q<HTMLButtonElement>(a!, '.tick').click()
    expect(a!.open).toBe(true)
    expect(b!.open).toBe(false)
    state.toggle('b')
    expect(b!.open).toBe(true)
    state.closeAll()
    expect(a!.open).toBe(false)
    expect(q<HTMLElement>(b!, '.thread').hidden).toBe(true)
  })

  it('removing the notes closes the thread (nothing to show)', () => {
    const m = mount()
    m.notes = [{ id: 'x', author: 'A', body: 'b' }]
    q<HTMLButtonElement>(m, '.tick').click()
    m.notes = []
    expect(m.open).toBe(false)
    expect(q<HTMLElement>(m, '.thread').hidden).toBe(true)
    expect(q<HTMLElement>(m, '.tick').hidden).toBe(true)
  })

  it('renders note text as text, not markup', () => {
    const m = mount()
    m.notes = [{ id: 'x', author: '<b>A</b>', body: '<img src=x onerror=alert(1)>' }]
    expect(q<HTMLElement>(m, '.thread').querySelector('img, b')).toBeNull()
  })

  it('registers its jobs into the registry a surrounding element provides, and unregisters on removal', () => {
    document.body.innerHTML = ''
    const root = document.createElement('div')
    const registry = new api.ConveyEmploymentRegistry()
    const register = vi.spyOn(registry, 'register')
    const unregister = vi.spyOn(registry, 'unregister')
    api.provideEmploymentRegistry(root, registry)
    document.body.append(root)
    const m = document.createElement('convey-margin')
    root.append(m)
    expect(register).toHaveBeenCalledTimes(1)
    expect([...(register.mock.calls[0]![1] as Set<string>)].sort()).toEqual(['confirm', 'group', 'invite', 'locate', 'report'])
    m.remove()
    expect(unregister).toHaveBeenCalledWith(m)
  })

  it('an upgraded-late element keeps properties set before definition', () => {
    const el = document.createElement('convey-margin') as ConveyMarginElement
    ;(el as unknown as { notes: unknown }).notes = [{ id: 'x', author: 'A', body: 'b' }]
    el.setAttribute('block-id', 'late')
    document.body.append(el)
    expect(q<HTMLElement>(el, '.tick').textContent).toBe('│ 1')
  })
})

describe('<convey-fidelity>', () => {
  const mount = (attrs = ''): ConveyFidelityElement => {
    document.body.innerHTML = `<convey-fidelity ${attrs}><pre slot="raw">**b**</pre><strong slot="rendered">b</strong></convey-fidelity>`
    return document.querySelector('convey-fidelity') as ConveyFidelityElement
  }

  it('starts rendered, with the raw face out of the tree, and a button named for the switch', () => {
    const f = mount()
    expect(f.isRaw).toBe(false)
    expect(q<HTMLElement>(f, '.raw').hidden).toBe(true)
    expect(q<HTMLElement>(f, '.rendered').hidden).toBe(false)
    const button = q<HTMLButtonElement>(f, '.toggle')
    expect(button.tagName).toBe('BUTTON')
    expect(button.textContent).toBe('Rendered · tap for Raw')
    expect(button.getAttribute('aria-label')).toBe('Switch to raw view')
  })

  it('the switch toggles the faces and says so; the event reports the value', () => {
    const f = mount()
    const seen: Array<[number, boolean]> = []
    f.addEventListener('convey-fidelity-change', (e) => seen.push([(e as CustomEvent).detail.fidelity, (e as CustomEvent).detail.isRaw]))
    const button = q<HTMLButtonElement>(f, '.toggle')
    button.click()
    expect(f.isRaw).toBe(true)
    expect(q<HTMLElement>(f, '.raw').hidden).toBe(false)
    expect(q<HTMLElement>(f, '.rendered').hidden).toBe(true)
    expect(button.textContent).toBe('Raw · tap for Rendered')
    expect(button.getAttribute('aria-label')).toBe('Switch to rendered view')
    button.click()
    expect(seen).toEqual([[0, true], [1, false]])
  })

  it('fidelity attribute and property set the value; below one half is raw', () => {
    const f = mount('fidelity="0.2"')
    expect(f.isRaw).toBe(true)
    expect(f.fidelity).toBeCloseTo(0.2)
    f.adjustTo(0.8)
    expect(f.isRaw).toBe(false)
    f.fidelity = 0.1
    expect(f.isRaw).toBe(true)
    f.setAttribute('fidelity', '5')
    expect(f.fidelity).toBe(1)
  })

  it('leaves the surrounding page alone: the faces keep their nodes (a caret in them survives a toggle)', () => {
    const f = mount()
    const raw = f.querySelector('[slot="raw"]')
    f.toggle()
    f.toggle()
    expect(f.querySelector('[slot="raw"]')).toBe(raw)
  })
})

describe('<convey-scope-block>', () => {
  const mount = (): { scope: ConveyScopeElement; blocks: ConveyScopeBlockElement[] } => {
    document.body.innerHTML = `
      <convey-scope>
        <convey-scope-block block-id="b1" landmark="1. Intro"><p>one</p></convey-scope-block>
        <convey-scope-block block-id="b2" landmark="2. Method"><textarea></textarea></convey-scope-block>
        <convey-scope-block block-id="b3" landmark="3. Result"><p>three</p></convey-scope-block>
      </convey-scope>`
    return {
      scope: document.querySelector('convey-scope') as ConveyScopeElement,
      blocks: [...document.querySelectorAll('convey-scope-block')] as ConveyScopeBlockElement[],
    }
  }

  it('all open at rest: groups named by their landmark, nothing compressed', () => {
    const { blocks } = mount()
    for (const b of blocks) {
      expect(b.scopeState).toBe('open')
      expect(q<HTMLElement>(b, '.frame').getAttribute('role')).toBe('group')
      expect(q<HTMLElement>(b, '.content').hidden).toBe(false)
    }
    expect(q<HTMLElement>(blocks[0]!, '.frame').getAttribute('aria-label')).toBe('1. Intro')
  })

  it('pressing a block focuses it and compresses the others to buttons carrying their landmark', () => {
    const { scope, blocks } = mount()
    q<HTMLElement>(blocks[1]!, '.frame').click()
    expect(scope.state.focusedBlockId).toBe('b2')
    expect(blocks.map((b) => b.scopeState)).toEqual(['landmark', 'focused', 'landmark'])
    const compressed = q<HTMLElement>(blocks[0]!, '.frame')
    expect(compressed.getAttribute('role')).toBe('button')
    expect(compressed.getAttribute('aria-label')).toBe('1. Intro')
    expect(compressed.tabIndex).toBe(0)
    expect(q<HTMLElement>(blocks[0]!, '.content').hidden).toBe(true)
    expect(q<HTMLElement>(blocks[0]!, '.landmark').hidden).toBe(false)
    expect(q<HTMLElement>(blocks[0]!, '.landmark').textContent).toBe('1. Intro')
    expect(q<HTMLElement>(blocks[1]!, '.frame').getAttribute('aria-current')).toBe('true')
    expect(q<HTMLElement>(blocks[1]!, '.content').hidden).toBe(false)
    expect(q<HTMLElement>(blocks[0]!, '.status').textContent).toBe('landmark')
  })

  it('pressing the focused block clears the scope; pressing a landmark moves focus there', () => {
    const { scope, blocks } = mount()
    q<HTMLElement>(blocks[1]!, '.frame').click()
    q<HTMLElement>(blocks[0]!, '.frame').click()
    expect(scope.state.focusedBlockId).toBe('b1')
    q<HTMLElement>(blocks[0]!, '.frame').click()
    expect(scope.state.focusedBlockId).toBeNull()
    expect(blocks.map((b) => b.scopeState)).toEqual(['open', 'open', 'open'])
  })

  it('Enter and Space on a landmark focus it; Escape clears a focused block', () => {
    const { scope, blocks } = mount()
    q<HTMLElement>(blocks[1]!, '.frame').click()
    q<HTMLElement>(blocks[2]!, '.frame').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(scope.state.focusedBlockId).toBe('b3')
    q<HTMLElement>(blocks[2]!, '.frame').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(scope.state.focusedBlockId).toBeNull()
  })

  it('pressing a field inside a block focuses it and never clears it (the web addition)', () => {
    const { scope, blocks } = mount()
    const field = blocks[1]!.querySelector('textarea')!
    field.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(scope.state.focusedBlockId).toBe('b2')
    field.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(scope.state.focusedBlockId).toBe('b2')
  })

  it('focus moving into a block focuses it', () => {
    const { scope, blocks } = mount()
    blocks[1]!.querySelector('textarea')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }))
    expect(scope.state.focusedBlockId).toBe('b2')
  })

  it('a block with no scope around it keeps a state of its own, and an assigned state wins', () => {
    document.body.innerHTML = '<convey-scope-block block-id="solo" landmark="Solo"><p>x</p></convey-scope-block>'
    const b = document.querySelector('convey-scope-block') as ConveyScopeBlockElement
    q<HTMLElement>(b, '.frame').click()
    expect(b.scopeState).toBe('focused')
    const other = new api.ConveyScopeState('else')
    b.state = other
    expect(b.scopeState).toBe('landmark')
  })

  it('announces the change of state and fires convey-scope-change', () => {
    const { blocks } = mount()
    const seen: Array<string | null> = []
    document.addEventListener('convey-scope-change', (e) => seen.push((e as CustomEvent).detail.focusedBlockId))
    q<HTMLElement>(blocks[1]!, '.frame').click()
    expect(q<HTMLElement>(blocks[1]!, '.status').textContent).toBe('focused')
    q<HTMLElement>(blocks[1]!, '.frame').click()
    expect(seen).toEqual(['b2', null])
  })
})

describe('<convey-graft-seam>', () => {
  const mount = (tag = 'convey-graft-seam'): { seam: ConveyGraftSeamElement; state: api.ConveyGraftState<string> } => {
    document.body.innerHTML = `<${tag} target-index="2"></${tag}>`
    const seam = document.querySelector(tag) as ConveyGraftSeamElement
    const state = new api.ConveyGraftState<string>()
    seam.state = state as unknown as api.ConveyGraftState<unknown>
    return { seam, state }
  }

  it('has no box until a block is lifted, then reads Place "label" here and is named Graft label here', () => {
    const { seam, state } = mount()
    const wrap = q<HTMLElement>(seam, '.wrap')
    const button = q<HTMLButtonElement>(seam, '.seam')
    expect(wrap.hidden).toBe(true)
    state.lift('b3', 'Conclusion', 2, 'Conclusion')
    expect(wrap.hidden).toBe(false)
    expect(button.tagName).toBe('BUTTON')
    expect(button.textContent).toBe('Place "Conclusion" here')
    expect(button.getAttribute('aria-label')).toBe('Graft Conclusion here')
    expect(button.getAttribute('aria-live')).toBe('polite')
    state.cancel()
    expect(wrap.hidden).toBe(true)
  })

  it('pressing it fires convey-graft with its target index, and the caller grafts', () => {
    const { seam, state } = mount('convey-graft')
    let blocks: readonly string[] = ['Intro', 'Body', 'Conclusion']
    seam.addEventListener('convey-graft', (e) => {
      blocks = state.graftInto(blocks, (e as CustomEvent).detail.index)
    })
    state.lift('b1', 'Intro', 0, 'Intro')
    q<HTMLButtonElement>(seam, '.seam').click()
    expect(blocks).toEqual(['Body', 'Conclusion', 'Intro'])
    expect(state.isLifted).toBe(false)
    expect(q<HTMLElement>(seam, '.wrap').hidden).toBe(true)
  })

  it('target-index defaults to 0 and follows the property', () => {
    document.body.innerHTML = '<convey-graft-seam></convey-graft-seam>'
    const seam = document.querySelector('convey-graft-seam') as ConveyGraftSeamElement
    expect(seam.targetIndex).toBe(0)
    seam.targetIndex = 4
    expect(seam.getAttribute('target-index')).toBe('4')
  })
})

describe('<convey-nucleation>', () => {
  const mount = (): { host: ConveyNucleationElement; state: api.ConveyNucleationState<string> } => {
    document.body.innerHTML = '<convey-nucleation style="display:block;width:300px;height:200px"><button>x</button></convey-nucleation>'
    const host = document.querySelector('convey-nucleation') as ConveyNucleationElement
    const state = new api.ConveyNucleationState<string>()
    host.state = state as unknown as api.ConveyNucleationState<unknown>
    return { host, state }
  }

  it('announces entry in a polite live region and not before; settles to solid with a ring (no WAAPI here)', () => {
    const { host, state } = mount()
    const status = q<HTMLElement>(host, '.status')
    expect(status.getAttribute('role')).toBe('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('')
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(true)
    state.nucleate('Select', { x: 20, y: 30 })
    expect(status.textContent).toBe('Entered Select mode')
    expect(state.phase).toBe('solid')
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(false)
  })

  it('modeLabel names the mode; a melt dims the ring; leaving clears the announcement', () => {
    const { host, state } = mount()
    host.modeLabel = (m) => `<${String(m)}>`
    state.nucleate('Edit', { x: 0, y: 0 })
    const status = q<HTMLElement>(host, '.status')
    expect(status.textContent).toBe('Entered <Edit> mode')
    state.pullMelt(0.5)
    expect(Number.parseFloat(q<HTMLElement>(host, '.ring').style.opacity)).toBeCloseTo(0.7, 6)
    expect(state.cancelMelt()).toBeUndefined()
    expect(Number.parseFloat(q<HTMLElement>(host, '.ring').style.opacity)).toBe(1)
    state.pullMelt(1)
    expect(status.textContent).toBe('')
    expect(q<HTMLElement>(host, '.ring').hidden).toBe(true)
  })

  it('Escape inside the host melts immediately; events report enter and exit', () => {
    const { host, state } = mount()
    const log: string[] = []
    host.addEventListener('convey-nucleation-enter', (e) => log.push(`enter ${(e as CustomEvent).detail.mode}`))
    host.addEventListener('convey-nucleation-exit', (e) => log.push(`exit ${(e as CustomEvent).detail.mode}`))
    state.nucleate('Select', { x: 5, y: 5 })
    host.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(state.phase).toBe('liquid')
    expect(log).toEqual(['enter Select', 'exit Select'])
  })

  it('Escape with no mode does nothing', () => {
    const { host, state } = mount()
    host.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(state.phase).toBe('liquid')
  })
})

describe('<convey-burn>', () => {
  const items = (): Array<api.ConveyBurnItem<string>> => [
    { id: 'live', value: 'v1', label: 'Draft', lastTouchedAtMillis: 9_500 },
    { id: 'c1', value: 'v2', label: 'Old Tab', lastTouchedAtMillis: 5_000 },
    { id: 'c2', value: 'v3', label: 'Stale', lastTouchedAtMillis: 2_000 },
  ]
  const mount = (ghost = 10_000): { edge: ConveyBurnElement; state: api.ConveyBurnState<string> } => {
    document.body.innerHTML = '<convey-burn></convey-burn>'
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    const state = new api.ConveyBurnState<string>(1000, ghost)
    edge.state = state as unknown as api.ConveyBurnState<unknown>
    return { edge, state }
  }

  it('has no box with nothing composted; a burn opens one strip, named as convey names it', () => {
    const { edge, state } = mount()
    const wrap = q<HTMLElement>(edge, '.wrap')
    expect(wrap.hidden).toBe(true)
    state.runBurn(items(), 10_000)
    expect(wrap.hidden).toBe(false)
    const strip = q<HTMLButtonElement>(edge, '.strip')
    expect(strip.tagName).toBe('BUTTON')
    expect(strip.textContent).toBe('2 cold items composted · Restore')
    expect(strip.getAttribute('aria-label')).toBe('2 cold items composted. Press to restore')
    expect(strip.getAttribute('aria-live')).toBe('polite')
  })

  it('pressing the strip restores everything and does not commit', () => {
    vi.useFakeTimers()
    const { edge, state } = mount()
    const log: string[] = []
    edge.addEventListener('convey-burn-restore', (e) => log.push(`restore ${(e as CustomEvent).detail.items.map((i: { id: string }) => i.id)}`))
    edge.addEventListener('convey-burn-commit', () => log.push('commit'))
    state.runBurn(items(), 10_000)
    q<HTMLButtonElement>(edge, '.strip').click()
    expect(log).toEqual(['restore c1,c2'])
    expect(state.compostedItems).toHaveLength(0)
    expect(q<HTMLElement>(edge, '.wrap').hidden).toBe(true)
    vi.advanceTimersByTime(20_000)
    expect(log).toEqual(['restore c1,c2'])
  })

  it('commits the compost when the Ghost window ends', () => {
    vi.useFakeTimers()
    const { edge, state } = mount(10_000)
    const committed: string[][] = []
    edge.addEventListener('convey-burn-commit', (e) => committed.push((e as CustomEvent).detail.items.map((i: { id: string }) => i.id)))
    state.runBurn(items(), 10_000)
    vi.advanceTimersByTime(9_999)
    expect(committed).toEqual([])
    vi.advanceTimersByTime(1)
    expect(committed).toEqual([['c1', 'c2']])
    expect(state.compostedItems).toHaveLength(0)
    expect(q<HTMLElement>(edge, '.wrap').hidden).toBe(true)
  })

  it('the window restarts whenever the count changes, as convey\'s effect does', () => {
    vi.useFakeTimers()
    const { edge, state } = mount(10_000)
    const committed: string[][] = []
    edge.addEventListener('convey-burn-commit', (e) => committed.push((e as CustomEvent).detail.items.map((i: { id: string }) => i.id)))
    state.runBurn([items()[1]!], 10_000)
    vi.advanceTimersByTime(6_000)
    state.runBurn([items()[2]!], 10_000)
    vi.advanceTimersByTime(6_000)
    expect(committed).toEqual([])
    vi.advanceTimersByTime(4_000)
    expect(committed).toEqual([['c1', 'c2']])
  })

  it('a window of 0 never commits by itself', () => {
    vi.useFakeTimers()
    const { edge, state } = mount(0)
    const committed: unknown[] = []
    edge.addEventListener('convey-burn-commit', (e) => committed.push(e))
    state.runBurn(items(), 10_000)
    vi.advanceTimersByTime(3_600_000)
    expect(committed).toEqual([])
    expect(state.compostedItems).toHaveLength(2)
  })

  it('leaving the page stops the timer', () => {
    vi.useFakeTimers()
    const { edge, state } = mount(10_000)
    const committed: unknown[] = []
    edge.addEventListener('convey-burn-commit', (e) => committed.push(e))
    state.runBurn(items(), 10_000)
    edge.remove()
    vi.advanceTimersByTime(60_000)
    expect(committed).toEqual([])
  })

  it('a default state is built from its attributes', () => {
    document.body.innerHTML = '<convey-burn cold-after-ms="500" ghost-window-ms="0"></convey-burn>'
    const edge = document.querySelector('convey-burn') as ConveyBurnElement
    expect(edge.state.coldAfterMillis).toBe(500)
    expect(edge.state.ghostWindowMillis).toBe(0)
  })
})
