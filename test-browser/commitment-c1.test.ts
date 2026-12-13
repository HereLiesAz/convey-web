import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/ledger.js'
import '../src/checkpoint.js'
import '../src/staging.js'
import '../src/seal.js'
import '../src/receipt.js'
import '../src/sweep.js'
import { ConveyAct } from '../src/act.js'
import { ConveyLedgerState, type ConveyLedgerElement } from '../src/ledger.js'
import { ConveyCheckpointState, type ConveyCheckpointElement } from '../src/checkpoint.js'
import { ConveyStagingState, type ConveyStagingElement } from '../src/staging.js'
import type { ConveySealElement } from '../src/seal.js'
import { ConveyReceiptState, type ConveyReceiptElement } from '../src/receipt.js'
import { ConveySweepState, type ConveySweepElement } from '../src/sweep.js'

// What only a layout engine answers for the commitment elements: where things sit, what colour and
// shape they take from <convey-system>, that the animations they promise play (the reduced-motion
// counterpart is commitment-c1.reduced.test.ts), and that a real press holds a seal.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(html: string, systemAttrs = ''): HTMLElement {
  document.body.style.cssText = 'margin:0'
  document.body.innerHTML = `<convey-system ${systemAttrs}><div style="padding:20px;width:420px">${html}</div></convey-system>`
  return document.querySelector('convey-system') as HTMLElement
}

const part = (host: Element, selector: string) => host.shadowRoot!.querySelector(selector) as HTMLElement
const box = (el: Element) => el.getBoundingClientRect()
const PRIMARY = 'rgb(208, 188, 255)'
const ERROR = 'rgb(242, 184, 181)'

describe('<convey-ledger>', () => {
  const entries = () => [
    { id: 'sub', label: 'Subtotal', value: '$400' },
    { id: 'tot', label: 'Total', value: '$400', emphasized: true },
  ]
  function ledger(systemAttrs = ''): { el: ConveyLedgerElement; state: ConveyLedgerState } {
    const sys = mount('<convey-ledger></convey-ledger>', systemAttrs)
    const el = sys.querySelector('convey-ledger') as ConveyLedgerElement
    const state = new ConveyLedgerState(entries())
    el.state = state
    return { el, state }
  }

  it('sets the label at the start and the value at the end of each line, the total larger and in primary', async () => {
    const { el } = ledger()
    await frame()
    const [sub, tot] = [...el.shadowRoot!.querySelectorAll('.row')] as HTMLElement[]
    const surface = part(el, '.ledger')
    expect(box(surface).width).toBe(420)
    expect(box(sub!.querySelector('.label')!).left).toBeCloseTo(box(surface).left + 14 + 1, 0)
    expect(box(sub!.querySelector('.value')!).right).toBeCloseTo(box(surface).right - 14 - 1, 0)
    expect(getComputedStyle(sub!.querySelector('.value')!).fontSize).toBe('13px')
    expect(getComputedStyle(tot!.querySelector('.value')!).fontSize).toBe('15px')
    expect(getComputedStyle(tot!.querySelector('.value')!).color).toBe(PRIMARY)
    expect(getComputedStyle(tot!.querySelector('.label')!).fontWeight).toBe('600')
    // Rows are 6px apart.
    expect(box(tot!).top - box(sub!).bottom).toBeCloseTo(6, 0)
  })

  it('takes its surface, shape and ink from the <convey-system> around it', async () => {
    const { el } = ledger('shape="rectangle" palette=\'{"surfaceContainer":"#112233","onSurface":"#fedcba"}\'')
    await frame()
    const surface = part(el, '.ledger')
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe('0px')
    expect(getComputedStyle(surface).backgroundColor).toBe('rgb(17, 34, 51)')
    expect(getComputedStyle(surface).color).toBe('rgb(254, 220, 186)')
  })

  it('is exactly the Kotlin look (12px corners, the reference surface) when nothing is set', async () => {
    const { el } = ledger()
    await frame()
    expect(getComputedStyle(part(el, '.ledger')).borderTopLeftRadius).toBe('12px')
  })

  it('cross-fades a value that changes, and only that value', async () => {
    const { el, state } = ledger()
    await frame()
    const values = [...el.shadowRoot!.querySelectorAll('.value')] as HTMLElement[]
    state.put({ id: 'tot', label: 'Total', value: '$450', emphasized: true })
    expect(values[1]!.getAnimations()).toHaveLength(1)
    expect(values[0]!.getAnimations()).toHaveLength(0)
    await sleep(800)
    expect(values[1]!.getAnimations()).toHaveLength(0)
    expect(values[1]!.textContent).toBe('$450')
  })

  it('takes no space while it has no entries', async () => {
    const { el, state } = ledger()
    state.remove('sub')
    state.remove('tot')
    await frame()
    expect(box(el).height).toBe(0)
    expect(getComputedStyle(el).display).toBe('none')
  })
})

