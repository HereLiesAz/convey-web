import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/weight.js'
import { ConveyViolationError, parseConveyWeight, syncWeightRegistration, ConveyWeightRegistry } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'
import type { ConveyWeightElement } from '../src/weight.js'

/** Custom-element reaction errors are reported, not thrown; collect them from window. */
function collectErrors(): { errors: unknown[]; stop: () => void } {
  const errors: unknown[] = []
  const onError = (e: ErrorEvent) => {
    errors.push(e.error)
    e.preventDefault()
  }
  window.addEventListener('error', onError)
  return { errors, stop: () => window.removeEventListener('error', onError) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(html: string): { system: ConveySystemElement; el: ConveyWeightElement } {
  document.body.innerHTML = `<convey-system>${html}</convey-system>`
  return {
    system: document.querySelector('convey-system') as ConveySystemElement,
    el: document.querySelector('convey-weight') as ConveyWeightElement,
  }
}

describe('<convey-weight> attribute handling', () => {
  it('registers the declared weight and reports it back through resolvedWeight', () => {
    const { system, el } = mount('<convey-weight weight="primary"></convey-weight>')
    expect(el.resolvedWeight).toBe('primary')
    expect(system.weightRegistry.declaredWeight(el)).toBe('primary')
  })

  it('removing the weight attribute unregisters the element (it used to keep the old weight)', () => {
    const { system, el } = mount('<convey-weight weight="heroic"></convey-weight>')
    el.removeAttribute('weight')
    expect(el.resolvedWeight).toBeUndefined()
    expect(system.weightRegistry.declaredWeight(el)).toBeUndefined()
  })

  it('removing a heroic frees the slot for another heroic', () => {
    const { system, el } = mount('<convey-weight weight="heroic"></convey-weight>')
    el.removeAttribute('weight')
    const other = document.createElement('convey-weight')
    other.setAttribute('weight', 'heroic')
    const { errors, stop } = collectErrors()
    system.appendChild(other)
    stop()
    expect(errors).toEqual([])
  })

  it('an invalid weight is reported as a violation and leaves the element unregistered, not silently primary', () => {
    const { errors, stop } = collectErrors()
    const { system, el } = mount('<convey-weight weight="heroic"></convey-weight>')
    el.setAttribute('weight', 'hero')
    stop()
    expect(errors).toHaveLength(1)
    expect(errors[0]).toBeInstanceOf(ConveyViolationError)
    expect(String((errors[0] as Error).message)).toContain('hero')
    expect(system.weightRegistry.declaredWeight(el)).toBeUndefined()
  })

  it('a valid weight after an invalid one recovers', () => {
    const { errors, stop } = collectErrors()
    const { el } = mount('<convey-weight weight="bogus"></convey-weight>')
    el.setAttribute('weight', 'secondary')
    stop()
    expect(errors).toHaveLength(1)
    expect(el.resolvedWeight).toBe('secondary')
  })

  it('unregisters on disconnect', () => {
    const { system, el } = mount('<convey-weight weight="heroic"></convey-weight>')
    el.remove()
    expect(system.weightRegistry.declaredWeight(el)).toBeUndefined()
  })

  it('a second heroic is demoted one rung and reported through the registry', () => {
    const { errors, stop } = collectErrors()
    const { system } = mount('<convey-weight id="a" weight="heroic"></convey-weight><convey-weight id="b" weight="heroic"></convey-weight>')
    stop()
    expect(errors).toHaveLength(1)
    const b = document.getElementById('b') as ConveyWeightElement
    expect(system.weightRegistry.declaredWeight(b)).toBe('heroic')
    expect(b.resolvedWeight).not.toBe('heroic')
  })
})

describe('syncWeightRegistration / parseConveyWeight', () => {
  it('an absent attribute with no fallback unregisters; with a fallback it registers the fallback', () => {
    const registry = new ConveyWeightRegistry()
    registry.register('x', 'primary')
    syncWeightRegistration(registry, 'x', null)
    expect(registry.declaredWeight('x')).toBeUndefined()
    syncWeightRegistration(registry, 'x', null, 'secondary')
    expect(registry.declaredWeight('x')).toBe('secondary')
  })

  it('an invalid value throws after leaving the registry consistent', () => {
    const registry = new ConveyWeightRegistry()
    registry.register('x', 'heroic')
    expect(() => syncWeightRegistration(registry, 'x', 'nope', 'secondary')).toThrow(ConveyViolationError)
    expect(registry.declaredWeight('x')).toBe('secondary')
    expect(() => syncWeightRegistration(registry, 'x', 'nope')).toThrow(/nope/)
    expect(registry.declaredWeight('x')).toBeUndefined()
  })

  it('parseConveyWeight returns the fallback for absent and throws for invalid', () => {
    expect(parseConveyWeight(null, 'secondary')).toBe('secondary')
    expect(parseConveyWeight('heroic', 'secondary')).toBe('heroic')
    expect(() => parseConveyWeight('loud', 'secondary')).toThrow(ConveyViolationError)
  })
})
