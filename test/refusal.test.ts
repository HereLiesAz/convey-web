import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/escort.js'
import '../src/offer.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/list-item.js'
import '../src/components/chip.js'
import { ConveyGate, announce, documentAnnouncer, latestAnnouncement, refusalReason } from '../src/escort.js'
import type { ConveyEscortRegistry, ConveyEscortedElement } from '../src/escort.js'
import type { ConveyOfferElement } from '../src/offer.js'
import type { ConveySwitchElement } from '../src/components/switch.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('refusalReason', () => {
  it('is the given reason, else "needs <identity>" as Kotlin ConveyEscorted says it', () => {
    expect(refusalReason('Add a recipient first', 'recipient')).toBe('Add a recipient first')
    expect(refusalReason(null, 'recipient')).toBe('needs recipient')
    expect(refusalReason('  ', 'recipient')).toBe('needs recipient')
  })
})

describe('a refused act says why', () => {
  it('<convey-escorted> announces its reason in a polite live region', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="email"><input /></convey-gate-location>
        <convey-escorted reason="Enter an email address first"><button>Submit</button></convey-escorted>
      </convey-system>`
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => false)
    el.querySelector('button')!.click()
    await settle()
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('Enter an email address first')
  })

  it('<convey-escorted> announces nothing when the gate is met', async () => {
    document.body.innerHTML = '<convey-system><convey-escorted><button>Submit</button></convey-escorted></convey-system>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => true)
    el.querySelector('button')!.click()
    await settle()
    expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('')
  })

  it('<convey-offer> announces "<purpose>: <reason>" on a refused press', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="recipient"><input /></convey-gate-location>
        <convey-offer purpose="Send"><span slot="invite">Send</span></convey-offer>
      </convey-system>`
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.gate = new ConveyGate('recipient', () => false)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    await settle()
    expect(el.shadowRoot!.querySelector('[role="status"]')!.textContent).toBe('Send: needs recipient')
  })
})

