import { afterEach, describe, expect, it, vi } from 'vitest'
import { composedClosest, lookupProvided, whenContextReady } from '../src/context.js'

// This file deliberately never imports system.ts, so 'convey-system' starts undefined and the
// "HTML parsed before the module loaded" state can be reproduced.

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('whenContextReady', () => {
  it('runs immediately when there is no <convey-system> ancestor at all', () => {
    document.body.innerHTML = '<div id="x"></div>'
    const run = vi.fn()
    whenContextReady(document.getElementById('x')!, run)
    expect(run).toHaveBeenCalledOnce()
  })

  it('waits for convey-system to be defined when an undefined one is an ancestor; a cancelled run never happens', async () => {
    document.body.innerHTML = '<convey-system><span id="a"></span><span id="b"></span></convey-system>'
    const kept = vi.fn()
    const cancelled = vi.fn()
    whenContextReady(document.getElementById('a')!, kept)
    const cancel = whenContextReady(document.getElementById('b')!, cancelled)
    expect(kept).not.toHaveBeenCalled()
    expect(cancelled).not.toHaveBeenCalled()
    cancel() // the element disconnected before the system arrived
    const failing = document.createElement('span')
    document.querySelector('convey-system')!.appendChild(failing)
    const boom = new Error('registry rejected the declaration')
    whenContextReady(failing, () => {
      throw boom
    })
    const report = vi.fn()
    vi.stubGlobal('reportError', report)
    customElements.define('convey-system', class extends HTMLElement {})
    await customElements.whenDefined('convey-system')
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(kept).toHaveBeenCalledOnce()
    expect(cancelled).not.toHaveBeenCalled()
    // A throw after waiting goes through reportError (an `error` event in a browser, which
    // test-browser/upgrade-order.test.ts observes), not into an unhandled rejection.
    expect(report).toHaveBeenCalledWith(boom)
  })

  it('once convey-system is defined, a descendant runs at once', () => {
    document.body.innerHTML = '<convey-system><span id="x"></span></convey-system>'
    const run = vi.fn()
    whenContextReady(document.getElementById('x')!, run)
    expect(run).toHaveBeenCalledOnce() // defined: runs at once
  })
})

describe('lookupProvided / composedClosest', () => {
  it('lookupProvided climbs through a shadow root to the host', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = host.attachShadow({ mode: 'open' })
    const inner = document.createElement('span')
    root.appendChild(inner)
    const provided = new WeakMap<Element, string>([[host, 'value']])
    expect(lookupProvided(provided, inner)).toBe('value')
    expect(lookupProvided(new WeakMap(), inner)).toBeUndefined()
  })

  it('composedClosest keeps climbing out of shadow roots where closest() stops', () => {
    const host = document.createElement('section')
    host.className = 'outer'
    document.body.appendChild(host)
    const root = host.attachShadow({ mode: 'open' })
    const inner = document.createElement('span')
    root.appendChild(inner)
    expect(inner.closest('.outer')).toBeNull()
    expect(composedClosest(inner, '.outer')).toBe(host)
  })
})
