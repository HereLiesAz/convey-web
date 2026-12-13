import { afterEach, describe, expect, it } from 'vitest'
import '../src/state-host.js'
import type { ConveyStateHostElement } from '../src/state-host.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const make = (): ConveyStateHostElement => {
  document.body.innerHTML = `
    <convey-state-host state="idle">
      <span data-state="idle">Submit</span>
      <span data-state="loading">Submitting</span>
      <span data-state="done error">Done</span>
      <i>always</i>
    </convey-state-host>`
  return document.querySelector('convey-state-host') as ConveyStateHostElement
}

describe('<convey-state-host>', () => {
  it('shows only the content that belongs to the state, and content with no state always', () => {
    const el = make()
    const hidden = () => [...el.children].map((c) => c.hasAttribute('hidden'))
    expect(hidden()).toEqual([false, true, true, false])
    el.state = 'loading'
    expect(hidden()).toEqual([true, false, true, false])
    el.state = 'error'
    expect(hidden()).toEqual([true, true, false, false])
  })

  it('morphs the host to the state\'s targets (shape, colour, content colour, size) and clears what a state omits', () => {
    const el = make()
    el.targets = {
      idle: { shape: 'large', color: 'rgb(208, 188, 255)', width: '160px', height: '52px' },
      loading: { shape: 'circle', color: 'rgb(1, 2, 3)', contentColor: 'rgb(9, 9, 9)', width: '52px', height: '52px' },
      done: { shape: '8px' },
    }
    expect(el.style.width).toBe('160px')
    expect(el.style.backgroundColor).toBe('rgb(208, 188, 255)')
    expect(el.style.borderRadius).not.toBe('')
    el.state = 'loading'
    expect(el.style.width).toBe('52px')
    expect(el.style.color).toBe('rgb(9, 9, 9)')
    el.state = 'done'
    expect(el.style.borderRadius).toBe('8px')
    expect(el.style.width).toBe('')
    expect(el.style.height).toBe('')
    expect(el.style.backgroundColor).toBe('')
    expect(el.style.color).toBe('')
  })

  it('reads targets from a JSON attribute and ignores bad JSON', () => {
    const el = make()
    el.setAttribute('targets', '{"idle":{"width":"100px"}}')
    expect(el.style.width).toBe('100px')
    el.setAttribute('targets', 'nope')
    expect(el.targets).toEqual({})
    expect(el.style.width).toBe('')
  })

  it('fires convey-state-morph with the state and the one before it', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-state-morph', (e) => seen.push((e as CustomEvent).detail))
    el.state = 'loading'
    el.state = 'loading'
    el.state = 'done'
    expect(seen).toEqual([
      { state: 'loading', previous: 'idle' },
      { state: 'done', previous: 'loading' },
    ])
  })

  it('takes a property set before it was defined', () => {
    const el = document.createElement('convey-state-host')
    expect(el.state).toBe('')
  })
})
