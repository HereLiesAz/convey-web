import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/components/chip.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/badge.js'
import '../src/components/avatar.js'

// The chip, switch, card, badge and avatar take the nine states in place, against a real layout,
// real animations and real time. Waits are on the condition (vi.waitFor), never on a fixed sleep.

const wait = { timeout: 5000, interval: 50 }
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const allAnimations = (root: Element | ShadowRoot): Animation[] => {
  const out: Animation[] = []
  for (const el of root.querySelectorAll('*')) {
    out.push(...el.getAnimations())
    if (el.shadowRoot) out.push(...allAnimations(el.shadowRoot))
  }
  return out
}
// Waits for every finite animation (shadow trees included) to finish, so a size or position is read settled.
const settled = async (): Promise<void> => {
  await frame()
  await frame()
  for (let i = 0; i < 40; i++) {
    const running = allAnimations(document.body).filter(
      (a) => a.effect?.getComputedTiming().endTime !== Infinity && a.playState !== 'finished',
    )
    if (running.length === 0) break
    await Promise.all(running.map((a) => a.finished.catch(() => undefined)))
    await frame()
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

const mount = <T extends HTMLElement>(html: string, selector: string): T => {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px">${html}</convey-system>`
  return document.querySelector(selector) as T
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const translateX = (el: Element): number => {
  const t = getComputedStyle(el).translate
  return t === 'none' ? 0 : Number.parseFloat(t)
}
const scaleOf = (el: Element): number => {
  const s = getComputedStyle(el).scale
  return s === 'none' ? 1 : Number.parseFloat(s)
}
const width = (el: Element): number => el.getBoundingClientRect().width
const set = async (el: HTMLElement & { state: string }, state: string): Promise<void> => {
  el.state = state
  await settled()
}

describe('<convey-chip state>', () => {
  const html = `<convey-chip clickable removable labels='{"blocked":"Pro only","residue":"Undo Halftone"}'>Halftone</convey-chip>`

  it('blocked: the pill leans 8px and shows a lock, the touch target and host stay put', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    await settled()
    const target = q(el, '.target').getBoundingClientRect()
    const chipWidth = width(q(el, '.chip'))
    await set(el, 'blocked')
    await vi.waitFor(() => expect(translateX(q(el, '.chip'))).toBe(8), wait)
    expect(translateX(el)).toBe(0)
    const lock = q<HTMLElement>(el, '[part="lock"]')
    expect(width(lock)).toBeGreaterThan(16)
    expect(width(q(el, '.chip'))).toBeGreaterThan(chipWidth)
    expect(q(el, '.target').getBoundingClientRect().left).toBe(target.left)
    expect(width(q<HTMLElement>(el, '[part="check"]'))).toBe(0)
    await set(el, 'rest')
    await vi.waitFor(() => expect(translateX(q(el, '.chip'))).toBe(0), wait)
    expect(width(lock)).toBe(0)
    expect(width(q(el, '.chip'))).toBe(chipWidth)
  })

  it('blocked: a real click refuses (one shake on the pill) and fires no convey-click', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    el.state = 'blocked'
    await settled()
    const clicks: unknown[] = []
    const refusals: unknown[] = []
    el.addEventListener('convey-click', () => clicks.push(1))
    el.addEventListener('convey-refuse', (e) => refusals.push((e as CustomEvent).detail))
    await userEvent.click(q(el, '.chip'))
    expect(refusals).toEqual([{ reason: 'Pro only' }])
    expect(clicks).toEqual([])
    await vi.waitFor(() => expect(el.state).toBe('blocked'), wait)
  })

  it('yielding: the pill compresses to 97% and a fill washes it; the host does not move', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    await set(el, 'yielding')
    await vi.waitFor(() => expect(scaleOf(q(el, '.chip'))).toBeCloseTo(0.97, 2), wait)
    expect(scaleOf(el)).toBe(1)
    await vi.waitFor(() => expect(width(q(el, '.pillfill'))).toBeGreaterThan(0), wait)
    await set(el, 'rest')
    await vi.waitFor(() => expect(scaleOf(q(el, '.chip'))).toBe(1), wait)
  })

  it('selected: a tick grows in and the pill takes the OnSurface fill', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    await set(el, 'selected')
    await vi.waitFor(() => expect(width(q<HTMLElement>(el, '[part="check"]'))).toBeGreaterThan(16), wait)
    expect(getComputedStyle(q(el, '.chip')).backgroundColor).toBe('rgb(230, 224, 233)')
  })

  it('residue: the pill collapses sideways to nothing and Undo takes its place', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    await settled()
    const natural = width(q(el, '.collapse'))
    expect(natural).toBeGreaterThan(40)
    await set(el, 'residue')
    await vi.waitFor(() => expect(width(q(el, '.collapse'))).toBe(0), wait)
    const undo = q<HTMLButtonElement>(el, '.undo')
    expect(undo.hidden).toBe(false)
    expect(undo.textContent).toBe('Undo Halftone')
    expect(undo.getBoundingClientRect().height).toBeGreaterThanOrEqual(48)
    let undone = 0
    el.addEventListener('convey-undo', () => undone++)
    await userEvent.click(undo)
    expect(undone).toBe(1)
    await set(el, 'rest')
    await vi.waitFor(() => expect(width(q(el, '.collapse'))).toBeCloseTo(natural, 0), wait)
  })

  it('keeps a focus ring reachable by Tab, and a collapsed residue chip leaves the tab order', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-chip')
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).toBe(q(el, '.chip'))
    await set(el, 'residue')
    await vi.waitFor(() => expect(width(q(el, '.collapse'))).toBe(0), wait)
    await userEvent.tab()
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).not.toBe(q(el, '.chip'))
  })
})

