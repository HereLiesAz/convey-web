import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/weight.js'
import { ConveyGrammar } from '../src/grammar.js'
import { grammarOf } from '../src/system.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('<convey-system> enforce', () => {
  it('is read live: flipping the attribute after connect changes enforcement', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.weightRegistry.enforce).toBe(true)
    system.setAttribute('enforce', 'false')
    expect(system.weightRegistry.enforce).toBe(false)
    system.setAttribute('enforce', 'true')
    expect(system.weightRegistry.enforce).toBe(true)
  })

  it('is applied from the attribute that was present at parse time', () => {
    document.body.innerHTML = '<convey-system enforce="false"></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.weightRegistry.enforce).toBe(false)
    expect(system.employmentRegistry.enforce).toBe(false)
  })

  it('removing the attribute re-enables enforcement', () => {
    document.body.innerHTML = '<convey-system enforce="false"></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    system.removeAttribute('enforce')
    expect(system.weightRegistry.enforce).toBe(true)
  })
})

describe('<convey-system> grammar', () => {
  it('grammarOf finds the nearest system grammar and defaults outside one', () => {
    document.body.innerHTML = '<div id="outside"></div><convey-system><span id="inside"></span></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const custom = ConveyGrammar.Default
    system.grammar = custom
    expect(grammarOf(document.getElementById('inside')!)).toBe(custom)
    expect(grammarOf(document.getElementById('outside')!)).toBe(ConveyGrammar.Default)
  })
})
