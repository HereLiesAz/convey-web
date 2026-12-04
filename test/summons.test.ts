import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/offer.js'
import '../src/summons.js'
import {
  ConveySummonsElement,
  ConveySummonsJobs,
  summonsMatch,
  summonsShortcutMatches,
  summonsTermsOf,
  type ConveySummonEventDetail,
  type ConveySummonsChangeDetail,
} from '../src/summons.js'
import { ConveyAct, ConveyActGate } from '../src/act.js'
import { ConveyActRegistry } from '../src/act-registry.js'
import { ConveyPracticeRegistry } from '../src/practice.js'
import type { ConveySystemElement } from '../src/system.js'
import type { ConveyOfferElement } from '../src/offer.js'

const restore = ConveyAct.create({ id: 'account.restore', subject: 'account', into: 'settings' })
const acts = {
  deleteAccount: ConveyAct.destroyIrreversibly({ id: 'account.delete', subject: 'account', target: 'settings' }),
  sendInvoice: ConveyAct.send({ id: 'invoice.send', subject: 'invoice', to: 'client' }),
  archive: ConveyAct.alter({ id: 'thread.archive', subject: 'thread', property: 'archived', target: 'inbox' }),
}

function mount(): { system: ConveySystemElement; summons: ConveySummonsElement; offers: Record<string, ConveyOfferElement> } {
  document.body.innerHTML = `
    <convey-system>
      <convey-summons label="Find an act"></convey-summons>
      <section>
        <convey-offer id="del" purpose="Delete account"><span slot="invite">Delete</span></convey-offer>
        <convey-offer id="inv" purpose="Send invoice"><span slot="invite">Send</span></convey-offer>
        <convey-offer id="arc" purpose="Archive thread"><span slot="invite">Archive</span></convey-offer>
        <convey-offer id="plain" purpose="No act"><span slot="invite">Plain</span></convey-offer>
      </section>
    </convey-system>`
  const offers = {
    del: document.getElementById('del') as ConveyOfferElement,
    inv: document.getElementById('inv') as ConveyOfferElement,
    arc: document.getElementById('arc') as ConveyOfferElement,
    plain: document.getElementById('plain') as ConveyOfferElement,
  }
  offers.inv.act = acts.sendInvoice
  offers.arc.act = acts.archive
  offers.del.act = acts.deleteAccount
  return {
    system: document.querySelector('convey-system') as ConveySystemElement,
    summons: document.querySelector('convey-summons') as ConveySummonsElement,
    offers,
  }
}

function inputOf(summons: ConveySummonsElement): HTMLInputElement {
  return summons.shadowRoot!.querySelector('input')!
}

function statusOf(summons: ConveySummonsElement): string {
  return summons.shadowRoot!.querySelector('.status')!.textContent ?? ''
}

function type(summons: ConveySummonsElement, text: string): void {
  const input = inputOf(summons)
  input.value = text
  input.dispatchEvent(new Event('input'))
}

function key(summons: ConveySummonsElement, k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  inputOf(summons).dispatchEvent(e)
  return e
}

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('summonsTermsOf / summonsMatch', () => {
  it('derives terms from the verb, the id, the consequence and the label', () => {
    expect(summonsTermsOf(acts.sendInvoice, 'Send invoice Send')).toEqual(['send', 'invoice', 'client'])
    expect(summonsTermsOf(acts.archive)).toEqual(['alter', 'thread', 'archive', 'archived', 'inbox'])
    expect(summonsTermsOf(restore)).toEqual(['create', 'account', 'restore', 'settings'])
  })

  it('every query word must begin a term; an empty query matches nothing', () => {
    const candidates = [{ terms: ['destroy', 'account', 'delete'] }, { terms: ['send', 'invoice'] }]
    expect(summonsMatch('del', candidates).matches).toEqual([0])
    expect(summonsMatch('  Delete ACC ', candidates).matches).toEqual([0])
    expect(summonsMatch('send account', candidates).matches).toEqual([])
    expect(summonsMatch('', candidates)).toEqual({ matches: [], unknown: [] })
  })

  it('reports words no candidate knows, and matches an alias as its whole term', () => {
    const candidates = [{ terms: ['delete', 'account'] }, { terms: ['send'] }]
    expect(summonsMatch('erase', candidates)).toEqual({ matches: [], unknown: ['erase'] })
    const aliases = new Map([['erase', 'delete']])
    expect(summonsMatch('erase', candidates, aliases)).toEqual({ matches: [0], unknown: [] })
    // An alias is the term itself, not a prefix of it.
    expect(summonsMatch('erase', [{ terms: ['deleted'] }], aliases).matches).toEqual([])
  })
})

