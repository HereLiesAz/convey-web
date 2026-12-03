import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/fuse.js'
import '../src/offer.js'
import '../src/system.js'
import { ConveyFuseElement, ConveyFuseJobs, fuseLengthMillis, nearestFuse, type ConveyFuseEventDetail } from '../src/fuse.js'
import { ConveyAct, defaultReversalWindows } from '../src/act.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveyOfferInvokeDetail } from '../src/offer.js'
import type { ConveySystemElement } from '../src/system.js'

const send = (scope?: 'detail' | 'item' | 'collection' | 'everything') =>
  ConveyAct.send({ id: 'message.send', subject: 'message.42', to: 'thread', scope })
const wipe = (scope: 'detail' | 'item' | 'collection' | 'everything' = 'everything') =>
  ConveyAct.destroyIrreversibly({ id: 'account.delete', subject: 'account', target: 'settings', scope })
const reversibleDestroy = () =>
  ConveyAct.destroy({
    id: 'message.delete',
    subject: 'message.41',
    target: 'inbox',
    inverse: ConveyAct.create({ id: 'message.restore', subject: 'message.41', into: 'inbox' }),
  })

function mountFuse(html = '<convey-fuse label="Message"><p>See you at six</p></convey-fuse>'): ConveyFuseElement {
  document.body.innerHTML = html
  return document.querySelector('convey-fuse') as ConveyFuseElement
}

function frameOf(fuse: ConveyFuseElement): HTMLElement {
  return fuse.shadowRoot!.querySelector('.frame') as HTMLElement
}

function statusOf(fuse: ConveyFuseElement): string {
  return fuse.shadowRoot!.querySelector('.status')!.textContent ?? ''
}

function record(fuse: ConveyFuseElement): Array<{ type: string; detail: ConveyFuseEventDetail }> {
  const events: Array<{ type: string; detail: ConveyFuseEventDetail }> = []
  for (const type of ['convey-fuse-start', 'convey-fuse-revert', 'convey-commit']) {
    fuse.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent<ConveyFuseEventDetail>).detail }))
  }
  return events
}

describe('fuseLengthMillis', () => {
  it('reads the residue-window table by scope, for acts with no inverse', () => {
    expect(fuseLengthMillis(send('detail'))).toBe(4_000)
    expect(fuseLengthMillis(send('item'))).toBe(10_000)
    expect(fuseLengthMillis(send('collection'))).toBe(30_000)
    expect(fuseLengthMillis(wipe('everything'))).toBe(60_000)
  })

  it('defaults to the item window for a send (its default scope)', () => {
    expect(fuseLengthMillis(send())).toBe(defaultReversalWindows.item)
  })

  it('is not reversalWindowMillis: an irreversible destruction still burns', () => {
    expect(fuseLengthMillis(wipe('item'))).toBe(10_000)
  })

  it('takes the same scaled windows a binding may use', () => {
    expect(fuseLengthMillis(send('item'), { detail: 1, item: 2, collection: 3, everything: 4 })).toBe(2)
  })

  it('refuses a reversible destruction, windows out of order, and non-acts', () => {
    expect(() => fuseLengthMillis(reversibleDestroy())).toThrow(ConveyViolationError)
    expect(() => fuseLengthMillis(send(), { detail: 5, item: 2, collection: 3, everything: 4 })).toThrow(ConveyViolationError)
    expect(() => fuseLengthMillis({} as ConveyAct)).toThrow(ConveyViolationError)
  })
})

