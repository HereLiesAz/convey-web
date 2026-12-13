import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import { ConveyStatefulElement } from '../src/stateful.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'
import type { ConveyJob } from '../src/employment.js'
import type { ConveyState } from '../src/state.js'

// A stand-in for the elements that will extend the base: a labelled box that can say why it is blocked.

class TestStateful extends ConveyStatefulElement {
  static get bodyTemplate(): string {
    return '<span class="word" part="word"></span><slot></slot>'
  }
  seen: Array<[ConveyState, ConveyState]> = []
  labelChanges = 0
  protected get jobs(): readonly ConveyJob[] {
    return ['invite', 'locate', 'confirm', 'report']
  }
  protected stateChanged(state: ConveyState, previous: ConveyState): void {
    this.seen.push([state, previous])
    this.shadowRoot!.querySelector('.word')!.textContent = this.label ?? ''
  }
  protected labelsChanged(): void {
    this.labelChanges++
  }
  press(): string {
    return this.handlePress()
  }
}
customElements.define('test-stateful', TestStateful)

const make = (attrs = ''): TestStateful => {
  document.body.innerHTML = `<convey-system><test-stateful ${attrs}>Send</test-stateful></convey-system>`
  return document.querySelector('test-stateful') as TestStateful
}
const live = (el: HTMLElement): HTMLElement => el.shadowRoot!.querySelector('[role="status"]') as HTMLElement
const tick = () => new Promise((r) => setTimeout(r, 0))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ConveyStatefulElement: state and labels', () => {
  it('reads state from the attribute, an unknown word as rest, and writes it through the property', () => {
    const el = make()
    expect(el.state).toBe('rest')
    el.state = 'blocked'
    expect(el.getAttribute('state')).toBe('blocked')
    el.setAttribute('state', 'disabled')
    expect(el.state).toBe('rest')
    expect(el.acceptsAct).toBe(true)
    el.setAttribute('state', 'yielding')
    expect(el.acceptsAct).toBe(false)
  })

  it('reads labels from a JSON attribute or an object property, the property winning until cleared', () => {
    const el = make(`labels='{"rest":"Send","blocked":"Needs a recipient"}'`)
    expect(el.label).toBe('Send')
    el.state = 'blocked'
    expect(el.label).toBe('Needs a recipient')
    expect(el.reason).toBe('Needs a recipient')
    el.labels = { rest: 'Post', blocked: 'Write something' }
    expect(el.label).toBe('Write something')
    el.labels = undefined
    expect(el.label).toBe('Needs a recipient')
    expect(el.labelChanges).toBeGreaterThan(1)
  })

  it('calls stateChanged with the state and the one before it', () => {
    const el = make()
    el.state = 'blocked'
    el.state = 'refused'
    expect(el.seen.at(-1)).toEqual(['refused', 'blocked'])
  })

  it('fires convey-state-change after a connected change', () => {
    const el = make()
    const details: unknown[] = []
    el.addEventListener('convey-state-change', (e) => details.push((e as CustomEvent).detail))
    el.state = 'selected'
    el.state = 'selected'
    expect(details).toEqual([{ state: 'selected', previous: 'rest' }])
  })
})

describe('ConveyStatefulElement: semantics', () => {
  it('is never disabled: no disabled or aria-disabled whatever the state, and a blocked one is not removed from the tab order', () => {
    const el = make(`tabindex="0" labels='{"blocked":"Needs a recipient"}'`)
    for (const s of ['rest', 'pressed', 'focused', 'selected', 'blocked', 'yielding', 'settled', 'refused', 'residue']) {
      el.setAttribute('state', s)
      expect(el.hasAttribute('disabled'), s).toBe(false)
      expect(el.hasAttribute('aria-disabled'), s).toBe(false)
      expect(el.tabIndex, s).toBe(0)
    }
  })

  it('publishes the state\'s words as aria-description, with fallbacks when there are no labels', () => {
    const el = make()
    expect(el.hasAttribute('aria-description')).toBe(false)
    el.state = 'blocked'
    expect(el.getAttribute('aria-description')).toBe('locked')
    el.state = 'yielding'
    expect(el.getAttribute('aria-description')).toBe('checking')
    el.state = 'settled'
    expect(el.getAttribute('aria-description')).toBe('accepted')
    el.state = 'refused'
    expect(el.getAttribute('aria-description')).toBe('refused')
    el.labels = { blocked: 'Needs a recipient' }
    expect(el.getAttribute('aria-description')).toBe('Needs a recipient')
    el.state = 'rest'
    expect(el.hasAttribute('aria-description')).toBe(false)
  })

  it('is aria-busy only while yielding', () => {
    const el = make()
    el.state = 'yielding'
    expect(el.getAttribute('aria-busy')).toBe('true')
    el.state = 'settled'
    expect(el.hasAttribute('aria-busy')).toBe(false)
  })

  it('has a polite live region that speaks a reason when it appears, not on connect', () => {
    const el = make(`state="blocked" labels='{"blocked":"Needs a recipient"}'`)
    const region = live(el)
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.textContent).toBe('')
    el.state = 'rest'
    expect(region.textContent).toBe('')
    el.state = 'blocked'
    expect(region.textContent).toBe('Needs a recipient')
  })

  it('a refusal is spoken each time, even with the same words as the block', async () => {
    const el = make(`state="blocked" labels='{"blocked":"Needs a recipient"}'`)
    const region = live(el)
    el.state = 'refused'
    expect(region.textContent).toBe('Needs a recipient')
    expect(region.children).toHaveLength(1)
    el.state = 'blocked'
    el.state = 'refused'
    expect(region.children).toHaveLength(2)
    el.state = 'rest'
    expect(region.textContent).toBe('')
  })

  it('refused prefers its own reason', () => {
    const el = make(`state="blocked" labels='{"blocked":"Locked","refused":"Needs an @."}'`)
    el.state = 'refused'
    expect(live(el).textContent).toBe('Needs an @.')
    expect(el.reason).toBe('Needs an @.')
  })
})

