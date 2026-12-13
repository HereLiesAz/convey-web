import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/chip.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/badge.js'
import '../src/components/avatar.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

// With `prefers-reduced-motion: reduce` (ConveyMotionPolicy 'rest') nothing plays and every state
// still lands: a blocked element leans at once, a chip's lock is there, a card's line is open, a
// yield fill rests full width. Waits are on the condition, never a fixed sleep.

const wait = { timeout: 5000, interval: 50 }
const playing = (el: Element): number => el.getAnimations({ subtree: true }).length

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

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

describe('reduced motion: the evolved elements', () => {
  it('chip: blocked leans and locks at once, yielding rests as a full-width wash, residue collapses; nothing plays', async () => {
    const el = mount<HTMLElement & { state: string }>(
      `<convey-chip clickable labels='{"blocked":"Pro only"}'>Halftone</convey-chip>`,
      'convey-chip',
    )
    el.state = 'blocked'
    await vi.waitFor(() => expect(translateX(q(el, '.chip'))).toBe(8), wait)
    expect(q<HTMLElement>(el, '[part="lock"]').getBoundingClientRect().width).toBeGreaterThan(16)
    expect(playing(el)).toBe(0)
    el.state = 'yielding'
    await vi.waitFor(() => expect(scaleOf(q(el, '.chip'))).toBeCloseTo(0.97, 2), wait)
    const chip = q<HTMLElement>(el, '.chip').getBoundingClientRect().width
    expect(q<HTMLElement>(el, '.pillfill').getBoundingClientRect().width).toBeCloseTo(chip, 0)
    expect(playing(el)).toBe(0)
    el.state = 'residue'
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.collapse').getBoundingClientRect().width).toBe(0), wait)
    expect(q<HTMLButtonElement>(el, '.undo').hidden).toBe(false)
  })

  it('switch: yielding stretches the thumb at once; blocked leans at once; a refusal does not shake', async () => {
    const el = mount<HTMLElement & { state: string }>('<convey-switch auto aria-label="Share"></convey-switch>', 'convey-switch')
    el.state = 'yielding'
    await vi.waitFor(() => expect(q<HTMLElement>(el, '.thumb').offsetWidth).toBe(36), wait)
    el.state = 'blocked'
    await vi.waitFor(() => expect(translateX(el)).toBe(8), wait)
    expect(playing(el)).toBe(0)
    el.click()
    await vi.waitFor(() => expect(el.state).toBe('refused'), wait)
    expect(playing(el)).toBe(0)
  })

  it('card: blocked opens its line at once; residue collapses at once', async () => {
    const el = mount<HTMLElement & { state: string }>(
      `<convey-card labels='{"blocked":"Needs Pro","residue":"Archived"}'><div style="height:60px">x</div></convey-card>`,
      'convey-card',
    )
    const natural = el.getBoundingClientRect().height
    el.state = 'blocked'
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeGreaterThan(natural + 8), wait)
    expect(translateX(el)).toBe(10)
    expect(playing(el)).toBe(0)
    el.state = 'residue'
    await vi.waitFor(() => expect(el.getBoundingClientRect().height).toBeLessThan(natural - 20), wait)
    expect(playing(el)).toBe(0)
  })

  it('badge and avatar: the state lands on the badge and on the avatar at once', async () => {
    const badge = mount<HTMLElement & { state: string }>('<convey-badge count="2"><button>b</button></convey-badge>', 'convey-badge')
    badge.state = 'blocked'
    await vi.waitFor(() => expect(translateX(q(badge, '.badge'))).toBe(10), wait)
    expect(translateX(badge)).toBe(0)
    const avatar = mount<HTMLElement & { state: string }>('<convey-avatar name="Ada Lovelace"></convey-avatar>', 'convey-avatar')
    avatar.state = 'selected'
    await vi.waitFor(() => expect(getComputedStyle(q(avatar, '.circle')).backgroundColor).toBe('rgb(230, 224, 233)'), wait)
    expect(playing(avatar)).toBe(0)
  })
})