describe('<convey-fuse> state machine', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('starts idle and is not a control until lit', () => {
    const fuse = mountFuse()
    expect(fuse.state).toBe('idle')
    expect(fuse.getAttribute('state')).toBe('idle')
    expect(frameOf(fuse).hasAttribute('role')).toBe(false)
    expect(frameOf(fuse).hasAttribute('tabindex')).toBe(false)
  })

  it('burns for the act-derived length, then commits once, at the true commit', () => {
    const fuse = mountFuse()
    const events = record(fuse)
    fuse.start(send())
    expect(fuse.state).toBe('burning')
    expect(fuse.getAttribute('state')).toBe('burning')
    expect(events.map((e) => e.type)).toEqual(['convey-fuse-start'])
    expect(events[0]!.detail.lengthMs).toBe(10_000)

    vi.advanceTimersByTime(9_999)
    expect(fuse.state).toBe('burning')
    expect(events).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(fuse.state).toBe('committed')
    expect(events.map((e) => e.type)).toEqual(['convey-fuse-start', 'convey-commit'])
    expect(events[1]!.detail.act?.id).toBe('message.send')
    expect(events[1]!.detail.remainingMs).toBe(0)

    vi.advanceTimersByTime(60_000)
    expect(events).toHaveLength(2)
  })

  it('length-ms overrides the derived length', () => {
    const fuse = mountFuse('<convey-fuse length-ms="2500"><p>x</p></convey-fuse>')
    fuse.start(wipe())
    expect(fuse.lengthMillis).toBe(2500)
    vi.advanceTimersByTime(2500)
    expect(fuse.state).toBe('committed')
  })

  it('a fuse with no act burns the item window', () => {
    const fuse = mountFuse()
    fuse.start()
    expect(fuse.lengthMillis).toBe(10_000)
  })

  it('a touch while burning reverts, never commits, and does not reach the content', () => {
    const fuse = mountFuse('<convey-fuse><button id="inner">Edit</button></convey-fuse>')
    const inner = document.getElementById('inner')!
    const innerClicks = vi.fn()
    inner.addEventListener('click', innerClicks)
    const events = record(fuse)
    fuse.start(send())
    vi.advanceTimersByTime(3_000)
    inner.click()
    expect(innerClicks).not.toHaveBeenCalled()
    expect(fuse.state).toBe('reverted')
    expect(events.map((e) => e.type)).toEqual(['convey-fuse-start', 'convey-fuse-revert'])
    expect(events[1]!.detail.remainingMs).toBe(7_000)
    vi.advanceTimersByTime(60_000)
    expect(events.map((e) => e.type)).not.toContain('convey-commit')
  })

  it.each(['Enter', ' ', 'Escape'])('%j on the burning frame reverts', (key) => {
    const fuse = mountFuse()
    fuse.start(send())
    frameOf(fuse).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    expect(fuse.state).toBe('reverted')
  })

  it('a reverted fuse can be lit again; a committed one cannot', () => {
    const fuse = mountFuse()
    fuse.start(send())
    fuse.revert()
    fuse.start()
    expect(fuse.state).toBe('burning')
    vi.advanceTimersByTime(10_000)
    expect(fuse.state).toBe('committed')
    fuse.start()
    expect(fuse.state).toBe('committed')
    fuse.revert()
    expect(fuse.state).toBe('committed')
  })

  it('a click after commit does nothing to the fuse and reaches the content', () => {
    const fuse = mountFuse('<convey-fuse><button id="inner">Edit</button></convey-fuse>')
    const innerClicks = vi.fn()
    document.getElementById('inner')!.addEventListener('click', innerClicks)
    fuse.start(send())
    vi.advanceTimersByTime(10_000)
    document.getElementById('inner')!.click()
    expect(fuse.state).toBe('committed')
    expect(innerClicks).toHaveBeenCalledTimes(1)
  })

  it('committed is honestly dead: no role, no tab stop, no name', () => {
    const fuse = mountFuse()
    fuse.start(send())
    expect(frameOf(fuse).getAttribute('role')).toBe('button')
    expect(frameOf(fuse).tabIndex).toBe(0)
    vi.advanceTimersByTime(10_000)
    const frame = frameOf(fuse)
    expect(frame.hasAttribute('role')).toBe(false)
    expect(frame.hasAttribute('tabindex')).toBe(false)
    expect(frame.hasAttribute('aria-label')).toBe(false)
    // Not greyed: nothing about the host's or the content's opacity or colour was touched.
    expect(fuse.style.opacity).toBe('')
    expect((fuse.firstElementChild as HTMLElement).style.opacity).toBe('')
    expect(fuse.firstElementChild!.hasAttribute('inert')).toBe(false)
  })

  it('pauses while the burning frame holds focus, and resumes when it leaves', () => {
    const fuse = mountFuse()
    fuse.start(send())
    vi.advanceTimersByTime(4_000)
    frameOf(fuse).dispatchEvent(new FocusEvent('focusin'))
    vi.advanceTimersByTime(30_000)
    expect(fuse.state).toBe('burning')
    expect(fuse.remainingMillis).toBe(6_000)
    frameOf(fuse).dispatchEvent(new FocusEvent('focusout'))
    vi.advanceTimersByTime(5_999)
    expect(fuse.state).toBe('burning')
    vi.advanceTimersByTime(1)
    expect(fuse.state).toBe('committed')
  })

  it('announces start, the time left, revert and commit in words', () => {
    const fuse = mountFuse()
    fuse.start(send())
    expect(statusOf(fuse)).toBe('Sending message in 10 seconds')
    expect(frameOf(fuse).getAttribute('aria-label')).toBe('Cancel sending message, 10 seconds left')
    vi.advanceTimersByTime(3_000)
    expect(frameOf(fuse).getAttribute('aria-label')).toBe('Cancel sending message, 7 seconds left')
    fuse.revert()
    expect(statusOf(fuse)).toBe('Message not sent')

    fuse.start()
    vi.advanceTimersByTime(10_000)
    expect(statusOf(fuse)).toBe('Message sent')
  })

  it('words an irreversible deletion by its verb, and an unlabelled fuse without a noun', () => {
    const fuse = mountFuse('<convey-fuse><p>Account</p></convey-fuse>')
    fuse.start(wipe('detail'))
    expect(statusOf(fuse)).toBe('Deleting in 4 seconds')
    vi.advanceTimersByTime(4_000)
    expect(statusOf(fuse)).toBe('Action deleted')
  })

  it('refuses a reversible destruction (it belongs in <convey-reversal>) and non-acts', () => {
    const fuse = mountFuse()
    expect(() => (fuse.act = reversibleDestroy())).toThrow(ConveyViolationError)
    expect(() => fuse.start(reversibleDestroy())).toThrow(ConveyViolationError)
    expect(() => (fuse.act = { id: 'x' } as unknown as ConveyAct)).toThrow(ConveyViolationError)
    expect(fuse.state).toBe('idle')
  })

  it('an act set before upgrade reaches the accessor', () => {
    const el = document.createElement('x-fuse-before-upgrade') as unknown as ConveyFuseElement
    const act = send('detail')
    ;(el as unknown as { act: ConveyAct }).act = act
    document.body.append(el as unknown as Node)
    customElements.define('x-fuse-before-upgrade', class extends ConveyFuseElement {})
    expect(Object.prototype.hasOwnProperty.call(el, 'act')).toBe(false)
    expect(el.act).toBe(act)
    expect(el.lengthMillis).toBe(4_000)
  })

  it('disconnecting a burning fuse commits it; a move does not', async () => {
    const fuse = mountFuse()
    const events = record(fuse)
    fuse.start(send())
    const other = document.createElement('div')
    document.body.append(other)
    other.append(fuse) // a move: disconnect and reconnect in one run
    await Promise.resolve()
    expect(fuse.state).toBe('burning')
    fuse.remove()
    await Promise.resolve()
    expect(fuse.state).toBe('committed')
    expect(events.map((e) => e.type)).toEqual(['convey-fuse-start', 'convey-commit'])
  })

  it('the commit voice is one short vibration where the API exists', () => {
    const vibrate = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    try {
      const fuse = mountFuse()
      fuse.start(send())
      expect(vibrate).not.toHaveBeenCalled()
      vi.advanceTimersByTime(10_000)
      expect(vibrate).toHaveBeenCalledTimes(1)
      expect(vibrate).toHaveBeenCalledWith(20)
    } finally {
      delete (navigator as unknown as { vibrate?: unknown }).vibrate
    }
  })

  it('registers its five jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-fuse><p>x</p></convey-fuse></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registry = system.employmentRegistry
    expect(ConveyFuseJobs).toEqual(['progress', 'interrupt', 'warn', 'confirm', 'report'])
    expect(registry.underEmployedCount).toBe(0)
    document.querySelector('convey-fuse')!.remove()
    expect(registry.underEmployedCount).toBe(0)
  })
})

