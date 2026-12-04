import { describe, expect, it, vi } from 'vitest'
import '../src/offer.js'
import '../src/system.js'
import { ConveyGate, latestAnnouncement } from '../src/escort.js'
import { ConveyShape } from '../src/tokens/shape.js'
import type { ConveyOfferElement } from '../src/offer.js'
import type { ConveyEscortRegistry } from '../src/escort.js'
import type { ConveyWeightRegistry } from '../src/weight.js'

function offerHtml(phase = 'invite'): string {
  return `
    <convey-offer phase="${phase}">
      <span slot="invite">Send</span>
      <span slot="progress">…</span>
      <span slot="success">✓</span>
      <span slot="interrupted">Cancelled</span>
    </convey-offer>
  `
}

describe('convey-offer', () => {
  it('dispatches convey-invoke when clicked with no gate, in invite phase', () => {
    document.body.innerHTML = offerHtml('invite')
    const el = document.querySelector('convey-offer') as ConveyOfferElement

    let fired = false
    el.addEventListener('convey-invoke', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(true)
  })

  it('dispatches convey-invoke in failure phase too', () => {
    document.body.innerHTML = offerHtml('failure')
    const el = document.querySelector('convey-offer') as ConveyOfferElement

    let fired = false
    el.addEventListener('convey-invoke', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(true)
  })

  it('does not dispatch convey-invoke during progress by default (not interruptible)', () => {
    document.body.innerHTML = offerHtml('progress')
    const el = document.querySelector('convey-offer') as ConveyOfferElement

    let fired = false
    el.addEventListener('convey-invoke', () => (fired = true))
    let interrupted = false
    el.addEventListener('convey-interrupt', () => (interrupted = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(false)
    expect(interrupted).toBe(false)
  })

  it('dispatches convey-interrupt during progress when interruptible', () => {
    document.body.innerHTML = offerHtml('progress')
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.setAttribute('interruptible', '')

    let interrupted = false
    el.addEventListener('convey-interrupt', () => (interrupted = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(interrupted).toBe(true)
  })

  it('is inert in success and interrupted phases', () => {
    for (const phase of ['success', 'interrupted']) {
      document.body.innerHTML = offerHtml(phase)
      const el = document.querySelector('convey-offer') as ConveyOfferElement
      let fired = false
      el.addEventListener('convey-invoke', () => (fired = true))
      ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
      expect(fired).toBe(false)
    }
  })

  it('does not dispatch convey-invoke when the gate is unsatisfied, and escorts instead', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="email"><input /></convey-gate-location>
        ${offerHtml('invite')}
      </convey-system>
    `
    const system = document.querySelector('convey-system') as HTMLElement & {
      escortRegistry: ConveyEscortRegistry
    }
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.gate = new ConveyGate('email', () => false)

    const escortSpy = vi.spyOn(system.escortRegistry, 'escortTo')
    let fired = false
    el.addEventListener('convey-invoke', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(fired).toBe(false)
    expect(escortSpy).toHaveBeenCalledWith('email')
  })

  it('falls back to the invite slot for failure when no failure slot is provided', () => {
    document.body.innerHTML = `
      <convey-offer phase="failure">
        <span slot="invite">Send</span>
      </convey-offer>
    `
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    const inviteSlot = el.shadowRoot!.querySelector('slot[name="invite"]') as HTMLSlotElement
    expect(inviteSlot.classList.contains('active')).toBe(true)
  })

  it('uses its own failure slot when one is provided', () => {
    document.body.innerHTML = `
      <convey-offer phase="failure">
        <span slot="invite">Send</span>
        <span slot="failure">Retry</span>
      </convey-offer>
    `
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    const failureSlot = el.shadowRoot!.querySelector('slot[name="failure"]') as HTMLSlotElement
    const inviteSlot = el.shadowRoot!.querySelector('slot[name="invite"]') as HTMLSlotElement
    expect(failureSlot.classList.contains('active')).toBe(true)
    expect(inviteSlot.classList.contains('active')).toBe(false)
  })

  it('registers its weight into the nearest ancestor registry', () => {
    document.body.innerHTML = `<convey-system></convey-system>`
    const system = document.querySelector('convey-system') as HTMLElement & {
      weightRegistry: ConveyWeightRegistry
    }
    const offer = document.createElement('convey-offer')
    offer.setAttribute('weight', 'primary')
    system.appendChild(offer)
    expect(system.weightRegistry.primaryCount).toBe(1)
  })

  it('defaults its shape property to ConveyShape.Medium', () => {
    document.body.innerHTML = offerHtml('invite')
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    expect(el.shape).toBe(ConveyShape.Medium)
  })

  it('applies a shape set via the shape property to its box clip', () => {
    document.body.innerHTML = offerHtml('invite')
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.shape = ConveyShape.Circle
    expect(el.shape).toBe(ConveyShape.Circle)
    const box = el.shadowRoot!.querySelector('.box') as HTMLElement
    expect(box.style.borderRadius).toBe(ConveyShape.Circle.borderRadius)
  })
})

describe('convey-offer accessibility', () => {
  function mount(attrs = '') {
    document.body.innerHTML = `<convey-offer ${attrs}>
      <span slot="invite">Send</span><span slot="progress">...</span><span slot="success">ok</span>
    </convey-offer>`
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    return {
      el,
      box: el.shadowRoot!.querySelector('.box') as HTMLElement,
      status: el.shadowRoot!.querySelector('.status') as HTMLElement,
    }
  }
  const key = (target: Element, k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true })
    target.dispatchEvent(e)
    return e
  }

  it('the box is a focusable button named by purpose while the act can be taken', () => {
    const { box } = mount('purpose="Send message"')
    expect(box.getAttribute('role')).toBe('button')
    expect(box.tabIndex).toBe(0)
    expect(box.getAttribute('aria-label')).toBe('Send message')
    expect(box.getAttribute('aria-disabled')).toBe('false')
  })

  it('purpose is observed: changing it renames the box, removing it clears the name', () => {
    const { el, box } = mount('purpose="Send"')
    el.setAttribute('purpose', 'Resend')
    expect(box.getAttribute('aria-label')).toBe('Resend')
    el.removeAttribute('purpose')
    expect(box.hasAttribute('aria-label')).toBe(false)
  })

  it('Enter and Space act like a click', () => {
    const { el, box } = mount()
    const invoke = vi.fn()
    el.addEventListener('convey-invoke', invoke)
    expect(key(box, 'Enter').defaultPrevented).toBe(true)
    key(box, ' ')
    key(box, 'x')
    expect(invoke).toHaveBeenCalledTimes(2)
  })

  it('a key from slotted content is not taken as activation', () => {
    document.body.innerHTML = '<convey-offer><button slot="invite" id="inner">Send</button></convey-offer>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    const invoke = vi.fn()
    el.addEventListener('convey-invoke', invoke)
    const e = key(document.getElementById('inner')!, 'Enter')
    expect(invoke).not.toHaveBeenCalled()
    expect(e.defaultPrevented).toBe(false)
  })

  it('progress is aria-busy and aria-disabled unless interruptible; interruptible is live', () => {
    const { el, box } = mount('phase="progress"')
    expect(box.getAttribute('aria-busy')).toBe('true')
    expect(box.getAttribute('aria-disabled')).toBe('true')
    expect(box.tabIndex).toBe(-1)
    el.setAttribute('interruptible', '')
    expect(box.getAttribute('aria-disabled')).toBe('false')
    expect(box.tabIndex).toBe(0)
    el.removeAttribute('interruptible')
    expect(box.getAttribute('aria-disabled')).toBe('true')
  })

  it('success and interrupted are disabled and no longer busy', () => {
    const { el, box } = mount('phase="progress"')
    el.setAttribute('phase', 'success')
    expect(box.hasAttribute('aria-busy')).toBe(false)
    expect(box.getAttribute('aria-disabled')).toBe('true')
  })

  it('announces each phase change after the first, in words', () => {
    const { el, status } = mount('purpose="Send message"')
    expect(status.getAttribute('role')).toBe('status')
    expect(status.textContent).toBe('')
    el.setAttribute('phase', 'progress')
    expect(latestAnnouncement(status)).toBe('Send message: in progress')
    el.setAttribute('phase', 'success')
    expect(latestAnnouncement(status)).toBe('Send message: done')
    el.setAttribute('phase', 'failure')
    expect(latestAnnouncement(status)).toBe('Send message: failed')
    el.setAttribute('phase', 'interrupted')
    expect(latestAnnouncement(status)).toBe('Send message: interrupted')
    el.setAttribute('phase', 'invite')
    expect(status.textContent).toBe('')
  })

  it('does not announce on first render', () => {
    const { status } = mount('phase="success" purpose="Send"')
    expect(status.textContent).toBe('')
  })

  it('a gated act stays focusable', () => {
    const { el, box } = mount()
    el.gate = new ConveyGate('x', () => false)
    expect(box.tabIndex).toBe(0)
    expect(box.getAttribute('aria-disabled')).toBe('false')
  })
})

describe('convey-offer weight and failure slot', () => {
  function collectErrors() {
    const errors: unknown[] = []
    const on = (e: ErrorEvent) => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', on)
    return { errors, stop: () => window.removeEventListener('error', on) }
  }

  it('an invalid weight is reported instead of ignored', () => {
    const { errors, stop } = collectErrors()
    document.body.innerHTML = '<convey-system><convey-offer weight="mega"></convey-offer></convey-system>'
    stop()
    expect(errors).toHaveLength(1)
    expect(String((errors[0] as Error).message)).toContain('mega')
  })

  it('removing the weight attribute returns the registration to the secondary default', () => {
    document.body.innerHTML = '<convey-system><convey-offer weight="heroic"></convey-offer></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { weightRegistry: ConveyWeightRegistry }
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    expect(system.weightRegistry.declaredWeight(el)).toBe('heroic')
    el.removeAttribute('weight')
    expect(system.weightRegistry.declaredWeight(el)).toBe('secondary')
  })

  it('a failure slot added after connect takes over from the invite fallback', async () => {
    document.body.innerHTML = '<convey-offer phase="failure"><span slot="invite">Send</span></convey-offer>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    const active = () => el.shadowRoot!.querySelector('slot.active')?.getAttribute('name')
    expect(active()).toBe('invite')
    const failure = document.createElement('span')
    failure.slot = 'failure'
    failure.textContent = 'Retry'
    el.appendChild(failure)
    await new Promise((resolve) => setTimeout(resolve, 0)) // slotchange is dispatched in a microtask/task
    expect(active()).toBe('failure')
  })
})
