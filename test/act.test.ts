import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/offer.js'
import '../src/system.js'
import '../src/reversal.js'
import {
  ConveyAct,
  ConveyActGate,
  ConveyActMeanings,
  ConveyActSignatures,
  ConveyPlace,
  actWeightOf,
  meaningOf,
  reducedSignature,
  resolveActEmphasis,
  reversalWindowMillis,
  type ConveyActVerb,
} from '../src/act.js'
import { ConveyGate, type ConveyEscortRegistry } from '../src/escort.js'
import { ConveyGrammar } from '../src/grammar.js'
import { ConveyReversalState } from '../src/reversal.js'
import { ConveyViolationError, type ConveyWeightRegistry } from '../src/weight.js'
import type { ConveyOfferElement, ConveyOfferInvokeDetail } from '../src/offer.js'
import * as api from '../src/index.js'

const restore = () => ConveyAct.create({ id: 'message.restore', subject: 'message.41', into: 'inbox' })
const remove = (scope?: 'detail' | 'item' | 'collection' | 'everything') =>
  ConveyAct.destroy({
    id: 'message.delete',
    subject: 'message.41',
    target: 'inbox',
    inverse: restore(),
    ...(scope ? { scope } : {}),
  })

// What an untyped JS caller can pass.
const loose = ConveyAct as unknown as Record<string, (options: unknown) => ConveyAct>

describe('ConveyAct factories and invariants (core Act.kt)', () => {
  it('a destroy without an inverse throws for an untyped caller', () => {
    expect(() => loose.destroy!({ id: 'd', subject: 's', target: 't' })).toThrow(ConveyViolationError)
    expect(() => loose.destroy!({ id: 'd', subject: 's', target: 't', inverse: null })).toThrow(/destroyIrreversibly/)
  })

  it("a destroy's inverse must be a create or alter of the same subject", () => {
    const send = ConveyAct.send({ id: 'x', subject: 's', to: 'r' })
    expect(() => loose.destroy!({ id: 'd', subject: 's', target: 't', inverse: send })).toThrow(/create.*alter/)
    const other = ConveyAct.create({ id: 'c', subject: 'other', into: 'i' })
    expect(() => ConveyAct.destroy({ id: 'd', subject: 's', target: 't', inverse: other })).toThrow(/acts on other/)
    const alter = ConveyAct.alter({ id: 'a', subject: 's', property: 'colour', target: 't' })
    expect(ConveyAct.destroy({ id: 'd', subject: 's', target: 't', inverse: alter }).inverse).toBe(alter)
  })

  it('a look-alike object is not an inverse', () => {
    const fake = { id: 'c', consequence: { kind: 'create', subject: 's', into: 'i', target: 'i' } }
    expect(() => loose.destroy!({ id: 'd', subject: 's', target: 't', inverse: fake })).toThrow(/not a ConveyAct/)
  })

  it("a create's inverse must destroy the same subject", () => {
    const destroyOther = ConveyAct.destroyIrreversibly({ id: 'd', subject: 'other', target: 't' })
    expect(() => ConveyAct.create({ id: 'c', subject: 's', into: 'i', inverse: destroyOther })).toThrow(/must destroy s/)
    const destroySame = ConveyAct.destroyIrreversibly({ id: 'd', subject: 's', target: 't' })
    expect(ConveyAct.create({ id: 'c', subject: 's', into: 'i', inverse: destroySame }).reversible).toBe(true)
  })

  it('destroyIrreversibly is the named opt-out: no inverse, not reversible', () => {
    const act = ConveyAct.destroyIrreversibly({ id: 'submission.finalise', subject: 'sub', target: 'authority' })
    expect(act.inverse).toBeNull()
    expect(act.reversible).toBe(false)
    expect(act.verb).toBe('destroy')
  })

  it('blank ids, subjects and addresses are refused', () => {
    expect(() => ConveyAct.reveal({ id: ' ', target: 'list' })).toThrow(ConveyViolationError)
    expect(() => ConveyAct.send({ id: 's', subject: '', to: 'r' })).toThrow(ConveyViolationError)
    expect(() => new ConveyActGate('g', '', () => true)).toThrow(/livesAt/)
    expect(() => new ConveyActGate('', 'field', () => true)).toThrow(/gate id/)
  })

  it('enter needs a place with an antecedent; a root is not entered', () => {
    expect(() => ConveyAct.enter({ id: 'go', place: ConveyPlace.root('home') })).toThrow(/root place/)
    const act = ConveyAct.enter({ id: 'go', place: ConveyPlace.from('detail', 'row.41') })
    expect(act.consequence.target).toBe('row.41')
    expect(act.reversible).toBe(true)
  })

  it('emphasis defaults to supporting and must be a level; scope must be a scope', () => {
    expect(ConveyAct.reveal({ id: 'r', target: 't' }).emphasis).toBe('supporting')
    expect(() => loose.send!({ id: 's', subject: 's', to: 'r', emphasis: 'hero' })).toThrow(/emphasis/)
    expect(() => loose.send!({ id: 's', subject: 's', to: 'r', scope: 'galaxy' })).toThrow(/scope/)
  })

  it('requires only gates with an address', () => {
    expect(() => loose.send!({ id: 's', subject: 's', to: 'r', requires: [new ConveyGate('x', () => true)] })).toThrow(
      /ConveyActGate/,
    )
  })

  it('an act is immutable once made', () => {
    const gates = [new ConveyActGate('g', 'field', () => true)]
    const act = ConveyAct.send({ id: 's', subject: 's', to: 'r', requires: gates })
    gates.push(new ConveyActGate('h', 'other', () => false))
    expect(act.requires).toHaveLength(1)
    expect(Object.isFrozen(act.consequence)).toBe(true)
  })
})

