import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/tabs.js'
import '../src/rail.js'
import '../src/fab.js'
import '../src/morph-control.js'
import { ConveyGate } from '../src/escort.js'
import type { ConveyTabsElement } from '../src/tabs.js'
import type { ConveyRailElement } from '../src/rail.js'
import type { ConveyFabElement } from '../src/fab.js'
import type { ConveyMorphControlElement } from '../src/morph-control.js'

// The navigation elements (tabs, rail, fab, morph control) against a real layout, real animations,
// real focus and real time. Positions and sizes are read only once animations have settled, or polled.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const allAnimations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations())
    if (el.shadowRoot) out.push(...allAnimations(el.shadowRoot))
  }
  return out
}
const settled = async (): Promise<void> => {
  await frame()
  await frame()
  for (let i = 0; i < 20; i++) {
    const running = allAnimations(document.body).filter(
      (a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState !== 'finished',
    )
    if (running.length === 0) break
    await Promise.all(running.map((a) => a.finished.catch(() => undefined)))
    await frame()
  }
}
const poll = <T>(fn: () => T) => vi.waitFor(fn, { timeout: 3000, interval: 50 })

afterEach(() => {
  document.body.innerHTML = ''
})

function mount<T extends HTMLElement>(html: string, selector: string, systemAttrs = ''): T {
  document.body.innerHTML = `<convey-system ${systemAttrs} style="display:block;padding:24px;width:520px">${html}</convey-system>`
  return document.querySelector(selector) as T
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const qa = <T extends Element>(el: Element, sel: string): T[] => Array.from(el.shadowRoot!.querySelectorAll(sel)) as T[]
const rect = (el: Element) => el.getBoundingClientRect()

const TABS = `<convey-tabs label="Studio" auto>
  <convey-tab label="Sketches"><p style="margin:0">Eleven drafts.</p></convey-tab>
  <convey-tab label="Walls" badge="4"><p style="margin:0">Four permits pending.</p></convey-tab>
  <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open"><p style="margin:0">Needs a Pro studio.</p></convey-tab>
</convey-tabs>`

describe('<convey-tabs>', () => {
  it('each tab is at least 48px tall and the indicator sits under the selected one', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await settled()
    const buttons = qa<HTMLElement>(el, '.tab')
    for (const b of buttons) expect(rect(b).height).toBeGreaterThanOrEqual(48)
    const indicator = q<HTMLElement>(el, '.indicator')
    expect(Math.abs(rect(indicator).left - rect(buttons[0]!).left)).toBeLessThan(1.5)
    expect(Math.abs(rect(indicator).width - rect(buttons[0]!).width)).toBeLessThan(1.5)
    expect(rect(indicator).height).toBeCloseTo(4, 0)
    // The badge pip is 20px at least, in the error colour.
    const pip = q<HTMLElement>(el, '.pip:not([hidden])')
    expect(rect(pip).height).toBeGreaterThanOrEqual(20)
    // A tab with no badge draws no pip.
    expect(rect(q<HTMLElement>(el, '.pip[hidden]')).width).toBe(0)
  })

  it('the one indicator travels to the pressed tab and the view slides with it, only the near panels laid out', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await settled()
    const buttons = qa<HTMLElement>(el, '.tab')
    const view = q<HTMLElement>(el, '.view')
    const wrappers = qa<HTMLElement>(el, '.panel')
    expect(wrappers.map((w) => getComputedStyle(w).display !== 'none')).toEqual([true, false, false])

    await userEvent.click(buttons[1]!)
    // Right away it is moving: the indicator and the incoming panel are both animating.
    expect(q<HTMLElement>(el, '.indicator').getAnimations().length).toBeGreaterThan(0)
    expect(wrappers[1]!.getAnimations().length).toBeGreaterThan(0)
    await settled()
    await poll(() => {
      expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[1]!).left)).toBeLessThan(1.5)
      expect(Math.abs(rect(wrappers[1]!).left - rect(view).left)).toBeLessThan(1.5)
    })
    expect(getComputedStyle(wrappers[0]!).display).toBe('none')
    expect(el.selectedIndex).toBe(1)
    expect(buttons[1]!.getAttribute('aria-selected')).toBe('true')
    // The panel is really readable: its text is inside the view.
    const text = el.querySelector<HTMLElement>('convey-tab:nth-child(2) p')!
    expect(rect(text).left).toBeGreaterThanOrEqual(rect(view).left)
    expect(rect(text).right).toBeLessThanOrEqual(rect(view).right)
  })

  it('the view is as tall as its tallest laid-out panel and at least 64px', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await settled()
    expect(rect(q(el, '.view')).height).toBeGreaterThanOrEqual(64)
    expect(rect(q(el, '.view')).width).toBeCloseTo(rect(el).width, 0)
  })

  it('blocked: the indicator leans 12px toward the blocked tab and the view is pulled 14px the other way, the tab peeking in', async () => {
    const el = mount<ConveyTabsElement>(TABS.replace('label="Studio"', 'label="Studio" selected="1"'), 'convey-tabs')
    await settled()
    const buttons = qa<HTMLElement>(el, '.tab')
    const view = q<HTMLElement>(el, '.view')
    const wrappers = qa<HTMLElement>(el, '.panel')
    expect(getComputedStyle(wrappers[2]!).display).toBe('none')
    el.state = 'blocked'
    await settled()
    await poll(() => {
      expect(rect(q(el, '.indicator')).left - rect(buttons[1]!).left).toBeCloseTo(12, 0)
      expect(rect(wrappers[1]!).left - rect(view).left).toBeCloseTo(-14, 0)
      // The blocked tab's panel is laid out, one panel-width on from the selected one, and peeks 14px in from the far edge.
      expect(getComputedStyle(wrappers[2]!).display).not.toBe('none')
      expect(rect(view).right - rect(wrappers[2]!).left).toBeCloseTo(14, 0)
    })
    // Back to rest: everything returns home and the peeking panel is gone.
    el.state = 'rest'
    await settled()
    await poll(() => {
      expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[1]!).left)).toBeLessThan(1.5)
      expect(Math.abs(rect(wrappers[1]!).left - rect(view).left)).toBeLessThan(1.5)
      expect(getComputedStyle(wrappers[2]!).display).toBe('none')
    })
  })

  it('refused: the view shakes once and the bar says why, in place', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await settled()
    el.setAttribute('blocked-index', '2')
    el.state = 'refused'
    const view = q<HTMLElement>(el, '.view')
    expect(view.getAnimations().length).toBeGreaterThan(0)
    // Only the view shakes: the element and its bar stay where they are.
    expect(getComputedStyle(el).translate).toBe('none')
    await poll(() => {
      const message = q<HTMLElement>(el, 'convey-input-message')
      expect(rect(message).height).toBeGreaterThan(10)
      expect(message.shadowRoot!.textContent).toContain('Needs a Pro studio to open')
    })
    expect(q(el, '.bar').getAttribute('aria-description')).toBe('Needs a Pro studio to open')
  })

  it('pressing a blocked tab with auto leans, shakes and returns without selecting it', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    await settled()
    await userEvent.click(qa<HTMLElement>(el, '.tab')[2]!)
    expect(['blocked', 'refused']).toContain(el.state)
    await poll(() => expect(el.state).toBe('rest'))
    expect(el.selectedIndex).toBe(0)
  })

  it('keyboard: Tab lands on the selected tab with a ring, arrows rove (without selecting), Enter presses', async () => {
    const el = mount<ConveyTabsElement>(`<button id="before">before</button>${TABS}`, 'convey-tabs')
    await settled()
    document.getElementById('before')!.focus()
    await userEvent.keyboard('{Tab}')
    const buttons = qa<HTMLElement>(el, '.tab')
    expect(el.shadowRoot!.activeElement).toBe(buttons[0])
    await poll(() => expect(getComputedStyle(buttons[0]!.querySelector('.focusring')!).opacity).toBe('1'))
    await userEvent.keyboard('{ArrowRight}')
    expect(el.shadowRoot!.activeElement).toBe(buttons[1])
    expect(el.selectedIndex).toBe(0)
    await poll(() => {
      expect(getComputedStyle(buttons[1]!.querySelector('.focusring')!).opacity).toBe('1')
      expect(getComputedStyle(buttons[0]!.querySelector('.focusring')!).opacity).toBe('0')
    })
    await userEvent.keyboard('{End}')
    expect(el.shadowRoot!.activeElement).toBe(buttons[2])
    await userEvent.keyboard('{Home}{ArrowRight}{Enter}')
    await settled()
    expect(el.selectedIndex).toBe(1)
    // Tab leaves the list: only one tab is a tab stop.
    await userEvent.keyboard('{Tab}')
    expect(el.shadowRoot!.activeElement).toBeNull()
  })

  it('right-to-left: the first tab is at the right, the indicator under it, arrows swap, the view slides the other way', async () => {
    const el = mount<ConveyTabsElement>(`<div dir="rtl">${TABS}</div>`, 'convey-tabs')
    await settled()
    const buttons = qa<HTMLElement>(el, '.tab')
    expect(rect(buttons[0]!).left).toBeGreaterThan(rect(buttons[1]!).left)
    await poll(() => expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[0]!).left)).toBeLessThan(1.5))
    await userEvent.click(buttons[1]!)
    await settled()
    await poll(() => {
      expect(Math.abs(rect(q(el, '.indicator')).left - rect(buttons[1]!).left)).toBeLessThan(1.5)
      expect(Math.abs(rect(qa<HTMLElement>(el, '.panel')[1]!).left - rect(q(el, '.view')).left)).toBeLessThan(1.5)
    })
    buttons[1]!.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(el.shadowRoot!.activeElement).toBe(buttons[2])
  })

  it('follows the corner family: the view the surface shape, the badge and the ring the control shape', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs')
    el.closest('convey-system')!.setAttribute('shape', 'rectangle')
    await settled()
    await poll(() => {
      const view = getComputedStyle(q(el, '.view')).borderTopLeftRadius
      const pip = getComputedStyle(q(el, '.pip:not([hidden])')).borderTopLeftRadius
      const tab = getComputedStyle(qa<HTMLElement>(el, '.tab')[0]!).borderTopLeftRadius
      // Rectangle: square corners for both.
      expect(view).toBe('0px')
      expect(pip).toBe('0px')
      expect(tab).toBe('0px')
    })
    el.closest('convey-system')!.setAttribute('shape', 'pill')
    await poll(() => {
      expect(getComputedStyle(q(el, '.view')).borderTopLeftRadius).toBe('28px')
      expect(parseFloat(getComputedStyle(q(el, '.pip:not([hidden])')).borderTopLeftRadius)).toBeGreaterThan(9)
    })
  })

  it('inherits the font and uses the palette', async () => {
    const el = mount<ConveyTabsElement>(TABS, 'convey-tabs', `style="--convey-primary:#00ff00"`)
    el.closest('convey-system')!.style.fontFamily = 'monospace'
    await settled()
    expect(getComputedStyle(qa<HTMLElement>(el, '.tab')[0]!).fontFamily).toBe(getComputedStyle(el.closest('convey-system')!).fontFamily)
    expect(getComputedStyle(q(el, '.indicator')).backgroundColor).toBe('rgb(0, 255, 0)')
  })
})