describe('<convey-summons>', () => {
  it('finds the acts the surface offers, through the system act registry', () => {
    const { system, summons, offers } = mount()
    expect(system.actRegistry).toBeInstanceOf(ConveyActRegistry)
    expect(system.actRegistry.entries().map((e) => e.element)).toEqual([offers.del, offers.inv, offers.arc])
    offers.plain.act = ConveyAct.reveal({ id: 'plain.reveal', target: 'x' })
    expect(system.actRegistry.size).toBe(4)
    offers.plain.act = null
    offers.arc.remove()
    expect(system.actRegistry.entries().map((e) => e.element)).toEqual([offers.del, offers.inv])
    expect(summons.results).toEqual([])
  })

  it('does not match an offer that is hidden or inert, since there is nowhere to lift it', () => {
    const { summons, offers } = mount()
    offers.del.hidden = true
    type(summons, 'del')
    expect(summons.results).toEqual([])
    offers.del.hidden = false
    offers.del.parentElement!.setAttribute('inert', '')
    type(summons, 'dele')
    expect(summons.results).toEqual([])
    offers.del.parentElement!.removeAttribute('inert')
    type(summons, 'delet')
    expect(summons.results.map((m) => m.element)).toEqual([offers.del])
  })

  it('typing lifts the matches where they are and recedes the rest; clearing restores', () => {
    const { summons, offers } = mount()
    offers.inv.style.opacity = '0.9'
    type(summons, 'del')
    expect(summons.results.map((m) => m.element)).toEqual([offers.del])
    expect(offers.del.dataset.conveySummons).toBe('lifted')
    expect(offers.del.style.transform).toBe('translateY(-4px) scale(1.04)')
    expect(offers.inv.dataset.conveySummons).toBe('receded')
    expect(offers.inv.style.opacity).toBe('0.35')
    expect(offers.inv.style.transform).toBe('scale(0.97)')
    // An offer with no act is not the summons's to touch.
    expect(offers.plain.dataset.conveySummons).toBeUndefined()
    // The active match is marked whatever the motion policy.
    expect(offers.del.style.outline).toMatch(/^2px solid currentcolor$/i)

    key(summons, 'Escape')
    expect(summons.query).toBe('')
    expect(offers.del.dataset.conveySummons).toBeUndefined()
    expect(offers.del.style.transform).toBe('')
    expect(offers.del.style.outline).toBe('')
    expect(offers.inv.style.opacity).toBe('0.9')
    expect(offers.inv.style.transform).toBe('')
  })

  it('matches by purpose, verb and consequence words', () => {
    const { summons, offers } = mount()
    type(summons, 'send')
    expect(summons.results.map((m) => m.element)).toEqual([offers.inv])
    type(summons, 'thread')
    expect(summons.results.map((m) => m.element)).toEqual([offers.arc])
    type(summons, 'a')
    expect(summons.results.map((m) => m.element)).toEqual([offers.del, offers.arc])
  })

  it('announces the count and names, the active match, and no match, in words', () => {
    const { summons } = mount()
    type(summons, 'a')
    expect(statusOf(summons)).toBe('2 acts: Delete account, Archive thread')
    key(summons, 'ArrowDown')
    expect(statusOf(summons)).toBe('2 of 2: Archive thread')
    key(summons, 'ArrowDown')
    expect(statusOf(summons)).toBe('1 of 2: Delete account')
    key(summons, 'ArrowUp')
    expect(summons.active?.act.id).toBe('thread.archive')
    type(summons, 'zzz')
    expect(statusOf(summons)).toBe('No act matches “zzz”')
  })

  it('no match changes nothing on the page; the field resists once', () => {
    const { summons, offers } = mount()
    const field = summons.shadowRoot!.querySelector('.field') as HTMLElement
    const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel() {} }))
    ;(field as unknown as { animate: unknown }).animate = animate
    type(summons, 'zz')
    expect(offers.del.dataset.conveySummons).toBeUndefined()
    expect(offers.inv.style.opacity).toBe('')
    expect(animate).toHaveBeenCalledTimes(1)
    type(summons, 'zzz')
    expect(animate).toHaveBeenCalledTimes(1)
    type(summons, 'del')
    type(summons, 'dez')
    expect(animate).toHaveBeenCalledTimes(2)
  })

  it('arrow keys move the active match, which carries the outline', () => {
    const { summons, offers } = mount()
    type(summons, 'a')
    expect(summons.active?.element).toBe(offers.del)
    expect(key(summons, 'ArrowDown').defaultPrevented).toBe(true)
    expect(summons.active?.element).toBe(offers.arc)
    expect(offers.arc.style.outline).toMatch(/^2px solid currentcolor$/i)
    expect(offers.del.style.outline).toBe('')
  })

  it('choosing an unpractised act escorts: it focuses the control and does not invoke it', () => {
    const { summons, offers } = mount()
    const invoked = vi.fn()
    offers.arc.addEventListener('convey-invoke', invoked)
    const chosen: ConveySummonEventDetail[] = []
    summons.addEventListener('convey-summon', (e) => chosen.push((e as CustomEvent<ConveySummonEventDetail>).detail))
    type(summons, 'arch')
    key(summons, 'Enter')
    expect(invoked).not.toHaveBeenCalled()
    expect(chosen).toEqual([{ act: acts.archive, element: offers.arc, mode: 'escort', query: 'arch' }])
    expect(offers.arc.shadowRoot!.activeElement).toBe(offers.arc.shadowRoot!.querySelector('.box'))
    expect(summons.query).toBe('')
    expect(offers.arc.dataset.conveySummons).toBeUndefined()
  })

  it('counts real invocations; once fluent, choosing presses the real control', () => {
    const { summons, offers } = mount()
    summons.setAttribute('fluent-after', '2')
    const invoked = vi.fn()
    offers.arc.addEventListener('convey-invoke', invoked)
    offers.arc.click()
    expect(summons.practice.operationCount('thread.archive')).toBe(1)
    expect(summons.isFluent(acts.archive)).toBe(false)
    offers.arc.click()
    expect(summons.isFluent(acts.archive)).toBe(true)

    const modes: string[] = []
    summons.addEventListener('convey-summon', (e) => modes.push((e as CustomEvent<ConveySummonEventDetail>).detail.mode))
    type(summons, 'archive')
    key(summons, 'Enter')
    expect(modes).toEqual(['invoke'])
    expect(invoked).toHaveBeenCalledTimes(3)
    expect(summons.query).toBe('')
  })

  it('a fluent choice still goes through the gate: a blocked act refuses instead', () => {
    const { summons, offers } = mount()
    const blocked = ConveyAct.send({
      id: 'invoice.send',
      subject: 'invoice',
      to: 'client',
      requires: [new ConveyActGate('client.email', 'email', () => false)],
    })
    offers.inv.act = blocked
    summons.practice.seed('invoice.send', 10)
    const invoked = vi.fn()
    offers.inv.addEventListener('convey-invoke', invoked)
    type(summons, 'invoice')
    key(summons, 'Enter')
    expect(invoked).not.toHaveBeenCalled()
  })

  it('a cancelled convey-summon leaves the choice to the caller', () => {
    const { summons, offers } = mount()
    summons.addEventListener('convey-summon', (e) => e.preventDefault())
    type(summons, 'arch')
    summons.choose()
    expect(summons.query).toBe('arch')
    expect(offers.arc.dataset.conveySummons).toBe('lifted')
  })

  it('pressing a lifted control directly also restores the page', () => {
    const { summons, offers } = mount()
    type(summons, 'a')
    offers.arc.click()
    expect(summons.query).toBe('')
    expect(offers.del.dataset.conveySummons).toBeUndefined()
  })

  it('resolves an unknown word through the injected resolver, asynchronously', async () => {
    const { summons, offers } = mount()
    const resolver = vi.fn(async (word: string, known: readonly string[]) => (word === 'erase' && known.includes('delete') ? 'delete' : null))
    summons.resolver = resolver
    const changes: ConveySummonsChangeDetail[] = []
    summons.addEventListener('convey-summons-change', (e) => changes.push((e as CustomEvent<ConveySummonsChangeDetail>).detail))
    type(summons, 'erase')
    expect(summons.results).toEqual([])
    // While a word is still being resolved, nothing is announced yet.
    expect(statusOf(summons)).toBe('')
    await vi.waitFor(() => expect(summons.results.map((m) => m.element)).toEqual([offers.del]))
    expect(statusOf(summons)).toBe('“erase” as delete. 1 act: Delete account')
    expect(changes.at(-1)?.resolved).toEqual({ erase: 'delete' })
    expect(resolver).toHaveBeenCalledTimes(1)
    // Resolved once: typing it again does not ask again.
    type(summons, '')
    type(summons, 'erase')
    expect(summons.results.map((m) => m.element)).toEqual([offers.del])
    expect(resolver).toHaveBeenCalledTimes(1)
  })

  it('ignores a resolver answer that is not one of the known terms, and a throwing resolver', async () => {
    const { summons } = mount()
    summons.resolver = () => 'obliterate'
    type(summons, 'nuke')
    expect(summons.results).toEqual([])
    expect(statusOf(summons)).toBe('No act matches “nuke”')
    summons.resolver = () => {
      throw new Error('no data')
    }
    type(summons, 'wipe')
    expect(statusOf(summons)).toBe('No act matches “wipe”')
  })

  it('labels the field, and takes a shared practice registry', () => {
    const { summons } = mount()
    expect(inputOf(summons).getAttribute('aria-label')).toBe('Find an act')
    summons.removeAttribute('label')
    expect(inputOf(summons).getAttribute('aria-label')).toBe('Find an act')
    summons.setAttribute('label', 'Do')
    expect(inputOf(summons).getAttribute('aria-label')).toBe('Do')
    const shared = new ConveyPracticeRegistry()
    summons.practice = shared
    expect(summons.practice).toBe(shared)
    expect(() => (summons.practice = {} as ConveyPracticeRegistry)).toThrow(TypeError)
  })

  it('an offer registered while a query stands joins the result', () => {
    const { summons } = mount()
    type(summons, 'restore')
    expect(summons.results).toEqual([])
    const late = document.createElement('convey-offer') as ConveyOfferElement
    late.setAttribute('purpose', 'Restore account')
    document.querySelector('section')!.append(late)
    late.act = restore
    expect(summons.results.map((m) => m.element)).toEqual([late])
  })

  it('a removed summons gives every offer back as it was', () => {
    const { summons, offers } = mount()
    type(summons, 'del')
    summons.remove()
    expect(offers.del.style.transform).toBe('')
    expect(offers.inv.style.opacity).toBe('')
  })

  it('registers its five jobs into the surface employment registry', () => {
    const { system, summons } = mount()
    expect(ConveySummonsJobs).toEqual(['locate', 'identify', 'separate', 'navigate', 'report'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
    summons.remove()
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })

  it('properties set before upgrade reach their accessors', () => {
    const el = document.createElement('x-summons-before-upgrade') as unknown as ConveySummonsElement
    const resolver = () => null
    ;(el as unknown as { resolver: unknown }).resolver = resolver
    document.body.append(el as unknown as Node)
    customElements.define('x-summons-before-upgrade', class extends ConveySummonsElement {})
    expect(Object.prototype.hasOwnProperty.call(el, 'resolver')).toBe(false)
    expect(el.resolver).toBe(resolver)
  })

  it('a shortcut set before upgrade reaches its accessor and follows later attribute changes', () => {
    const el = document.createElement('x-summons-shortcut-before-upgrade') as unknown as ConveySummonsElement
    ;(el as unknown as { shortcut: unknown }).shortcut = 'Control+K'
    document.body.append(el as unknown as Node)
    customElements.define('x-summons-shortcut-before-upgrade', class extends ConveySummonsElement {})
    expect(Object.prototype.hasOwnProperty.call(el, 'shortcut')).toBe(false)
    expect(el.getAttribute('shortcut')).toBe('Control+K')
    el.setAttribute('shortcut', 'Meta+J')
    expect(el.shortcut).toBe('Meta+J')
    expect(el.shadowRoot!.querySelector('input')!.getAttribute('aria-keyshortcuts')).toBe('Meta+J')
  })

  it('does not match an offer under an inert ancestor in the flat tree (through a slot)', () => {
    const { summons, offers } = mount()
    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).innerHTML = '<div inert><slot></slot></div>'
    offers.inv.before(host)
    host.append(offers.inv)
    type(summons, 'send')
    expect(summons.results).toEqual([])
  })

  it('does not choose a match that left the page after it was found', () => {
    const { summons, offers } = mount()
    const chosen: ConveySummonEventDetail[] = []
    summons.addEventListener('convey-summon', (e) => chosen.push((e as CustomEvent<ConveySummonEventDetail>).detail))
    type(summons, 'delete')
    const entry = summons.active
    expect(entry?.element).toBe(offers.del)
    offers.del.hidden = true
    summons.choose(entry)
    key(summons, 'Enter')
    expect(chosen).toEqual([])
    expect(summons.results).toEqual([])
  })

  it('asks the resolver again once the visible acts change', async () => {
    const { summons, offers } = mount()
    const resolver = vi.fn(async (word: string, known: readonly string[]) => (word === 'mail' && known.includes('send') ? 'send' : null))
    summons.resolver = resolver
    offers.inv.hidden = true
    type(summons, 'mail')
    await vi.waitFor(() => expect(statusOf(summons)).toBe('No act matches “mail”'))
    offers.inv.hidden = false
    type(summons, '')
    type(summons, 'mail')
    await vi.waitFor(() => expect(summons.results.map((m) => m.element)).toEqual([offers.inv]))
    expect(resolver).toHaveBeenCalledTimes(2)
  })
})