describe('derivations (core Grammar.kt, Weight.kt, Reversal.kt, ActEmphasis.kt)', () => {
  it('every consequence speaks its own verb, with its own signature', () => {
    expect(remove().verb).toBe('destroy')
    expect(remove().signature.leavesResidue).toBe(true)
    expect(ConveyAct.reveal({ id: 'r', target: 't' }).signature).toBe(ConveyActSignatures.reveal)
    expect(ConveyActSignatures.refuse.to).toBe('gate')
    expect(reducedSignature(ConveyActSignatures.enter)).toMatchObject({ translates: false, morphs: true })
  })

  it('maps verbs to grammar meanings only where the grammar has one', () => {
    expect(meaningOf('reveal')).toBe('reveal')
    expect(meaningOf('enter')).toBe('navigate')
    expect(meaningOf('return')).toBe('navigate')
    expect(meaningOf('refuse')).toBe('refuse')
    expect(meaningOf('yield')).toBe('yield')
    const unmapped: ConveyActVerb[] = ['create', 'destroy', 'alter', 'send']
    for (const verb of unmapped) expect(meaningOf(verb), verb).toBeUndefined()
    for (const meaning of Object.values(ConveyActMeanings)) {
      if (meaning !== undefined) expect(ConveyGrammar.Default.vocabulary.has(meaning)).toBe(true)
    }
  })

  it('weight is derived from consequence, scope and reversibility, as core', () => {
    expect(ConveyAct.reveal({ id: 'r', target: 't' }).weight).toBe('light')
    expect(ConveyAct.send({ id: 's', subject: 's', to: 'r' }).weight).toBe('medium')
    expect(ConveyAct.send({ id: 's', subject: 's', to: 'r', scope: 'collection' }).weight).toBe('heavy')
    // Reversibility lightens by a step, never below the class base.
    const undoableSend = ConveyAct.send({ id: 's', subject: 's', to: 'r', scope: 'collection', inverse: restore() })
    expect(undoableSend.weight).toBe('medium')
    expect(remove().weight).toBe('heavy')
    const alter = { kind: 'alter', subject: 's', property: 'p', target: 't' } as const
    expect(actWeightOf(alter, 'everything', false)).toBe('heavy')
    expect(actWeightOf(alter, 'everything', true)).toBe('medium')
  })

  it('emphasis resolves one rung lower when two Heroics contest the slot', () => {
    expect(resolveActEmphasis('heroic', 1)).toBe('heroic')
    expect(resolveActEmphasis('heroic', 2)).toBe('primary')
    expect(resolveActEmphasis('supporting', 3)).toBe('supporting')
  })

  it('the escort target is the first unmet gate address; a throwing condition is unmet', () => {
    let named = false
    const act = ConveyAct.send({
      id: 'invoice.send',
      subject: 'invoice.41',
      to: 'recipient',
      requires: [
        new ConveyActGate('recipient.chosen', 'recipient-field', () => named),
        new ConveyActGate('amount.read', 'amount-field', () => {
          throw new Error('unreadable')
        }),
      ],
    })
    expect(act.escortTarget()).toBe('recipient-field')
    named = true
    expect(act.blockingGate()?.id).toBe('amount.read')
    expect(act.escortTarget()).toBe('amount-field')
  })

  it('the reversal window follows scope, and is 0 with no inverse', () => {
    expect(reversalWindowMillis(remove('detail'))).toBe(4000)
    expect(reversalWindowMillis(remove())).toBe(10000)
    expect(reversalWindowMillis(remove('everything'))).toBe(60000)
    expect(reversalWindowMillis(ConveyAct.destroyIrreversibly({ id: 'd', subject: 's', target: 't' }))).toBe(0)
    expect(() => reversalWindowMillis(ConveyAct.reveal({ id: 'r', target: 't' }))).toThrow(/Only a destruction/)
    expect(() => reversalWindowMillis(remove(), { detail: 5, item: 5, collection: 6, everything: 7 })).toThrow()
  })

  it('is exported from the package entry point', () => {
    expect(api.ConveyAct).toBe(ConveyAct)
    expect(api.ConveyActGate).toBe(ConveyActGate)
    expect(api.reversalWindowMillis).toBe(reversalWindowMillis)
  })
})