const RAIL = `<convey-gate-location identity="recipient"><input id="to" aria-label="To" /></convey-gate-location>
<convey-rail label="Sending" current="1" interactive auto>
  <convey-rail-step>Draft</convey-rail-step>
  <convey-rail-step>Review</convey-rail-step>
  <convey-rail-step id="send" blocked-label="Needs a recipient">Send</convey-rail-step>
  <convey-rail-step>Done</convey-rail-step>
</convey-rail>`

describe('<convey-rail>', () => {
  it('nodes are at least 48px square; the current one has unfolded its name, the others show only their number', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await settled()
    const nodes = qa<HTMLElement>(el, '.node')
    for (const n of nodes) {
      expect(rect(n).width).toBeGreaterThanOrEqual(48)
      expect(rect(n).height).toBeGreaterThanOrEqual(48)
    }
    const unfold = qa<HTMLElement>(el, '.unfold')
    await poll(() => {
      expect(rect(unfold[1]!).width).toBeGreaterThan(30)
      expect(rect(unfold[0]!).width).toBe(0)
      expect(rect(unfold[2]!).width).toBe(0)
      expect(rect(nodes[1]!).width).toBeGreaterThan(rect(nodes[0]!).width + 30)
    })
    expect(qa<HTMLElement>(el, '.mark').map((m) => m.textContent)).toEqual(['✓', '2', '3', '4'])
    // The whole rail fits its box and the lines share what is left equally.
    expect(rect(el).width).toBeCloseTo(rect(el.parentElement!).width - 48, 0)
    const lines = qa<HTMLElement>(el, '.line').map((l) => rect(l).width)
    expect(Math.max(...lines) - Math.min(...lines)).toBeLessThan(1.5)
  })

  it('a line fills with the tone as its earlier step completes, and the completed node inverts to a tick', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await settled()
    const lines = qa<HTMLElement>(el, '.line')
    const fills = qa<HTMLElement>(el, '.linefill')
    await poll(() => expect(rect(fills[0]!).width).toBeCloseTo(rect(lines[0]!).width, 0))
    expect(rect(fills[1]!).width).toBe(0)
    const pill0 = qa<HTMLElement>(el, '.pill')[0]!
    const pill1 = qa<HTMLElement>(el, '.pill')[1]!
    await poll(() => {
      // Done inverts (ink on the page's surface); the current is the tone.
      expect(getComputedStyle(pill0).backgroundColor).not.toBe(getComputedStyle(pill1).backgroundColor)
    })

    el.current = 2
    expect(fills[1]!.getAnimations().length).toBeGreaterThan(0)
    await settled()
    await poll(() => {
      expect(rect(fills[1]!).width).toBeCloseTo(rect(lines[1]!).width, 0)
      expect(qa<HTMLElement>(el, '.mark')[1]!.textContent).toBe('✓')
      expect(rect(qa<HTMLElement>(el, '.unfold')[2]!).width).toBeGreaterThan(20)
      expect(rect(qa<HTMLElement>(el, '.unfold')[1]!).width).toBe(0)
    })
  })

  it('a blocked later step leans toward its gate, and is never greyed out', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    el.querySelector<HTMLElement & { gate: ConveyGate }>('#send')!.gate = new ConveyGate('recipient', () => false)
    await settled()
    const send = qa<HTMLElement>(el, '.node')[2]!
    await poll(() => expect(parseFloat(getComputedStyle(send).translate)).toBe(6))
    expect(send.hasAttribute('disabled')).toBe(false)
    expect(getComputedStyle(send).opacity).toBe('1')
  })

  it('pressing a blocked step shakes it, says why and carries focus to the gate; the rail does not advance', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    el.querySelector<HTMLElement & { gate: ConveyGate }>('#send')!.gate = new ConveyGate('recipient', () => false)
    await settled()
    const done = qa<HTMLElement>(el, '.node')[3]!
    await userEvent.click(done)
    await poll(() => expect(document.activeElement).toBe(document.getElementById('to')))
    expect(el.current).toBe(1)
    // The pressed node was refused: its shake ran on the node itself, not on the whole rail.
    expect(getComputedStyle(el).translate).toBe('none')
    expect(q(el, '.said').textContent).toBe('Needs a recipient')
  })

  it('pressing a reachable step selects it (auto): the unfolded name follows', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await settled()
    await userEvent.click(qa<HTMLElement>(el, '.node')[3]!)
    await settled()
    expect(el.current).toBe(3)
    await poll(() => {
      expect(rect(qa<HTMLElement>(el, '.unfold')[3]!).width).toBeGreaterThan(20)
      expect(rect(qa<HTMLElement>(el, '.unfold')[1]!).width).toBe(0)
    })
  })

  it('yielding: the current node compresses and a bar fills along its bottom edge, no spinner', async () => {
    const el = mount<ConveyRailElement>(RAIL, 'convey-rail')
    await settled()
    el.labels = { yielding: 'Sending' }
    el.state = 'yielding'
    const node = qa<HTMLElement>(el, '.node')[1]!
    await poll(() => {
      expect(parseFloat(getComputedStyle(node).scale)).toBeCloseTo(0.97, 2)
      expect(node.querySelector('.nfill')!.getAnimations().length).toBeGreaterThan(0)
    })
    // The bar sits at the bottom edge of the pill, 4px tall.
    const box = node.querySelector<HTMLElement>('.nfillbox')!
    expect(rect(box).height).toBeCloseTo(4, 0)
    expect(rect(box).bottom).toBeCloseTo(rect(node.querySelector('.pill')!).bottom, 0)
    // The other nodes stay still.
    expect(getComputedStyle(qa<HTMLElement>(el, '.node')[0]!).scale).not.toBe('0.97')
    el.state = 'rest'
    await poll(() => expect(node.querySelector('.nfill')!.getAnimations().length).toBe(0))
  })

  it('keyboard: Tab reaches a node with a ring, Enter selects, and the page can read it all as a list', async () => {
    const el = mount<ConveyRailElement>(`<button id="before">before</button>${RAIL}`, 'convey-rail')
    await settled()
    document.getElementById('before')!.focus()
    // The gate's input comes first in the page; the rail's nodes are next.
    await userEvent.keyboard('{Tab}{Tab}')
    const nodes = qa<HTMLElement>(el, '.node')
    await poll(() => {
      expect(el.shadowRoot!.activeElement).toBe(nodes[0])
      expect(getComputedStyle(nodes[0]!.querySelector('.focusring')!).opacity).toBe('1')
    })
    await userEvent.keyboard('{Tab}{Tab}{Enter}')
    await settled()
    expect(el.current).toBe(2)
  })

  it('a rail with nothing pressable is not focusable and publishes only its description', async () => {
    const el = mount<ConveyRailElement>(RAIL.replace(' interactive', ''), 'convey-rail')
    await settled()
    expect(qa(el, 'button')).toHaveLength(0)
    expect(qa<HTMLElement>(el, '.node').every((n) => n.tabIndex === -1)).toBe(true)
  })
})