describe('<convey-offer> inside a <convey-fuse>', () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('hands the fuse over as detail.fuse; the listener lights it, the offer does not', () => {
    vi.useFakeTimers()
    document.body.innerHTML = `
      <convey-fuse label="Account" id="fuse">
        <div><convey-offer purpose="Delete account"><span slot="invite">Delete</span></convey-offer></div>
      </convey-fuse>`
    const fuse = document.getElementById('fuse') as ConveyFuseElement
    const offer = document.querySelector('convey-offer') as HTMLElement & { act: ConveyAct | null }
    offer.act = wipe()
    const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
    const details: ConveyOfferInvokeDetail[] = []
    offer.addEventListener('convey-invoke', (e) => details.push((e as CustomEvent<ConveyOfferInvokeDetail>).detail))

    box.click()
    expect(details).toHaveLength(1)
    expect(details[0]!.fuse).toBe(fuse)
    expect(nearestFuse(offer)).toBe(fuse)
    expect(fuse.state).toBe('idle')

    ;(details[0]!.fuse as ConveyFuseElement).start(details[0]!.act)
    expect(fuse.state).toBe('burning')
    expect(fuse.lengthMillis).toBe(60_000)
    // While it burns, pressing the offer again is a touch on the fuse: it reverts.
    box.click()
    expect(fuse.state).toBe('reverted')
    expect(details).toHaveLength(1)
  })

  it('an offer outside any fuse carries fuse: null', () => {
    document.body.innerHTML = '<convey-offer><span slot="invite">Send</span></convey-offer>'
    const offer = document.querySelector('convey-offer') as HTMLElement & { act: ConveyAct | null }
    offer.act = send()
    let detail: ConveyOfferInvokeDetail | undefined
    offer.addEventListener('convey-invoke', (e) => (detail = (e as CustomEvent<ConveyOfferInvokeDetail>).detail))
    ;(offer.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(detail?.fuse).toBeNull()
  })
})
