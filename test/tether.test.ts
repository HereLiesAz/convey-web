import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/tether.js'
import { ConveyTetherElement, ConveyTetherJobs, tetherGeometry, type ConveyTetherEventDetail } from '../src/tether.js'
import { ConveyAct } from '../src/act.js'
import { ConveyViolationError } from '../src/weight.js'
import type { ConveySystemElement } from '../src/system.js'

const send = (id = 'm1', to = 'thread') => ConveyAct.send({ id: `${id}.send`, subject: id, to })

function mount(network: 'online' | 'offline' | null = 'offline'): ConveyTetherElement {
  document.body.innerHTML = `
    <convey-tether label="Message" ${network === null ? '' : `network="${network}"`}>
      <header data-destination="thread">Ada</header>
      <p data-id="m1">See you at six</p>
      <p data-id="m2">Bring the map</p>
      <p data-id="m3" tabindex="-1" role="listitem">Pinned</p>
    </convey-tether>`
  return document.querySelector('convey-tether') as ConveyTetherElement
}

function record(tether: ConveyTetherElement): Array<{ type: string; detail: ConveyTetherEventDetail }> {
  const events: Array<{ type: string; detail: ConveyTetherEventDetail }> = []
  for (const type of ['convey-tether-hang', 'convey-tether-send', 'convey-tether-cancel']) {
    tether.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent<ConveyTetherEventDetail>).detail }))
  }
  return events
}

const item = (id: string) => document.querySelector(`[data-id="${id}"]`) as HTMLElement
const statusOf = (t: ConveyTetherElement) => t.shadowRoot!.querySelector('.status')!.textContent ?? ''
const pathsOf = (t: ConveyTetherElement) => [...t.shadowRoot!.querySelectorAll('svg path')]
const reasonsOf = (t: ConveyTetherElement) => [...t.shadowRoot!.querySelectorAll('.reason')].map((r) => r.textContent)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('tetherGeometry', () => {
  const dest = { x: 0, y: 0, width: 100, height: 40 }
  const itemBox = { x: 0, y: 200, width: 100, height: 40 }

  it('moves the item toward its destination, short of it, at most 16px', () => {
    expect(tetherGeometry(itemBox, dest).offset).toEqual({ x: 0, y: -16 })
    const near = tetherGeometry({ x: 0, y: 60, width: 100, height: 40 }, dest)
    expect(near.offset).toEqual({ x: 0, y: -9 }) // 15% of a 60px gap
  })

  it('runs from the item\'s facing edge (moved by the hang) to the destination\'s facing edge', () => {
    const g = tetherGeometry(itemBox, dest)
    expect(g.from).toEqual({ x: 50, y: 184 })
    expect(g.to).toEqual({ x: 50, y: 40 })
    expect(g.taut).toBe('M 50 184 Q 50 112 50 40')
  })

  it('slack bows across the line by 30% of its length, at most 48px, on its lower side', () => {
    const g = tetherGeometry(itemBox, dest)
    // Length 144: sag 43.2. A vertical line bows to the right (it cannot hang down without
    // folding back on itself); the quadratic's control point is twice the sag out.
    expect(g.slack).toBe('M 50 184 Q 136.4 112 50 40')
    // A horizontal line hangs down, by at most 48px.
    const far = tetherGeometry({ x: 0, y: 0, width: 100, height: 40 }, { x: 800, y: 0, width: 100, height: 40 })
    const [, , , , cx, cy] = far.slack.split(' ')
    expect(Number(cx)).toBeCloseTo((far.from.x + far.to.x) / 2, 0)
    expect(Number(cy) - far.from.y).toBeCloseTo(96, 0)
  })

  it('a sideways destination is reached from the side edges', () => {
    const g = tetherGeometry({ x: 0, y: 0, width: 100, height: 40 }, { x: 400, y: 0, width: 100, height: 40 })
    expect(g.offset).toEqual({ x: 16, y: 0 })
    expect(g.from).toEqual({ x: 116, y: 20 })
    expect(g.to).toEqual({ x: 400, y: 20 })
  })
})