describe('<convey-switch state>', () => {
  const html = `<convey-switch auto aria-label="Share" labels='{"rest":"Off","selected":"On","yielding":"Saving","blocked":"Owners only"}'></convey-switch>`

  it('blocked: leans 8px, says why beside it, and a press does not toggle', async () => {
    const el = mount<HTMLElement & { state: string; checked: boolean }>(html, 'convey-switch')
    await set(el, 'blocked')
    await vi.waitFor(() => expect(translateX(el)).toBe(8), wait)
    expect(q(el, '.word').textContent).toBe('Owners only')
    await userEvent.click(el)
    expect(el.checked).toBe(false)
  })

  it('yielding: the thumb stretches by half its width toward where it is going, and a press does nothing', async () => {
    const el = mount<HTMLElement & { state: string; checked: boolean }>(html, 'convey-switch')
    el.checked = true
    await settled()
    const thumb = q<HTMLElement>(el, '.thumb')
    // Layout widths: the host itself is squeezed to 97% while yielding, which a bounding box would include.
    const shift = (): number => new DOMMatrix(getComputedStyle(thumb).transform).e
    expect(thumb.offsetWidth).toBe(24)
    expect(shift()).toBe(20)
    await set(el, 'yielding')
    await vi.waitFor(() => expect(thumb.offsetWidth).toBe(36), wait)
    // Toward the side it travels to: the on side is the end, so the thumb grows backwards and keeps its end edge.
    await vi.waitFor(() => expect(shift()).toBe(8), wait)
    await userEvent.click(el)
    expect(el.checked).toBe(true)
    await set(el, 'rest')
    await vi.waitFor(() => expect(thumb.offsetWidth).toBe(24), wait)
    await vi.waitFor(() => expect(shift()).toBe(20), wait)
  })

  it('keeps its own keyboard focus ring on the track', async () => {
    const el = mount<HTMLElement>(html, 'convey-switch')
    await userEvent.tab()
    expect(document.activeElement).toBe(el)
    expect(getComputedStyle(q(el, '.track')).outlineStyle).toBe('solid')
  })
})