describe('<convey-checkpoint>', () => {
  function stages(systemAttrs = ''): { els: ConveyCheckpointElement[]; state: ConveyCheckpointState } {
    const sys = mount(
      `<convey-checkpoint stage-id="addr" label="Address" satisfied summary="Portland, OR" style="margin-bottom:8px"><input name="street" style="display:block;box-sizing:border-box;height:80px" /></convey-checkpoint>
       <convey-checkpoint stage-id="pay" label="Payment" missing-reason="Card needed"><input name="card" style="display:block;box-sizing:border-box;height:80px" /></convey-checkpoint>`,
      systemAttrs,
    )
    const els = [...sys.querySelectorAll('convey-checkpoint')] as ConveyCheckpointElement[]
    const state = new ConveyCheckpointState()
    for (const el of els) el.state = state
    return { els, state }
  }
  const frameOf = (el: ConveyCheckpointElement) => part(el, '.frame')
  const body = (el: ConveyCheckpointElement) => part(el, '.body')

  it('lays the label at the start and the badge at the end, the badge in primary when satisfied and in error when not', async () => {
    const { els } = stages()
    await frame()
    const [addr, pay] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    const f = box(frameOf(addr))
    expect(box(part(addr, '.label')).left).toBeCloseTo(f.left + 13, 0)
    expect(box(part(addr, '.badge')).right).toBeCloseTo(f.right - 13, 0)
    expect(getComputedStyle(part(addr, '.badge')).color).toBe(PRIMARY)
    expect(getComputedStyle(part(pay, '.badge')).color).toBe(ERROR)
    expect(box(part(addr, '.header')).height).toBeGreaterThanOrEqual(24)
    expect(box(body(addr)).height).toBe(0)
  })

  it('outlines the open stage in primary, a satisfied one at 40% of it and an unmet one in the ink at 25%', async () => {
    const { els, state } = stages()
    await frame()
    const [addr, pay] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    expect(getComputedStyle(frameOf(addr)).borderTopColor).toMatch(/^color\(srgb 0\.81\d* 0\.73\d* 1 \/ 0\.4\)|rgba?\(208, 188, 255, 0\.4\)/)
    expect(getComputedStyle(frameOf(pay)).borderTopColor).toMatch(/\/ 0\.25\)|, 0\.25\)/)
    state.open('pay')
    await frame()
    expect(getComputedStyle(frameOf(pay)).borderTopColor).toBe(PRIMARY)
  })

  it('opens by growing its body from nothing to its content, then rests at natural height', async () => {
    const { els } = stages()
    await frame()
    const [, pay] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    part(pay, '.header').click()
    expect(body(pay).getAnimations()).toHaveLength(1)
    await sleep(1000)
    expect(body(pay).getAnimations()).toHaveLength(0)
    expect(body(pay).style.height).toBe('')
    expect(box(body(pay)).height).toBeGreaterThanOrEqual(80)
    expect(box(pay.querySelector('input')!).height).toBe(80)
  })

  it('closes by shrinking, then takes no space and leaves its content in the page', async () => {
    const { els, state } = stages()
    const [addr] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    state.open('addr')
    await sleep(900)
    expect(box(body(addr)).height).toBeGreaterThanOrEqual(80)
    state.toggle('addr')
    expect(body(addr).getAnimations()).toHaveLength(1)
    await sleep(800)
    expect(body(addr).hidden).toBe(true)
    expect(box(body(addr)).height).toBe(0)
    expect(addr.querySelector('input')!.isConnected).toBe(true)
  })

  it('reopened mid-close it ends open, not hidden', async () => {
    const { els, state } = stages()
    const [addr] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    state.open('addr')
    await sleep(600)
    state.toggle('addr')
    await sleep(40)
    state.open('addr')
    await sleep(900)
    expect(body(addr).hidden).toBe(false)
    expect(box(body(addr)).height).toBeGreaterThanOrEqual(80)
  })

  it('keeps focus on the header, which a real Enter opens', async () => {
    const { els } = stages()
    const [, pay] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    ;(part(pay, '.header') as HTMLElement).focus()
    await userEvent.keyboard('{Enter}')
    expect(pay.open).toBe(true)
    expect(pay.shadowRoot!.activeElement).toBe(part(pay, '.header'))
  })

  it('follows the corner family and the palette of its <convey-system>', async () => {
    const { els } = stages('shape="soft" palette=\'{"primary":"#00ff00"}\'')
    await frame()
    const [addr, pay] = els as [ConveyCheckpointElement, ConveyCheckpointElement]
    expect(getComputedStyle(frameOf(addr)).borderTopLeftRadius).toBe('16px')
    expect(getComputedStyle(part(addr, '.badge')).color).toBe('rgb(0, 255, 0)')
    pay.state.open('pay')
    await frame()
    expect(getComputedStyle(frameOf(pay)).borderTopColor).toBe('rgb(0, 255, 0)')
  })
})