const FAB = `<convey-fab label="Create" auto>
  <convey-fab-action label="New note" icon="N"></convey-fab-action>
  <convey-fab-action label="New folder" icon="F"></convey-fab-action>
  <convey-fab-action label="Import file" icon="I"></convey-fab-action>
</convey-fab>`

describe('<convey-fab>', () => {
  it('collapsed it is a 56px circle with its icon; expanded it is 240px wide, tall enough for every action, with the extra-large corners', async () => {
    const el = mount<ConveyFabElement>(FAB, 'convey-fab')
    await settled()
    const surface = q<HTMLElement>(el, '.surface')
    expect(rect(surface).width).toBeCloseTo(56, 0)
    expect(rect(surface).height).toBeCloseTo(56, 0)
    // A circle: half the side, whatever the unit it was written in.
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe('28px')
    expect(rect(q(el, '.icon')).width).toBeGreaterThan(0)
    expect(getComputedStyle(q(el, '.menu')).display).toBe('none')

    await userEvent.click(q(el, '.toggle'))
    // It is moving: the width and the shape both animate.
    expect(surface.getAnimations().length).toBeGreaterThan(0)
    await settled()
    await poll(() => {
      expect(rect(surface).width).toBeCloseTo(240, 0)
      expect(getComputedStyle(surface).borderTopLeftRadius).toBe('28px')
    })
    const items = qa<HTMLElement>(el, '.item')
    expect(items).toHaveLength(3)
    for (const item of items) {
      expect(rect(item).height).toBeGreaterThanOrEqual(36)
      expect(rect(item).bottom).toBeLessThanOrEqual(rect(surface).bottom + 0.5)
      expect(rect(item).right).toBeLessThanOrEqual(rect(surface).right + 0.5)
    }
    expect(rect(surface).height).toBeGreaterThanOrEqual(rect(items[2]!).bottom - rect(items[0]!).top - 0.5)
    // The actions cover the whole surface, as in convey: a press chooses one. Escape closes without choosing.
    q<HTMLElement>(el, '.item').focus()
    await userEvent.keyboard('{Escape}')
    await settled()
    await poll(() => {
      expect(rect(surface).width).toBeCloseTo(56, 0)
      expect(rect(surface).height).toBeCloseTo(56, 0)
      expect(getComputedStyle(surface).borderTopLeftRadius).toBe('28px')
    })
  })

  it('the shapes are the ones it is given: the corners morph between the collapsed and the expanded shape', async () => {
    const el = mount<ConveyFabElement>(FAB.replace('auto', 'auto collapsed-shape="4px" expanded-shape="20px"'), 'convey-fab')
    await settled()
    const surface = q<HTMLElement>(el, '.surface')
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe('4px')
    await userEvent.click(q(el, '.toggle'))
    // Moving: a radius between the two while it travels.
    await poll(() => {
      const r = parseFloat(getComputedStyle(surface).borderTopLeftRadius)
      expect(r).toBeGreaterThan(4)
    })
    await settled()
    await poll(() => expect(getComputedStyle(surface).borderTopLeftRadius).toBe('20px'))
  })

  it('with an expanded height, the height morphs too', async () => {
    const el = mount<ConveyFabElement>(FAB.replace('auto', 'auto expanded-height="200"'), 'convey-fab')
    await settled()
    await userEvent.click(q(el, '.toggle'))
    await settled()
    await poll(() => expect(rect(q(el, '.surface')).height).toBeCloseTo(200, 0))
  })

  it('choosing an action runs it and closes the FAB', async () => {
    const el = mount<ConveyFabElement>(FAB, 'convey-fab')
    const chosen: string[] = []
    el.addEventListener('convey-action', (e) => chosen.push((e as CustomEvent).detail.label))
    await userEvent.click(q(el, '.toggle'))
    await settled()
    await userEvent.click(qa<HTMLElement>(el, '.item')[1]!)
    await settled()
    expect(chosen).toEqual(['New folder'])
    expect(el.expanded).toBe(false)
    await poll(() => expect(rect(q(el, '.surface')).width).toBeCloseTo(56, 0))
  })

  it('keyboard: Enter opens and lands on the first action, arrows move, Escape closes and returns to the button', async () => {
    const el = mount<ConveyFabElement>(`<button id="before">before</button>${FAB}`, 'convey-fab')
    await settled()
    document.getElementById('before')!.focus()
    await userEvent.keyboard('{Tab}')
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.toggle'))
    await poll(() => expect(getComputedStyle(q(el, '.focusring')).opacity).toBe('1'))
    await userEvent.keyboard('{Enter}')
    await settled()
    const items = qa<HTMLElement>(el, '.item')
    await poll(() => expect(el.shadowRoot!.activeElement).toBe(items[0]))
    await userEvent.keyboard('{ArrowDown}')
    expect(el.shadowRoot!.activeElement).toBe(items[1])
    await userEvent.keyboard('{Escape}')
    await settled()
    expect(el.expanded).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.toggle'))
    await poll(() => expect(rect(q(el, '.surface')).width).toBeCloseTo(56, 0))
  })

  it('a custom collapsed icon and colours are honoured', async () => {
    const el = mount<ConveyFabElement>(
      `<convey-fab label="Create" color="rgb(10, 20, 30)" content-color="rgb(200, 210, 220)"><span slot="icon" id="mine">★</span></convey-fab>`,
      'convey-fab',
    )
    await settled()
    expect(rect(document.getElementById('mine')!).width).toBeGreaterThan(0)
    expect(getComputedStyle(q(el, '.surface')).backgroundColor).toBe('rgb(10, 20, 30)')
    expect(getComputedStyle(q(el, '.surface')).color).toBe('rgb(200, 210, 220)')
  })
})

