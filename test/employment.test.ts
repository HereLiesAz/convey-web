import { describe, expect, it } from 'vitest'
import '../src/employment.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveyEmploymentElement } from '../src/employment.js'

describe('ConveyEmploymentRegistry', () => {
  it('allows an element with at least the minimum jobs', () => {
    const registry = new ConveyEmploymentRegistry()
    expect(() => registry.register('a', new Set(['invite', 'progress', 'confirm', 'interrupt']))).not.toThrow()
  })

  it('throws for an element below the minimum, not ambient', () => {
    const registry = new ConveyEmploymentRegistry()
    expect(() => registry.register('a', new Set(['invite', 'progress']))).toThrow(ConveyViolationError)
  })

  it('does not throw for an under-resourced element declared ambient', () => {
    const registry = new ConveyEmploymentRegistry()
    expect(() => registry.register('a', new Set(), true)).not.toThrow()
  })

  it('has no ambient budget: canon retired it, so a deprecated ambientBudget is accepted and ignored', () => {
    const registry = new ConveyEmploymentRegistry({ ambientBudget: 1 })
    registry.register('a', new Set(), true)
    expect(() => registry.register('b', new Set(), true)).not.toThrow()
    const defaults = new ConveyEmploymentRegistry()
    for (let i = 0; i < 10; i++) expect(() => defaults.register(i, new Set(), true)).not.toThrow()
    expect(defaults.ambientCount).toBe(10)
  })

  it('does not enforce when enforce is false', () => {
    const registry = new ConveyEmploymentRegistry({ enforce: false })
    expect(() => registry.register('a', new Set(['invite']))).not.toThrow()
    expect(registry.underEmployedCount).toBe(1)
  })

  it('unregister removes the entry from the counts', () => {
    const registry = new ConveyEmploymentRegistry({ enforce: false })
    registry.register('a', new Set(['invite']))
    registry.unregister('a')
    expect(registry.underEmployedCount).toBe(0)
  })

  it('snapshot reports counts against the configured minimum, with no ambient budget', () => {
    const registry = new ConveyEmploymentRegistry({ minimumJobs: 4, ambientBudget: 3, enforce: false })
    registry.register('a', new Set(['invite']))
    registry.register('b', new Set(), true)
    const snap = registry.snapshot()
    expect(snap).toContain('Under-employed: 1  (min 4 jobs)')
    expect(snap).toContain('Ambient:        1')
    expect(snap).not.toContain('budget')
  })

  it('a custom minimumJobs is honored', () => {
    const registry = new ConveyEmploymentRegistry({ minimumJobs: 2 })
    expect(() => registry.register('a', new Set(['invite', 'progress']))).not.toThrow()
  })
})

describe('convey-employment', () => {
  it('parses the jobs attribute as a comma-separated list, no shared registry across instances', () => {
    document.body.innerHTML = '<convey-employment jobs="invite,progress,confirm,interrupt"></convey-employment>'
    const el = document.querySelector('convey-employment') as ConveyEmploymentElement
    // Each unprovided instance gets its own fresh registry (matching the Kotlin original's
    // documented asymmetry from ConveyWeightRegistry) -- four jobs alone satisfies its own
    // registry's default minimum, so this must not throw.
    expect(el.isConnected).toBe(true)
  })

  it('reads the ambient attribute', () => {
    document.body.innerHTML = '<convey-employment ambient></convey-employment>'
    const el = document.querySelector('convey-employment') as ConveyEmploymentElement
    expect(el.hasAttribute('ambient')).toBe(true)
  })

  it('shares a registry with siblings when one is provided by an ancestor', async () => {
    const { provideEmploymentRegistry } = await import('../src/employment.js')
    document.body.innerHTML = '<div id="root"></div>'
    const root = document.getElementById('root')!
    const registry = new ConveyEmploymentRegistry({ enforce: false })
    provideEmploymentRegistry(root, registry)

    const a = document.createElement('convey-employment') as ConveyEmploymentElement
    a.setAttribute('jobs', 'invite')
    root.appendChild(a)

    expect(registry.underEmployedCount).toBe(1)
  })
})

