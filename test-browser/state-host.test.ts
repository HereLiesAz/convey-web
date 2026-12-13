import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/state-host.js'
import type { ConveyStateHostElement } from '../src/state-host.js'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function make(): ConveyStateHostElement {
  document.body.innerHTML = `
    <convey-state-host state="idle" style="color:rgb(255,255,255)">
      <span data-state="idle" style="display:inline-block;width:100px;height:20px">Submit</span>
      <span data-state="done" style="display:inline-block;width:20px;height:20px">Ok</span>
    </convey-state-host>`
  const el = document.querySelector('convey-state-host') as ConveyStateHostElement
  el.targets = {
    idle: { shape: 'large', color: 'rgb(208, 188, 255)' },
    loading: { shape: 'circle', color: 'rgb(111, 207, 151)', width: '52px', height: '52px' },
    done: { shape: 'circle', color: 'rgb(111, 207, 151)', width: '52px', height: '52px' },
  }
  return el
}

describe('<convey-state-host>', () => {
  it('morphs from the size the content really had to a fixed size, on morph, passing through between', async () => {
    const el = make()
    const natural = el.getBoundingClientRect().width
    expect(natural).toBe(100)
    el.state = 'loading'
    const anims = el.getAnimations()
    expect(anims.length).toBeGreaterThan(0)
    await sleep(60)
    const mid = el.getBoundingClientRect().width
    expect(mid).toBeLessThan(100)
    expect(mid).toBeGreaterThan(52)
    await sleep(1200)
    expect(el.getBoundingClientRect().width).toBe(52)
    expect(el.getBoundingClientRect().height).toBe(52)
    expect(getComputedStyle(el).backgroundColor).toBe('rgb(111, 207, 151)')
  })

  it('moving back to wrap content lands on the content\'s own size', async () => {
    const el = make()
    el.state = 'loading'
    await sleep(1200)
    el.state = 'idle'
    await sleep(1200)
    expect(el.style.width).toBe('')
    expect(el.getBoundingClientRect().width).toBe(100)
    expect(getComputedStyle(el).backgroundColor).toBe('rgb(208, 188, 255)')
  })

  it('the shape morphs: pill-ish to a circle (border-radius is interpolated, not swapped)', async () => {
    const el = make()
    const before = getComputedStyle(el).borderRadius
    el.state = 'done'
    await sleep(30)
    const mid = getComputedStyle(el).borderRadius
    await sleep(1200)
    const after = getComputedStyle(el).borderRadius
    expect(new Set([before, mid, after]).size).toBeGreaterThan(1)
    expect(after).not.toBe(before)
  })

  it('one persistent element: the same node before and after, only its content swaps', async () => {
    const el = make()
    el.state = 'done'
    expect(document.querySelector('convey-state-host')).toBe(el)
    expect((el.querySelector('[data-state="idle"]') as HTMLElement).hidden).toBe(true)
    expect((el.querySelector('[data-state="done"]') as HTMLElement).hidden).toBe(false)
  })

  it('an interrupted morph retargets from where it is drawn', async () => {
    const el = make()
    el.state = 'loading'
    await sleep(60)
    const mid = el.getBoundingClientRect().width
    el.state = 'idle'
    const anim = el.getAnimations().find((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => k.width !== undefined))!
    const from = Number.parseFloat(String((anim.effect as KeyframeEffect).getKeyframes()[0]!.width))
    expect(from).toBeCloseTo(mid, 0)
  })
})