describe('<convey-tether>', () => {
  it('reflects its connection; network overrides navigator.onLine', () => {
    const tether = mount(null)
    expect(tether.online).toBe(navigator.onLine)
    expect(tether.getAttribute('connection')).toBe(navigator.onLine ? 'online' : 'offline')
    tether.setAttribute('network', 'offline')
    expect(tether.online).toBe(false)
    expect(tether.getAttribute('connection')).toBe('offline')
  })

  it('follows the window\'s online/offline events under auto', () => {
    const tether = mount(null)
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      window.dispatchEvent(new Event('offline'))
      expect(tether.online).toBe(false)
      tether.send('m1', send())
      expect(tether.stateOf('m1')).toBe('hanging')
      onLine.mockReturnValue(true)
      window.dispatchEvent(new Event('online'))
      expect(tether.online).toBe(true)
      expect(tether.stateOf('m1')).toBe('flying')
    } finally {
      onLine.mockRestore()
    }
  })

  it('offline, a send is accepted and hangs: a slack line, the item a control that can be taken back', () => {
    const tether = mount('offline')
    const events = record(tether)
    tether.send('m1', send())
    expect(tether.stateOf('m1')).toBe('hanging')
    expect(events.map((e) => e.type)).toEqual(['convey-tether-hang'])
    expect(events[0]!.detail).toEqual({ id: 'm1', act: expect.any(ConveyAct), item: item('m1') })
    expect(pathsOf(tether)).toHaveLength(1)
    expect(item('m1').dataset.conveyTether).toBe('hanging')
    expect(item('m1').getAttribute('tabindex')).toBe('0')
    expect(item('m1').getAttribute('role')).toBe('button')
    expect(item('m1').getAttribute('aria-label')).toBe('See you at six, waiting for a connection. Press to take it back')
    expect(statusOf(tether)).toBe('Message waiting for a connection')
    // Nothing else says "offline": no banner, nothing greyed.
    expect(item('m1').style.opacity).toBe('')
    expect(item('m2').dataset.conveyTether).toBeUndefined()
  })

  it('back online, every hanging item flies, in order, and the caller is told to send', () => {
    const tether = mount('offline')
    const events = record(tether)
    tether.send('m1', send('m1'))
    tether.send('m2', send('m2'))
    tether.setAttribute('network', 'online')
    expect(events.map((e) => `${e.type}:${e.detail.id}`)).toEqual([
      'convey-tether-hang:m1',
      'convey-tether-hang:m2',
      'convey-tether-send:m1',
      'convey-tether-send:m2',
    ])
    expect(tether.stateOf('m1')).toBe('flying')
    expect(statusOf(tether)).toBe('Back online, sending 2')
    // Flying is not a control: the caller's own attributes are back.
    expect(item('m1').hasAttribute('tabindex')).toBe(false)
    expect(item('m1').hasAttribute('role')).toBe(false)
    expect(item('m1').hasAttribute('aria-label')).toBe(false)
    expect(item('m1').dataset.conveyTether).toBe('flying')
  })

  it('online, a send flies at once', () => {
    const tether = mount('online')
    const events = record(tether)
    tether.send('m1', send())
    expect(tether.stateOf('m1')).toBe('flying')
    expect(events.map((e) => e.type)).toEqual(['convey-tether-send'])
    expect(statusOf(tether)).toBe('Sending message')
  })

  it('land settles the item and takes the line into the destination', () => {
    const tether = mount('online')
    item('m1').style.transform = 'rotate(1deg)'
    tether.send('m1', send())
    expect(item('m1').style.transform).toMatch(/^translate\(.*\) rotate\(1deg\)$/)
    tether.land('m1')
    expect(tether.stateOf('m1')).toBe('idle')
    expect(item('m1').style.transform).toBe('rotate(1deg)')
    expect(item('m1').dataset.conveyTether).toBeUndefined()
    expect(pathsOf(tether)).toHaveLength(0)
    expect(statusOf(tether)).toBe('Message sent')
  })

  it('refuse brings it home with its reason, in words, until it is sent again', () => {
    const tether = mount('online')
    tether.send('m1', send())
    tether.refuse('m1', 'Ada blocked new messages')
    expect(tether.stateOf('m1')).toBe('refused')
    expect(item('m1').dataset.conveyTether).toBe('refused')
    expect(item('m1').style.transform).toBe('')
    expect(reasonsOf(tether)).toEqual(['Ada blocked new messages'])
    expect(statusOf(tether)).toBe('Message not sent: Ada blocked new messages')
    expect(pathsOf(tether)).toHaveLength(0)
    tether.send('m1', send())
    expect(reasonsOf(tether)).toEqual([])
    expect(tether.stateOf('m1')).toBe('flying')
    tether.refuse('m1', '')
    expect(reasonsOf(tether)).toEqual(['Not sent'])
    tether.clear('m1')
    expect(reasonsOf(tether)).toEqual([])
    expect(tether.stateOf('m1')).toBe('idle')
  })

  it.each([
    ['a click', (el: HTMLElement) => el.click()],
    ['Enter', (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))],
    ['Space', (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))],
  ])('%s on a hanging item takes it back, and does not reach the item\'s own handlers', (_name, press) => {
    const tether = mount('offline')
    const events = record(tether)
    const own = vi.fn()
    item('m1').addEventListener('click', own)
    tether.send('m1', send())
    press(item('m1'))
    expect(tether.stateOf('m1')).toBe('idle')
    expect(events.map((e) => e.type)).toEqual(['convey-tether-hang', 'convey-tether-cancel'])
    expect(own).not.toHaveBeenCalled()
    expect(statusOf(tether)).toBe('Message taken back')
    expect(item('m1').hasAttribute('tabindex')).toBe(false)
    // Reconnecting later sends nothing for it.
    tether.setAttribute('network', 'online')
    expect(events.map((e) => e.type)).not.toContain('convey-tether-send')
  })

  it('a flying item is not pulled back; clicks reach it', () => {
    const tether = mount('online')
    const own = vi.fn()
    item('m1').addEventListener('click', own)
    tether.send('m1', send())
    item('m1').click()
    expect(own).toHaveBeenCalledTimes(1)
    expect(tether.stateOf('m1')).toBe('flying')
  })

  it('keeps the caller\'s own tabindex and role, and gives them back', () => {
    const tether = mount('offline')
    tether.send('m3', send('m3'))
    expect(item('m3').getAttribute('tabindex')).toBe('-1')
    expect(item('m3').getAttribute('role')).toBe('listitem')
    tether.cancel('m3')
    expect(item('m3').getAttribute('tabindex')).toBe('-1')
    expect(item('m3').getAttribute('role')).toBe('listitem')
    expect(item('m3').hasAttribute('aria-label')).toBe(false)
  })

  it('sending an item already in flight does not send it twice', () => {
    const tether = mount('online')
    const events = record(tether)
    tether.send('m1', send())
    tether.send('m1', send())
    expect(events.filter((e) => e.type === 'convey-tether-send')).toHaveLength(1)
  })

  it('refuses an act that does not cross the network, a non-act, and an unknown item', () => {
    const tether = mount('offline')
    const local = ConveyAct.alter({ id: 'pin', subject: 'm1', property: 'pinned', target: 'm1' })
    expect(() => tether.send('m1', local)).toThrow(ConveyViolationError)
    expect(() => tether.send('m1', { id: 'x' } as unknown as ConveyAct)).toThrow(ConveyViolationError)
    expect(() => tether.send('nope', send())).toThrow(ConveyViolationError)
    const remote = ConveyAct.alter({ id: 'pin', subject: 'm1', property: 'pinned', target: 'm1', crossesNetwork: true })
    tether.send('m1', remote)
    expect(tether.stateOf('m1')).toBe('hanging')
    expect(statusOf(tether)).toBe('Message waiting for a connection')
    tether.setAttribute('network', 'online')
    expect(statusOf(tether)).toBe('Back online, saving 1')
  })

  it('an item the caller removes leaves the flight quietly', async () => {
    const tether = mount('offline')
    tether.send('m1', send())
    item('m1').remove()
    await Promise.resolve()
    expect(tether.stateOf('m1')).toBe('idle')
    expect(pathsOf(tether)).toHaveLength(0)
  })

  it('flies to the destination its act names, else to the first', () => {
    document.body.innerHTML = `
      <convey-tether network="offline">
        <header data-destination="ada">Ada</header>
        <header data-destination="bo">Bo</header>
        <p data-id="m1">Hi</p>
      </convey-tether>`
    const tether = document.querySelector('convey-tether') as ConveyTetherElement
    tether.send('m1', send('m1', 'bo'))
    expect(tether.stateOf('m1')).toBe('hanging')
    expect(statusOf(tether)).toBe('Item waiting for a connection')
  })

  it('registers its five jobs into the surface employment registry', () => {
    document.body.innerHTML = '<convey-system><convey-tether><p data-id="a">x</p></convey-tether></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyTetherJobs).toEqual(['progress', 'warn', 'interrupt', 'report', 'receive'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
    document.querySelector('convey-tether')!.remove()
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