function collectErrors() {
  const errors: unknown[] = []
  const on = (e: ErrorEvent) => {
    errors.push(e.error)
    e.preventDefault()
  }
  window.addEventListener('error', on)
  return { errors, stop: () => window.removeEventListener('error', on) }
}

const box = (el: ConveyOfferElement) => el.shadowRoot!.querySelector('.box') as HTMLElement

describe('<convey-offer> built from an act', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('declares its weight from the act emphasis, ignoring the attribute while set', () => {
    document.body.innerHTML = '<convey-system><convey-offer weight="tertiary"></convey-offer></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { weightRegistry: ConveyWeightRegistry }
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.act = ConveyAct.send({ id: 'invoice.send', subject: 'invoice.41', to: 'recipient', emphasis: 'heroic' })
    expect(system.weightRegistry.declaredWeight(el)).toBe('heroic')
    expect(el.getAttribute('resolved-weight')).toBe('heroic')
    el.setAttribute('weight', 'primary')
    expect(system.weightRegistry.declaredWeight(el)).toBe('heroic')
    el.act = null
    expect(system.weightRegistry.declaredWeight(el)).toBe('primary')
  })

  it('an act set before upgrade reaches the accessor', async () => {
    const el = document.createElement('convey-offer-late') as HTMLElement & { act: unknown }
    const act = ConveyAct.reveal({ id: 'more', target: 'list', emphasis: 'primary' })
    el.act = act
    document.body.appendChild(el)
    const { ConveyOfferElement } = await import('../src/offer.js')
    customElements.define('convey-offer-late', class extends ConveyOfferElement {})
    expect(el.act).toBe(act)
    expect(Object.prototype.hasOwnProperty.call(el, 'act')).toBe(false)
    expect(el.getAttribute('resolved-weight')).toBe('primary')
  })

  it('rejects anything but a ConveyAct', () => {
    const el = document.createElement('convey-offer') as ConveyOfferElement
    expect(() => {
      ;(el as unknown as { act: unknown }).act = { id: 'x' }
    }).toThrow(ConveyViolationError)
  })

  it('escorts to the blocking gate address instead of invoking, ignoring the gate property', async () => {
    document.body.innerHTML = `
      <convey-system>
        <convey-gate-location identity="recipient-field"><input /></convey-gate-location>
        <convey-offer></convey-offer>
      </convey-system>`
    const system = document.querySelector('convey-system') as HTMLElement & { escortRegistry: ConveyEscortRegistry }
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    let chosen = false
    el.gate = new ConveyGate('elsewhere', () => false)
    el.act = ConveyAct.send({
      id: 'invoice.send',
      subject: 'invoice.41',
      to: 'recipient',
      requires: [new ConveyActGate('recipient.chosen', 'recipient-field', () => chosen)],
    })
    const escort = vi.spyOn(system.escortRegistry, 'escortTo')
    const invoked: CustomEvent<ConveyOfferInvokeDetail>[] = []
    el.addEventListener('convey-invoke', (e) => invoked.push(e as CustomEvent<ConveyOfferInvokeDetail>))

    box(el).click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(invoked).toHaveLength(0)
    expect(escort).toHaveBeenCalledWith('recipient-field')

    chosen = true
    box(el).click()
    expect(invoked).toHaveLength(1)
    expect(invoked[0]!.detail).toMatchObject({ verb: 'send', meaning: undefined, reversal: null })
    expect(invoked[0]!.detail.act).toBe(el.act)
  })

  it("carries the act's grammar meaning on convey-invoke", () => {
    document.body.innerHTML = '<convey-offer></convey-offer>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.act = ConveyAct.enter({ id: 'open', place: ConveyPlace.from('detail', 'row.41') })
    let detail: ConveyOfferInvokeDetail | undefined
    el.addEventListener('convey-invoke', (e) => (detail = (e as CustomEvent<ConveyOfferInvokeDetail>).detail))
    box(el).click()
    expect(detail?.verb).toBe('enter')
    expect(detail?.meaning).toBe('navigate')
  })

  it('without an act, convey-invoke keeps carrying no detail', () => {
    document.body.innerHTML = '<convey-offer></convey-offer>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    let detail: unknown = 'unset'
    el.addEventListener('convey-invoke', (e) => (detail = (e as CustomEvent).detail))
    box(el).click()
    expect(detail).toBeNull()
  })

  it('a reversible destroy outside a <convey-reversal> is reported on connect and thrown from the setter', () => {
    const el = document.createElement('convey-offer') as ConveyOfferElement
    el.act = remove()
    const { errors, stop } = collectErrors()
    document.body.appendChild(el)
    stop()
    expect(errors).toHaveLength(1)
    expect(String((errors[0] as Error).message)).toContain('outside any <convey-reversal>')

    document.body.innerHTML = '<convey-offer></convey-offer>'
    const connected = document.querySelector('convey-offer') as ConveyOfferElement
    expect(() => (connected.act = remove())).toThrow(ConveyViolationError)
  })

  it('an irreversible destroy needs no reversal', () => {
    document.body.innerHTML = '<convey-offer></convey-offer>'
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    expect(() => (el.act = ConveyAct.destroyIrreversibly({ id: 'd', subject: 's', target: 't' }))).not.toThrow()
  })

  it('inside a reversal: derives the window, hands over the reversal, and its residue restores', () => {
    const item = { id: 'message.41' }
    const state = new ConveyReversalState([item])
    document.body.innerHTML = `
      <convey-reversal label="Message">
        <div slot="content"><convey-offer><span slot="invite">Delete</span></convey-offer></div>
      </convey-reversal>`
    const reversal = document.querySelector('convey-reversal') as HTMLElement & {
      state: ConveyReversalState<unknown>
      item: unknown
    }
    reversal.state = state
    reversal.item = item
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.act = remove('collection')
    expect(reversal.getAttribute('window-ms')).toBe('30000')
    // A later act re-derives the window this offer wrote.
    el.act = remove()
    expect(reversal.getAttribute('window-ms')).toBe('10000')

    el.addEventListener('convey-invoke', (e) => {
      const { reversal: r } = (e as CustomEvent<ConveyOfferInvokeDetail>).detail
      const host = r as unknown as { state: ConveyReversalState<unknown>; item: unknown }
      host.state.destroy(host.item)
    })
    box(el).click()
    expect(state.pending).toBe(item)
    ;(reversal.shadowRoot!.querySelector('.residue') as HTMLElement).click()
    expect(state.pending).toBeNull()
    expect(state.items).toEqual([item])
  })

  it("an explicit window-ms on the reversal wins over the act's", () => {
    document.body.innerHTML = `
      <convey-reversal window-ms="2500"><div slot="content"><convey-offer></convey-offer></div></convey-reversal>`
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.act = remove('everything')
    expect(document.querySelector('convey-reversal')!.getAttribute('window-ms')).toBe('2500')
  })
})

describe('ConveyAct.crossesNetwork (this port\'s fact, read by <convey-tether>)', () => {
  it('is true for a send and false for other verbs by default', () => {
    expect(ConveyAct.send({ id: 's', subject: 'm', to: 'thread' }).crossesNetwork).toBe(true)
    expect(ConveyAct.alter({ id: 'a', subject: 'm', property: 'pinned', target: 'm' }).crossesNetwork).toBe(false)
    expect(ConveyAct.destroyIrreversibly({ id: 'd', subject: 'm', target: 'inbox' }).crossesNetwork).toBe(false)
  })

  it('is declared by any factory, either way', () => {
    expect(ConveyAct.alter({ id: 'a', subject: 'm', property: 'pinned', target: 'm', crossesNetwork: true }).crossesNetwork).toBe(true)
    expect(ConveyAct.send({ id: 's', subject: 'm', to: 'outbox', crossesNetwork: false }).crossesNetwork).toBe(false)
  })

  it('must be a boolean', () => {
    expect(() =>
      ConveyAct.send({ id: 's', subject: 'm', to: 'thread', crossesNetwork: 'yes' as unknown as boolean }),
    ).toThrow(ConveyViolationError)
  })
})