describe('<convey-staging>', () => {
  const items = () => [
    { id: 'a', label: 'API Service', value: 'a', ready: true },
    { id: 'b', label: 'Worker', value: 'b', ready: false, blockedReason: 'Missing secret' },
  ]
  function staging(systemAttrs = ''): { el: ConveyStagingElement; state: ConveyStagingState } {
    const sys = mount('<convey-staging></convey-staging>', systemAttrs)
    const el = sys.querySelector('convey-staging') as ConveyStagingElement
    const state = new ConveyStagingState(items())
    el.state = state
    return { el, state }
  }

  it('stacks the ready lane above the held lane, 8px apart, and each fills the width', async () => {
    const { el } = staging()
    await frame()
    const ready = part(el, '.ready')
    const held = part(el, '.held')
    expect(box(ready).width).toBe(420)
    expect(box(held).width).toBe(420)
    expect(box(held).top - box(ready).bottom).toBeCloseTo(8, 0)
    expect(getComputedStyle(ready).borderTopLeftRadius).toBe('12px')
  })

  it('draws the held lane outlined in error, and sets the reason at the end of its row in error', async () => {
    const { el } = staging()
    await frame()
    const held = part(el, '.held')
    expect(getComputedStyle(held).borderTopColor).toMatch(/0\.5\)/)
    expect(getComputedStyle(part(el, '.held .title')).color).toBe(ERROR)
    const row = part(el, '.held .row')
    expect(box(row).width).toBeCloseTo(box(held).width - 20 - 2, 0)
    expect(box(row.querySelector('.reason')!).right).toBeCloseTo(box(row).right, 0)
    expect(getComputedStyle(row.querySelector('.reason')!).color).toBe(ERROR)
    expect(box(row).height).toBeGreaterThanOrEqual(24)
  })

  it('keeps focus on a held row while the items change around it', async () => {
    const { el, state } = staging()
    await frame()
    const row = part(el, '.held .row') as HTMLButtonElement
    row.focus()
    state.updateItems([...items(), { id: 'c', label: 'Cron', value: 'c', ready: true }])
    expect(el.shadowRoot!.activeElement).toBe(row)
  })

  it('a real Enter on a held row asks to resolve it', async () => {
    const { el } = staging()
    await frame()
    let resolved = ''
    el.addEventListener('convey-staging-resolve', (e) => (resolved = (e as CustomEvent).detail.item.id))
    ;(part(el, '.held .row') as HTMLElement).focus()
    await userEvent.keyboard('{Enter}')
    expect(resolved).toBe('b')
  })

  it('follows the corner family and the palette of its <convey-system>', async () => {
    const { el } = staging('shape="rectangle" palette=\'{"surfaceContainer":"#102030","error":"#ff0000"}\'')
    await frame()
    expect(getComputedStyle(part(el, '.ready')).borderTopLeftRadius).toBe('0px')
    expect(getComputedStyle(part(el, '.ready')).backgroundColor).toBe('rgb(16, 32, 48)')
    expect(getComputedStyle(part(el, '.held .title')).color).toBe('rgb(255, 0, 0)')
  })
})