const keyOf = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
})

describe('summonsShortcutMatches', () => {
  it('matches a bare key and refuses one held with a command modifier', () => {
    expect(summonsShortcutMatches('/', keyOf('/'))).toBe(true)
    expect(summonsShortcutMatches('/', keyOf('/', { ctrlKey: true }))).toBe(false)
    expect(summonsShortcutMatches('/', keyOf('k'))).toBe(false)
  })

  it('needs exactly the declared modifiers, case-insensitively', () => {
    expect(summonsShortcutMatches('Control+K Meta+K', keyOf('k', { ctrlKey: true }))).toBe(true)
    expect(summonsShortcutMatches('Control+K Meta+K', keyOf('K', { metaKey: true }))).toBe(true)
    expect(summonsShortcutMatches('Control+K', keyOf('k'))).toBe(false)
    expect(summonsShortcutMatches('Control+K', keyOf('k', { ctrlKey: true, altKey: true }))).toBe(false)
  })

  it('reads Shift strictly for letters and leniently for symbols', () => {
    expect(summonsShortcutMatches('Control+K', keyOf('K', { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(summonsShortcutMatches('Control+Shift+K', keyOf('K', { ctrlKey: true, shiftKey: true }))).toBe(true)
    expect(summonsShortcutMatches('?', keyOf('?', { shiftKey: true }))).toBe(true)
    expect(summonsShortcutMatches('Control++', keyOf('+', { ctrlKey: true }))).toBe(true)
  })

  it('reads the ARIA key name Space as the space bar', () => {
    expect(summonsShortcutMatches('Space', keyOf(' '))).toBe(true)
    expect(summonsShortcutMatches('Control+Space', keyOf(' ', { ctrlKey: true }))).toBe(true)
    expect(summonsShortcutMatches('Space', keyOf('s'))).toBe(false)
  })

  it('matches nothing for none or an empty list', () => {
    expect(summonsShortcutMatches('none', keyOf('/'))).toBe(false)
    expect(summonsShortcutMatches('', keyOf('/'))).toBe(false)
  })
})

describe('<convey-summons> shortcut', () => {
  const press = (target: EventTarget, k: string, mods: Partial<KeyboardEventInit> = {}): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true, ...mods })
    target.dispatchEvent(e)
    return e
  }
  const field = (s: ConveySummonsElement) => s.shadowRoot!.querySelector('input')!

  it('focuses and selects the field on / and publishes it as aria-keyshortcuts', () => {
    const { summons, offers } = mount()
    summons.query = 'delete'
    offers.inv.focus()
    const e = press(document.body, '/')
    expect(e.defaultPrevented).toBe(true)
    expect(summons.shadowRoot!.activeElement).toBe(field(summons))
    expect(field(summons).selectionStart).toBe(0)
    expect(field(summons).selectionEnd).toBe('delete'.length)
    expect(field(summons).getAttribute('aria-keyshortcuts')).toBe('/')
  })

  it('leaves a bare key to a text field the person is typing in, but takes a command combination', () => {
    const { summons } = mount()
    summons.setAttribute('shortcut', '/ Control+K')
    const box = document.createElement('textarea')
    document.body.append(box)
    box.focus()
    expect(press(box, '/').defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(box)
    expect(press(box, 'k', { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(summons.shadowRoot!.activeElement).toBe(field(summons))
    expect(field(summons).getAttribute('aria-keyshortcuts')).toBe('/ Control+K')
  })

  it('returns focus to where it was on Escape in an empty field', () => {
    const { summons } = mount()
    const origin = document.createElement('button')
    document.body.append(origin)
    origin.focus()
    press(origin, '/')
    expect(summons.shadowRoot!.activeElement).toBe(field(summons))
    press(field(summons), 'Escape')
    expect(document.activeElement).toBe(origin)
  })

  it('returns focus to the control inside another shadow root, not to its host', () => {
    const { summons } = mount()
    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).innerHTML = '<button>inner</button>'
    document.body.append(host)
    const inner = host.shadowRoot!.querySelector('button')!
    inner.focus()
    press(inner, '/')
    expect(summons.shadowRoot!.activeElement).toBe(field(summons))
    press(field(summons), 'Escape')
    expect(host.shadowRoot!.activeElement).toBe(inner)
  })

  it('leaves the key alone when an ancestor in the flat tree is inert', () => {
    const { summons } = mount()
    const host = document.createElement('div')
    host.attachShadow({ mode: 'open' }).innerHTML = '<div inert><slot></slot></div>'
    summons.before(host)
    host.append(summons)
    expect(press(document.body, '/').defaultPrevented).toBe(false)
  })

  it('does nothing when off, hidden, already handled or disconnected', () => {
    const { summons } = mount()
    summons.setAttribute('shortcut', 'none')
    expect(press(document.body, '/').defaultPrevented).toBe(false)
    expect(field(summons).hasAttribute('aria-keyshortcuts')).toBe(false)
    summons.removeAttribute('shortcut')
    summons.hidden = true
    expect(press(document.body, '/').defaultPrevented).toBe(false)
    summons.hidden = false
    const taken = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })
    taken.preventDefault()
    document.body.dispatchEvent(taken)
    expect(summons.shadowRoot!.activeElement).toBe(null)
    summons.remove()
    expect(press(document.body, '/').defaultPrevented).toBe(false)
  })

  it('two summonses answer one press once', () => {
    const { summons } = mount()
    const second = document.createElement('convey-summons') as ConveySummonsElement
    document.querySelector('convey-system')!.append(second)
    press(document.body, '/')
    const focused = [summons, second].filter((s) => s.shadowRoot!.activeElement === field(s))
    expect(focused).toHaveLength(1)
  })
})