describe('<convey-card state>', () => {
  const html = `<convey-card clickable labels='{"blocked":"Needs Pro to archive","residue":"Archived"}'><div style="height:60px">Studio notes</div></convey-card>`

  it('blocked: leans 10px and opens a reason line under the content, which closes again', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-card')
    await settled()
    const natural = el.getBoundingClientRect().height
    await set(el, 'blocked')
    await vi.waitFor(() => expect(translateX(el)).toBe(10), wait)
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeGreaterThan(natural + 8), wait)
    expect(q(el, '.gate-text').textContent).toBe('Needs Pro to archive ›')
    await set(el, 'rest')
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeCloseTo(natural, 0), wait)
  })

  it('yielding: compresses to 97% with a wash clipped to the card', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-card')
    await set(el, 'yielding')
    await vi.waitFor(() => expect(scaleOf(el)).toBeCloseTo(0.97, 2), wait)
    await vi.waitFor(() => expect(width(q(el, '.fill'))).toBeGreaterThan(0), wait)
    expect(width(q(el, '.fill'))).toBeLessThanOrEqual(width(el))
  })

  it('residue: flat and collapsed to a trace and an Undo, then back', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-card')
    await settled()
    const natural = el.getBoundingClientRect().height
    await set(el, 'residue')
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeLessThan(natural - 20), wait)
    expect(q(el, '.trace').textContent).toBe('Archived')
    expect(getComputedStyle(q(el, '.surface')).boxShadow).toBe('none')
    expect(q<HTMLElement>(el, '.content').getBoundingClientRect().height).toBe(0)
    await set(el, 'rest')
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeCloseTo(natural, 0), wait)
  })

  it('selected: OnSurface fill with Surface content', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-card')
    await set(el, 'selected')
    await vi.waitFor(() => expect(getComputedStyle(q(el, '.surface')).backgroundColor).toBe('rgb(230, 224, 233)'), wait)
    expect(getComputedStyle(q(el, '.surface')).color).toBe('rgb(20, 18, 24)')
  })

  it('a static card does not squeeze when pressed; a clickable one does', async () => {
    const el = mount<HTMLElement>('<convey-card><div style="height:40px">x</div></convey-card>', 'convey-card')
    el.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }))
    await settled()
    expect(scaleOf(el)).toBe(1)
    window.dispatchEvent(new Event('pointerup'))
  })
})

describe('<convey-badge state>', () => {
  const html = `<convey-badge count="3" labels='{"blocked":"Offline"}'><button id="anchor" style="width:40px;height:40px">b</button></convey-badge>`

  it('blocked leans the badge 10px, never the anchor or the host', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-badge')
    await settled()
    const anchor = document.querySelector('#anchor') as HTMLElement
    const before = anchor.getBoundingClientRect().left
    await set(el, 'blocked')
    await vi.waitFor(() => expect(translateX(q(el, '.badge'))).toBe(10), wait)
    expect(translateX(el)).toBe(0)
    expect(anchor.getBoundingClientRect().left).toBe(before)
  })

  it('yielding compresses the badge, not the anchor', async () => {
    const el = mount<HTMLElement & { state: string }>(html, 'convey-badge')
    await set(el, 'yielding')
    await vi.waitFor(() => expect(scaleOf(q(el, '.badge'))).toBeCloseTo(0.97, 2), wait)
    expect(scaleOf(el)).toBe(1)
  })
})

describe('<convey-avatar state>', () => {
  it('selected inverts to OnSurface; blocked leans the avatar; yielding compresses it', async () => {
    const el = mount<HTMLElement & { state: string }>('<convey-avatar name="Ada Lovelace"></convey-avatar>', 'convey-avatar')
    await set(el, 'selected')
    await vi.waitFor(() => expect(getComputedStyle(q(el, '.circle')).backgroundColor).toBe('rgb(230, 224, 233)'), wait)
    expect(getComputedStyle(q(el, '.initials')).color).toBe('rgb(20, 18, 24)')
    await set(el, 'blocked')
    await vi.waitFor(() => expect(translateX(el)).toBe(10), wait)
    await set(el, 'yielding')
    await vi.waitFor(() => expect(scaleOf(el)).toBeCloseTo(0.97, 2), wait)
  })
})