describe('<convey-seal>', () => {
  const sendAct = () => ConveyAct.send({ id: 's', subject: 'wire.1', to: 'bank' })
  const lightAct = () => ConveyAct.alter({ id: 'a', subject: 's', target: 'e', property: 'name' })
  function seal(act: ConveyAct, systemAttrs = ''): ConveySealElement {
    const sys = mount('<convey-seal label="Send payment"></convey-seal>', systemAttrs)
    const el = sys.querySelector('convey-seal') as ConveySealElement
    el.act = act
    return el
  }
  const fillScale = (el: ConveySealElement): number => {
    const t = getComputedStyle(part(el, '.fill')).transform
    return t === 'none' ? 1 : new DOMMatrix(t).a
  }
  const press = (el: ConveySealElement, type: 'pointerdown' | 'pointerup') =>
    part(el, '.seal').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 11, button: 0, isPrimary: true }))

  it('is a 44px-high bordered control with a fill that starts empty', async () => {
    const el = seal(sendAct())
    await frame()
    const b = part(el, '.seal')
    expect(box(b).height).toBeGreaterThanOrEqual(44)
    expect(getComputedStyle(b).borderTopColor).toBe(PRIMARY)
    expect(getComputedStyle(b).borderTopLeftRadius).toBe('12px')
    expect(fillScale(el)).toBe(0)
    expect(box(part(el, '.fill')).width).toBe(0)
  })

  it('a real press holds a medium act for about 450 ms, filling as it goes, and seals', async () => {
    const el = seal(sendAct())
    await frame()
    let sealedAt = 0
    const start = performance.now()
    el.addEventListener('convey-seal', () => (sealedAt = performance.now() - start))
    press(el, 'pointerdown')
    await sleep(200)
    const mid = fillScale(el)
    expect(mid).toBeGreaterThan(0.2)
    expect(mid).toBeLessThan(0.8)
    await sleep(600)
    expect(el.sealed).toBe(true)
    expect(sealedAt).toBeGreaterThanOrEqual(440)
    expect(sealedAt).toBeLessThan(900)
    await sleep(400)
    expect(fillScale(el)).toBeCloseTo(1, 1)
    expect(part(el, '.text').textContent).toBe('Send payment · Sealed')
    press(el, 'pointerup')
  })

  it('letting go at the halfway mark empties the fill and seals nothing', async () => {
    const el = seal(sendAct())
    await frame()
    press(el, 'pointerdown')
    await sleep(220)
    press(el, 'pointerup')
    await sleep(900)
    expect(el.sealed).toBe(false)
    expect(fillScale(el)).toBeCloseTo(0, 1)
  })

  it('a real Enter held on the focused control seals a medium act, and released early does not', async () => {
    const el = seal(sendAct())
    await frame()
    ;(part(el, '.seal') as HTMLElement).focus()
    await userEvent.keyboard('{Enter>}')
    await sleep(200)
    await userEvent.keyboard('{/Enter}')
    await sleep(100)
    expect(el.sealed).toBe(false)
    await userEvent.keyboard('{Enter>}')
    await sleep(650)
    await userEvent.keyboard('{/Enter}')
    expect(el.sealed).toBe(true)
  })

  it('a light act seals on a real click, at once', async () => {
    const el = seal(lightAct())
    await frame()
    await userEvent.click(part(el, '.seal'))
    expect(el.sealed).toBe(true)
  })

  it('follows the control corner family and the palette of its <convey-system>', async () => {
    const el = seal(sendAct(), 'shape="organic" palette=\'{"primary":"#ff8800"}\'')
    await frame()
    const b = part(el, '.seal')
    expect(getComputedStyle(b).borderTopColor).toBe('rgb(255, 136, 0)')
    // Organic's control is a squircle: 35%, as the family publishes it.
    expect(getComputedStyle(b).borderTopLeftRadius).toBe('35%')
  })
})

describe('<convey-receipt>', () => {
  function receipt(): { el: ConveyReceiptElement; state: ConveyReceiptState } {
    const sys = mount('<convey-receipt label="Wire transfer" reversible><form style="height:200px;background:#222">draft</form></convey-receipt>')
    const el = sys.querySelector('convey-receipt') as ConveyReceiptElement
    const state = new ConveyReceiptState()
    el.state = state
    return { el, state }
  }
  const card = (el: ConveyReceiptElement) => part(el, '.card')

  it('takes the drafting surface\'s height until it is sealed, then folds to the card\'s own', async () => {
    const { el, state } = receipt()
    await frame()
    expect(box(el).height).toBe(200)
    state.seal('Dispatching wire...')
    await sleep(1200)
    expect(box(card(el)).height).toBeLessThan(200)
    expect(box(el).height).toBeCloseTo(box(card(el)).height, 0)
    expect(el.style.height).toBe('')
    expect(el.style.overflow).toBe('')
  })

  it('animates the fold: the host height and the card arriving', async () => {
    const { el, state } = receipt()
    await frame()
    state.seal('Dispatching wire...')
    expect(el.getAnimations().length).toBeGreaterThanOrEqual(1)
    expect(card(el).getAnimations()).toHaveLength(1)
    expect(el.style.overflow).toBe('hidden')
    await sleep(1200)
    expect(el.getAnimations()).toHaveLength(0)
  })

  it('draws the card in primary outline, dimmed once reversed, with Undo at the end of the title row', async () => {
    const { el, state } = receipt()
    state.seal('Dispatching wire...')
    await sleep(1200)
    expect(getComputedStyle(card(el)).borderTopColor).toBe(PRIMARY)
    expect(getComputedStyle(card(el)).borderTopLeftRadius).toBe('14px')
    const undo = part(el, '.undo')
    expect(box(undo).right).toBeCloseTo(box(card(el)).right - 15, 0)
    expect(box(undo).height).toBeGreaterThanOrEqual(24)
    undo.click()
    await frame()
    expect(getComputedStyle(card(el)).borderTopColor).toMatch(/0\.3\)/)
    expect(part(el, '.status').textContent).toBe('Reversed')
  })

  it('a real Enter on Undo reverses it', async () => {
    const { el, state } = receipt()
    state.seal('Dispatching wire...')
    await sleep(1200)
    ;(part(el, '.undo') as HTMLElement).focus()
    await userEvent.keyboard('{Enter}')
    expect(state.phase).toBe('reversed')
  })
})