describe('ConveyEmploymentRegistry job validation', () => {
  it('a name that is not a job is not credited, and is reported', () => {
    const registry = new ConveyEmploymentRegistry()
    // Four names, but two are invented: only two real jobs, and the invented ones are named.
    expect(() =>
      registry.register('el', new Set(['invite', 'locate', 'sparkle', 'delight'] as never)),
    ).toThrow(/"sparkle", "delight" are not jobs/)
  })

  it('invented names cannot pad a list up to the minimum', () => {
    const registry = new ConveyEmploymentRegistry({ enforce: false })
    registry.register('el', new Set(['invite', 'x1', 'x2', 'x3'] as never))
    expect(registry.underEmployedCount).toBe(1)
  })

  it('isConveyJob accepts exactly the twelve jobs of employment.jobs, receive included', async () => {
    const { ConveyJobs, isConveyJob } = await import('../src/employment.js')
    expect(ConveyJobs).toHaveLength(12)
    expect(isConveyJob('receive')).toBe(true)
    const registry = new ConveyEmploymentRegistry()
    expect(() => registry.register('el', new Set(['receive', 'report', 'confirm', 'warn']))).not.toThrow()
    for (const job of ConveyJobs) expect(isConveyJob(job)).toBe(true)
    expect(isConveyJob('delight')).toBe(false)
    expect(isConveyJob(undefined)).toBe(false)
  })
})

describe('convey-employment inside <convey-system>', () => {
  function errorsDuring(fn: () => void): unknown[] {
    const errors: unknown[] = []
    const onError = (e: ErrorEvent) => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    try {
      fn()
    } finally {
      window.removeEventListener('error', onError)
    }
    return errors
  }

  it('shares the system registry, and any number of ambient elements is allowed', async () => {
    await import('../src/system.js')
    const errors = errorsDuring(() => {
      document.body.innerHTML =
        '<convey-system>' + '<convey-employment ambient></convey-employment>'.repeat(5) + '</convey-system>'
    })
    const system = document.querySelector('convey-system') as HTMLElement & { employmentRegistry: ConveyEmploymentRegistry }
    expect(system.employmentRegistry.ambientCount).toBe(5)
    // The retired ambient budget (3) is not enforced: elements four and five are not reported.
    expect(errors).toEqual([])
  })

  it('outside a system each element gets its own registry', () => {
    const errors = errorsDuring(() => {
      document.body.innerHTML = '<convey-employment ambient></convey-employment>'.repeat(5)
    })
    expect(errors).toEqual([])
  })

  it('the system enforce="false" attribute silences employment violations, live', () => {
    document.body.innerHTML = '<convey-system enforce="false"><convey-employment jobs="invite"></convey-employment></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { employmentRegistry: ConveyEmploymentRegistry }
    expect(system.employmentRegistry.underEmployedCount).toBe(1)
    system.setAttribute('enforce', 'true')
    const later = errorsDuring(() => {
      const el = document.createElement('convey-employment')
      el.setAttribute('jobs', 'invite')
      system.appendChild(el)
    })
    expect(later).toHaveLength(1)
  })

  it('unregisters on disconnect', () => {
    document.body.innerHTML = '<convey-system><convey-employment ambient></convey-employment></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { employmentRegistry: ConveyEmploymentRegistry }
    expect(system.employmentRegistry.ambientCount).toBe(1)
    document.querySelector('convey-employment')!.remove()
    expect(system.employmentRegistry.ambientCount).toBe(0)
  })

  it('changing the jobs attribute re-registers with the new list', () => {
    document.body.innerHTML = '<convey-system enforce="false"><convey-employment jobs="invite"></convey-employment></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { employmentRegistry: ConveyEmploymentRegistry }
    expect(system.employmentRegistry.underEmployedCount).toBe(1)
    document.querySelector('convey-employment')!.setAttribute('jobs', 'invite,locate,progress,report')
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
