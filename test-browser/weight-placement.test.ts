import { afterEach, expect, it } from 'vitest'
import '../src/index.js'
import type { ConveySystemElement } from '../src/system.js'

// Only elements placed on screen with a non-empty area occupy the heroic slot (convey's rule).
// jsdom has no layout and no ResizeObserver, so this is the real-engine check of that rule.

afterEach(() => {
  document.body.innerHTML = ''
})

const frames = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r))
}

function mount(html: string): ConveySystemElement {
  document.body.innerHTML = `<convey-system enforce="false">${html}</convey-system>`
  return document.querySelector('convey-system') as ConveySystemElement
}

it('a hidden heroic does not contest the slot; showing it does, hiding it again restores', async () => {
  const sys = mount(`
    <convey-card id="hero" weight="heroic" style="width:200px">Hero</convey-card>
    <convey-card id="hidden" weight="heroic" style="display:none">Hidden</convey-card>
    <convey-list-item id="row" weight="primary"><span slot="title">Row</span></convey-list-item>
  `)
  await frames()
  const $ = (id: string) => document.getElementById(id)!
  expect(sys.weightRegistry.heroicCount).toBe(1)
  expect($('hero').getAttribute('resolved-weight')).toBe('heroic')
  expect($('row').getAttribute('resolved-weight')).toBe('primary')

  $('hidden').style.display = ''
  await frames()
  expect(sys.weightRegistry.heroicCount).toBe(2)
  expect($('hero').getAttribute('resolved-weight')).toBe('primary')
  expect($('hidden').getAttribute('resolved-weight')).toBe('primary')
  expect($('row').getAttribute('resolved-weight')).toBe('secondary')

  $('hidden').hidden = true
  await frames()
  expect(sys.weightRegistry.heroicCount).toBe(1)
  expect($('hero').getAttribute('resolved-weight')).toBe('heroic')
  expect($('row').getAttribute('resolved-weight')).toBe('primary')
  // The declaration is untouched throughout.
  expect($('hidden').getAttribute('weight')).toBe('heroic')
})

it('a zero-size element and a <convey-weight> whose contents are hidden do not count', async () => {
  const sys = mount(`
    <convey-offer id="hero" weight="heroic"><span slot="invite">Send</span></convey-offer>
    <convey-card id="flat" weight="heroic" style="height:0;overflow:hidden" min-height="0"></convey-card>
    <convey-weight id="wrap" weight="heroic"><button id="btn" style="display:none">Go</button></convey-weight>
  `)
  await frames()
  expect(sys.weightRegistry.heroicCount).toBe(1)
  expect(document.getElementById('hero')!.getAttribute('resolved-weight')).toBe('heroic')

  // A display:contents wrapper is measured by its contents.
  document.getElementById('btn')!.style.display = ''
  await frames()
  expect(sys.weightRegistry.heroicCount).toBe(2)
  expect(document.getElementById('hero')!.getAttribute('resolved-weight')).toBe('primary')
})

it('the enforced contest is reported only once a second heroic is actually shown', async () => {
  const errors: unknown[] = []
  const onError = (e: ErrorEvent) => {
    errors.push(e.error)
    e.preventDefault()
  }
  window.addEventListener('error', onError)
  try {
    document.body.innerHTML = `
      <convey-system>
        <convey-card id="a" weight="heroic">A</convey-card>
        <convey-card id="b" weight="heroic" hidden>B</convey-card>
      </convey-system>`
    await frames()
    expect(errors).toEqual([])
    document.getElementById('b')!.hidden = false
    await frames()
    expect(errors.some((e) => (e as Error)?.name === 'ConveyViolationError')).toBe(true)
  } finally {
    window.removeEventListener('error', onError)
  }
})