describe('<convey-sweep>', () => {
  function sweep(attrs = ''): { el: ConveySweepElement; state: ConveySweepState } {
    const sys = mount(
      `<convey-sweep ${attrs} style="height:300px;width:420px"><div class="row" style="padding-block:var(--convey-sweep-row-padding);background:#222">Row</div></convey-sweep>`,
    )
    const el = sys.querySelector('convey-sweep') as ConveySweepElement
    return { el, state: el.state }
  }

  it('hands its content the row padding of the posture: 16px deep, 6px triage', async () => {
    const { el } = sweep()
    await frame()
    const row = el.querySelector('.row') as HTMLElement
    expect(getComputedStyle(row).paddingTop).toBe('16px')
    expect(box(row).height).toBeCloseTo(16 * 2 + box(row).height - 32, 0)
    const deep = box(row).height
    el.shiftTo('triage')
    await frame()
    expect(getComputedStyle(row).paddingTop).toBe('6px')
    expect(deep - box(row).height).toBe(20)
  })

  // The front is drawn by the <convey-nucleation> the sweep is hosted on, in its shadow root.
  const nucleationOf = (el: ConveySweepElement) => el.shadowRoot!.querySelector('convey-nucleation') as HTMLElement
  const inNucleation = <T extends Element>(el: ConveySweepElement, selector: string) =>
    nucleationOf(el).shadowRoot!.querySelector(selector) as unknown as T
  const landed = (el: ConveySweepElement) =>
    vi.waitFor(() => expect(el.state.frontPhase).toBe('solid'), { timeout: 3000, interval: 50 })

  it('grows a front from the press: a circle reaching the farthest corner, ringed while it grows', async () => {
    const { el } = sweep()
    await frame()
    const host = box(el)
    el.toggle({ x: host.left + 10, y: host.top + 10 })
    await frame()
    const fill = inNucleation<SVGCircleElement>(el, '.fill')
    const front = inNucleation<SVGCircleElement>(el, '.front')
    expect(getComputedStyle(inNucleation(el, 'svg')).display).not.toBe('none')
    expect(el.state.frontPhase).toBe('crystallizing')
    expect(Number(fill.getAttribute('r'))).toBeCloseTo(Math.hypot(410, 290), 0)
    expect(fill.getAnimations()).toHaveLength(1)
    expect(getComputedStyle(front).strokeWidth).toBe('2px')
    expect(getComputedStyle(front).stroke).not.toBe('none')
    await landed(el)
    // Landed: the growing ring is gone and the host is outlined with 2px of primary.
    expect(getComputedStyle(front).display).toBe('none')
    const ring = inNucleation<HTMLElement>(el, '.ring')
    expect(ring.hidden).toBe(false)
    expect(getComputedStyle(ring).borderTopWidth).toBe('2px')
    expect(getComputedStyle(ring).borderTopColor).toBe(PRIMARY)
    // The solid circle covers the host's far corner.
    const c = fill.getBoundingClientRect()
    expect(c.right).toBeGreaterThanOrEqual(host.right)
    expect(c.bottom).toBeGreaterThanOrEqual(host.bottom)
  })

  it('melts at once on the way back to deep: no front, no outline', async () => {
    const { el } = sweep()
    el.toggle()
    await landed(el)
    el.toggle()
    await frame()
    expect(getComputedStyle(inNucleation(el, 'svg')).display).toBe('none')
    expect(inNucleation<HTMLElement>(el, '.ring').hidden).toBe(true)
  })

  it('does not take clicks from its content', async () => {
    const { el } = sweep()
    el.toggle()
    await landed(el)
    let clicked = false
    el.querySelector('.row')!.addEventListener('click', () => (clicked = true))
    await userEvent.click(el.querySelector('.row') as HTMLElement)
    expect(clicked).toBe(true)
  })
})