describe('<convey-morph-control>', () => {
  const MORPH = `<convey-morph-control label="Volume" value="50" auto>Set volume</convey-morph-control>`

  it('collapsed it is a 150 x 44 button; it becomes a 230 x 44 slider with a value badge, and goes back', async () => {
    const el = mount<ConveyMorphControlElement>(MORPH, 'convey-morph-control')
    await settled()
    const surface = q<HTMLElement>(el, '.surface')
    expect(rect(surface).width).toBeCloseTo(150, 0)
    expect(rect(surface).height).toBeCloseTo(44, 0)
    // Round ends, as Compose's rounded shapes: 35 % of the short side (44px), not an ellipse.
    expect(parseFloat(getComputedStyle(surface).borderTopLeftRadius)).toBeCloseTo(15.4, 1)
    expect(getComputedStyle(surface).borderTopLeftRadius).toBe(getComputedStyle(surface).borderTopLeftRadius.split(' ')[0])
    await userEvent.click(q(el, '.face'))
    expect(surface.getAnimations().length).toBeGreaterThan(0)
    await settled()
    await poll(() => {
      expect(rect(surface).width).toBeCloseTo(230, 0)
      // Only the control's kind changes, never its vertical footprint.
      expect(rect(surface).height).toBeCloseTo(44, 0)
    })
    expect(rect(q(el, '.range')).width).toBeGreaterThan(100)
    expect(q(el, '.badge').textContent).toBe('50')
    await userEvent.click(q(el, '.badge'))
    await settled()
    await poll(() => expect(rect(surface).width).toBeCloseTo(150, 0))
    expect(rect(q(el, '.face')).width).toBeGreaterThan(100)
  })

  it('the slider changes the value from the keyboard, and Escape collapses', async () => {
    const el = mount<ConveyMorphControlElement>(MORPH, 'convey-morph-control')
    await settled()
    q<HTMLButtonElement>(el, '.face').focus()
    await userEvent.keyboard('{Enter}')
    await settled()
    await poll(() => expect(el.shadowRoot!.activeElement).toBe(q(el, '.range')))
    await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(el.value).toBeGreaterThan(50)
    expect(q(el, '.badge').textContent).toBe(String(Math.round(el.value)))
    await userEvent.keyboard('{Escape}')
    await settled()
    expect(el.expanded).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.face'))
  })

  it('a different collapsed shape morphs to the squircle', async () => {
    const el = mount<ConveyMorphControlElement>(
      `<convey-morph-control collapsed-shape="circle" label="Volume" auto>Set volume</convey-morph-control>`,
      'convey-morph-control',
    )
    await settled()
    const surface = q<HTMLElement>(el, '.surface')
    expect(parseFloat(getComputedStyle(surface).borderTopLeftRadius)).toBeCloseTo(22, 1)
    await userEvent.click(q(el, '.face'))
    await settled()
    await poll(() => expect(parseFloat(getComputedStyle(surface).borderTopLeftRadius)).toBeCloseTo(15.4, 1))
  })
})
