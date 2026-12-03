import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import '../src/decoration.js'
import type { ConveyActTextElement } from '../src/decoration.js'
import { ConveyPracticeRegistry } from '../src/practice.js'

describe('convey-act-text (fallback path -- kinetic entry point not loaded)', () => {
  it('renders its text as a plain underlined span', () => {
    const el = document.createElement('convey-act-text') as ConveyActTextElement
    el.setAttribute('text', 'terms of service')
    document.body.appendChild(el)

    const span = el.shadowRoot!.querySelector('.marker span')!
    expect(span.textContent).toBe('terms of service')
  })

  it('dispatches convey-click and records a practice operation on click', () => {
    const el = document.createElement('convey-act-text') as ConveyActTextElement
    el.setAttribute('text', 'open settings')
    document.body.appendChild(el)

    const handler = vi.fn()
    el.addEventListener('convey-click', handler)

    const span = el.shadowRoot!.querySelector('.marker span') as HTMLElement
    span.click()

    expect(handler).toHaveBeenCalledOnce()
    // The practice key is the element itself, so another act with the same words is separate.
    expect(el.registry.operationCount(el)).toBe(1)
    expect(el.registry.operationCount('open settings')).toBe(0)
  })

  it('accepts a shared registry', () => {
    const shared = new ConveyPracticeRegistry()
    shared.recordOperation('already known')

    const el = document.createElement('convey-act-text') as ConveyActTextElement
    el.setAttribute('text', 'already known')
    el.registry = shared
    document.body.appendChild(el)

    expect(el.registry.operationCount('already known')).toBe(1)
  })

  it('re-renders when the text attribute changes', () => {
    const el = document.createElement('convey-act-text') as ConveyActTextElement
    el.setAttribute('text', 'first')
    document.body.appendChild(el)
    el.setAttribute('text', 'second')

    const span = el.shadowRoot!.querySelector('.marker span')!
    expect(span.textContent).toBe('second')
  })
})

describe('convey-act-text semantics', () => {
  function mount(attrs = 'text="open settings"') {
    document.body.innerHTML = `<convey-act-text ${attrs}></convey-act-text>`
    const el = document.querySelector('convey-act-text') as ConveyActTextElement
    return { el, marker: el.shadowRoot!.querySelector('.marker') as HTMLElement }
  }
  const key = (target: Element, k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true })
    target.dispatchEvent(e)
    return e
  }

  it('the marker is a focusable button named by its text', () => {
    const { marker } = mount()
    expect(marker.getAttribute('role')).toBe('button')
    expect(marker.getAttribute('tabindex')).toBe('0')
    expect(marker.getAttribute('aria-label')).toBe('open settings')
  })

  it('Enter and Space activate it and record a practice operation', () => {
    const { el, marker } = mount()
    const handler = vi.fn()
    el.addEventListener('convey-click', handler)
    expect(key(marker, 'Enter').defaultPrevented).toBe(true)
    key(marker, ' ')
    key(marker, 'x')
    expect(handler).toHaveBeenCalledTimes(2)
    expect(el.registry.operationCount(el)).toBe(2)
  })

  it('the practice-key attribute lets two acts share one practice record', () => {
    const shared = new ConveyPracticeRegistry()
    document.body.innerHTML =
      '<convey-act-text id="a" text="Help" practice-key="help"></convey-act-text><convey-act-text id="b" text="Help" practice-key="help"></convey-act-text>'
    const a = document.getElementById('a') as ConveyActTextElement
    const b = document.getElementById('b') as ConveyActTextElement
    a.registry = shared
    b.registry = shared
    ;(a.shadowRoot!.querySelector('.marker') as HTMLElement).click()
    expect(shared.operationCount('help')).toBe(1)
  })
})

describe('convey-act-text Tell burst (kinetic entry point loaded)', () => {
  const bursts: string[] = []

  beforeAll(() => {
    class StubKinetic extends HTMLElement {
      triggerBurst(): void {
        bursts.push(this.getAttribute('text') ?? '')
      }
    }
    customElements.define('convey-kinetic-text', StubKinetic)
  })
  beforeEach(() => {
    bursts.length = 0
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    ConveyMotionPolicy.clear('test')
    document.body.innerHTML = ''
  })

  it('fires once for an unpracticed instance after its delay', () => {
    document.body.innerHTML = '<convey-act-text text="open"></convey-act-text>'
    vi.advanceTimersByTime(399)
    expect(bursts).toEqual([])
    vi.advanceTimersByTime(1)
    expect(bursts).toEqual(['open'])
  })

  it('does not re-fire when an attribute changes after it has told', () => {
    document.body.innerHTML = '<convey-act-text text="open"></convey-act-text>'
    vi.advanceTimersByTime(400)
    const el = document.querySelector('convey-act-text')!
    el.setAttribute('text', 'open now')
    vi.advanceTimersByTime(2000)
    expect(bursts).toEqual(['open'])
  })

  it('is not scheduled under rest', () => {
    ConveyMotionPolicy.set('test', 'rest')
    document.body.innerHTML = '<convey-act-text text="open"></convey-act-text>'
    vi.advanceTimersByTime(5000)
    expect(bursts).toEqual([])
  })

  it('a practiced act is never told', () => {
    const shared = new ConveyPracticeRegistry()
    shared.recordOperation('known')
    document.body.innerHTML = '<convey-act-text text="open" practice-key="known"></convey-act-text>'
    const el = document.querySelector('convey-act-text') as ConveyActTextElement
    el.registry = shared // re-renders with the practiced record in place
    vi.advanceTimersByTime(5000)
    expect(bursts).toEqual([])
  })

  it('its timer is cleared when the element disconnects', () => {
    document.body.innerHTML = '<convey-act-text text="open"></convey-act-text>'
    document.querySelector('convey-act-text')!.remove()
    vi.advanceTimersByTime(5000)
    expect(bursts).toEqual([])
  })
})