describe('<convey-switch gate>', () => {
  it('while the gate is unmet a toggle refuses and escorts: nothing changes, nothing fires, it stays alive', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="plan"><select><option>Free</option></select></convey-gate-location>
        <convey-switch auto aria-label="Sync" reason="Choose a plan first"></convey-switch>
      </convey-system>`
    const system = document.querySelector('convey-system') as HTMLElement & { escortRegistry: ConveyEscortRegistry }
    const sw = document.querySelector('convey-switch') as ConveySwitchElement
    sw.gate = new ConveyGate('plan', () => false)
    const escort = vi.spyOn(system.escortRegistry, 'escortTo')
    const changes: unknown[] = []
    sw.addEventListener('convey-change', (e) => changes.push((e as CustomEvent).detail))

    sw.click()
    await settle()

    expect(sw.checked).toBe(false)
    expect(changes).toEqual([])
    expect(escort).toHaveBeenCalledWith('plan')
    expect(sw.getAttribute('aria-disabled')).toBe('false')
    expect(sw.getAttribute('tabindex')).toBe('0')
    expect(document.querySelector('[data-convey-announcer]')!.textContent).toBe('Choose a plan first')
  })

  it('toggles once the gate is met', () => {
    document.body.innerHTML = '<convey-system><convey-switch auto aria-label="Sync"></convey-switch></convey-system>'
    const sw = document.querySelector('convey-switch') as ConveySwitchElement
    let ok = false
    sw.gate = new ConveyGate('plan', () => ok)
    ok = true
    sw.click()
    expect(sw.checked).toBe(true)
  })
})

describe('clickable surfaces leave nested controls their own clicks', () => {
  for (const tag of ['convey-card', 'convey-list-item']) {
    it(`<${tag} clickable> does not also activate for a click on a slotted button, but does for its own body`, () => {
      const slot = tag === 'convey-list-item' ? ' slot="trailing"' : ''
      const title = tag === 'convey-list-item' ? '<span slot="title" id="body">Row</span>' : '<span id="body">Card</span>'
      document.body.innerHTML = `<${tag} clickable>${title}<button${slot} id="action">Archive</button></${tag}>`
      const el = document.querySelector(tag)!
      let activations = 0
      el.addEventListener('convey-click', () => activations++)
      ;(document.querySelector('#action') as HTMLElement).click()
      expect(activations).toBe(0)
      ;(document.querySelector('#body') as HTMLElement).click()
      expect(activations).toBe(1)
    })
  }
})

describe('nested controls a clickable surface defers to', () => {
  const cases: Array<[string, string]> = [
    ['a label', '<label id="target">Name <input /></label>'],
    ['a role="radio"', '<span id="target" role="radio" aria-checked="false">Yes</span>'],
    ['a plaintext-only editable', '<span id="target" contenteditable="plaintext-only">note</span>'],
    ['a clickable chip', '<convey-chip id="target" clickable>Tag</convey-chip>'],
  ]
  for (const [name, html] of cases) {
    it(`a click on ${name} inside a clickable card does not activate the card`, () => {
      document.body.innerHTML = `<convey-card clickable><span id="body">Card</span>${html}</convey-card>`
      const card = document.querySelector('convey-card')!
      let activations = 0
      card.addEventListener('convey-click', () => activations++)
      const target = document.querySelector('#target') as HTMLElement
      const inner = (target.shadowRoot?.querySelector('[role="button"]') as HTMLElement | null) ?? target
      inner.click()
      expect(activations).toBe(0)
    })
  }

  it('a chip that is only a label does not block the card; its remove button does', () => {
    document.body.innerHTML = '<convey-card clickable><convey-chip removable>Tag</convey-chip></convey-card>'
    const card = document.querySelector('convey-card')!
    let activations = 0
    card.addEventListener('convey-click', () => activations++)
    const chip = document.querySelector('convey-chip')!
    ;(chip.shadowRoot!.querySelector('.chip') as HTMLElement).click()
    expect(activations).toBe(1)
    ;(chip.shadowRoot!.querySelector('.remove') as HTMLElement).click()
    expect(activations).toBe(1)
  })
})

describe('announcements are ordered and none is lost', () => {
  it('the same refusal twice in one frame is two announcements', () => {
    document.body.innerHTML = '<div role="status" aria-live="polite" id="r"></div>'
    const region = document.getElementById('r')!
    announce(region, 'needs email')
    announce(region, 'needs email')
    expect([...region.children].map((c) => c.textContent)).toEqual(['needs email', 'needs email'])
  })

  it('a refusal does not later overwrite a newer phase announcement on <convey-offer>', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="recipient"><input /></convey-gate-location>
        <convey-offer purpose="Send"><span slot="invite">Send</span></convey-offer>
      </convey-system>`
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    let ok = false
    el.gate = new ConveyGate('recipient', () => ok)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    ok = true
    el.setAttribute('phase', 'progress')
    await settle()
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(latestAnnouncement(status)).toBe('Send: in progress')
    expect([...status.children].map((c) => c.textContent)).toEqual(['Send: needs recipient', 'Send: in progress'])
  })

  it('two switches refused in one frame both speak through the shared region', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-switch aria-label="A" reason="Choose a plan first"></convey-switch>
        <convey-switch aria-label="B" reason="Verify your email first"></convey-switch>
      </convey-system>`
    const [a, b] = [...document.querySelectorAll('convey-switch')] as ConveySwitchElement[]
    a!.gate = new ConveyGate('plan', () => false)
    b!.gate = new ConveyGate('email', () => false)
    a!.click()
    b!.click()
    await settle()
    expect([...documentAnnouncer().children].map((c) => c.textContent)).toEqual([
      'Choose a plan first',
      'Verify your email first',
    ])
  })

  it('keeps only the last three announcements', () => {
    document.body.innerHTML = '<div id="r"></div>'
    const region = document.getElementById('r')!
    for (const n of [1, 2, 3, 4]) announce(region, String(n))
    expect(region.textContent).toBe('234')
  })
})

describe('reason and identity are text, never markup', () => {
  const payload = '<img src=x onerror="window.__xss = 1">'

  it('a reason with markup is announced as text and creates no element', async () => {
    document.body.innerHTML = '<convey-system><convey-escorted><button>Go</button></convey-escorted></convey-system>'
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.setAttribute('reason', payload)
    el.gate = new ConveyGate('email', () => false)
    el.querySelector('button')!.click()
    await settle()
    const status = el.shadowRoot!.querySelector('[role="status"]')!
    expect(latestAnnouncement(status)).toBe(payload)
    expect(el.shadowRoot!.querySelector('img')).toBeNull()
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined()
  })

  it('an identity with markup reaches the default reason as text', async () => {
    document.body.innerHTML = '<convey-system><convey-offer purpose="Send"><span slot="invite">Send</span></convey-offer></convey-system>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.gate = new ConveyGate(payload, () => false)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    await settle()
    expect(latestAnnouncement(el.shadowRoot!.querySelector('[role="status"]')!)).toBe(`Send: needs ${payload}`)
    expect(el.shadowRoot!.querySelector('img')).toBeNull()
  })

  it('no shadow template interpolates a value: escort.ts builds its markup from a literal', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const source = readFileSync(resolve(process.cwd(), 'src/escort.ts'), 'utf8')
    for (const match of source.matchAll(/innerHTML\s*=\s*`([\s\S]*?)`/g)) expect(match[1]).not.toContain('${')
  })
})

describe('appending live regions read only the new announcement', () => {
  it('the offer status, the escorted region and the document announcer are not atomic', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-escorted><button>Go</button></convey-escorted>
        <convey-offer purpose="Send"><span slot="invite">Send</span></convey-offer>
      </convey-system>`
    await settle()
    const regions = [
      document.querySelector('convey-offer')!.shadowRoot!.querySelector('[role="status"]')!,
      document.querySelector('convey-escorted')!.shadowRoot!.querySelector('[role="status"]')!,
      documentAnnouncer(),
    ]
    for (const region of regions) {
      // role="status" implies aria-atomic="true", which would re-read the kept history.
      expect(region.getAttribute('aria-atomic')).toBe('false')
      expect(region.getAttribute('aria-relevant')).toBe('additions')
    }
  })
})