describe('ConveyStatefulElement: pressing and the controller', () => {
  it('a press on a blocked element refuses in place and says why; one on a resting element submits', async () => {
    const el = make(`labels='{"blocked":"Needs a recipient"}'`)
    expect(el.press()).toBe('submit')
    el.state = 'blocked'
    const reasons: unknown[] = []
    el.addEventListener('convey-refuse', (e) => reasons.push((e as CustomEvent).detail.reason))
    expect(el.press()).toBe('refuse')
    expect(el.state).toBe('refused')
    expect(reasons).toEqual(['Needs a recipient'])
    await new Promise((r) => setTimeout(r, 300))
    expect(el.state).toBe('blocked')
    el.state = 'yielding'
    expect(el.press()).toBe('ignore')
    expect(el.state).toBe('yielding')
  })

  it('yieldWhile drives yielding then settled then rest, writing each to the attribute', async () => {
    const el = make()
    const seen: string[] = []
    el.addEventListener('convey-state-change', (e) => seen.push((e as CustomEvent).detail.state))
    const ok = await el.yieldWhile(async () => true)
    expect(ok).toBe(true)
    expect(seen).toEqual(['yielding', 'settled', 'rest'])
    expect(el.state).toBe('rest')
  })

  it('yieldWhile that fails refuses and returns to failedTo', async () => {
    const el = make(`labels='{"refused":"Could not send"}'`)
    const done = el.yieldWhile(async () => false, 'blocked')
    await tick()
    expect(el.state).toBe('refused')
    expect(live(el).textContent).toBe('Could not send')
    expect(await done).toBe(false)
    expect(el.state).toBe('blocked')
  })

  it('an attribute change while a refuse is pending is respected by the controller', async () => {
    const el = make()
    void el.refuse()
    expect(el.state).toBe('refused')
    el.state = 'selected'
    expect(el.controller.state).toBe('selected')
  })
})

describe('ConveyStatefulElement: structure and jobs', () => {
  it('has the body, fill, ring and live region in its shadow root', () => {
    const el = make()
    const root = el.shadowRoot!
    expect(root.querySelector('[part="body"] .word')).not.toBeNull()
    expect(root.querySelector('[part="fill"]')).not.toBeNull()
    expect(root.querySelector('[part="ring"]')).not.toBeNull()
    expect(root.querySelector('[role="status"]')).not.toBeNull()
  })

  it('registers its jobs with the surface and unregisters on removal', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registered: unknown[] = []
    const unregistered: unknown[] = []
    const registry = system.employmentRegistry as ConveyEmploymentRegistry
    const register = registry.register.bind(registry)
    registry.register = (id, jobs, ambient) => {
      registered.push([id, [...jobs].sort()])
      register(id, jobs, ambient)
    }
    registry.unregister = (id) => void unregistered.push(id)
    const el = document.createElement('test-stateful')
    system.append(el)
    expect(registered).toEqual([[el, ['confirm', 'invite', 'locate', 'report']]])
    expect(registry.underEmployedCount).toBe(0)
    el.remove()
    expect(unregistered).toEqual([el])
  })

  it('moves its look with the state: a blocked element leans, a resting one does not', () => {
    const el = make()
    expect(el.style.translate).toBe('')
    el.state = 'blocked'
    expect(el.style.translate).toBe('10px 0px')
    el.setAttribute('lean', '4')
    el.state = 'rest'
    el.state = 'blocked'
    el.remove()
    expect(el.style.translate).toBe('')
  })
})
