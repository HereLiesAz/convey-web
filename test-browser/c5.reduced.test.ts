import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/sieve.js'
import '../src/tug.js'
import '../src/chemistry.js'
import '../src/prose.js'
import '../src/attention-grid.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveySieveElement } from '../src/sieve.js'
import type { ConveyTugElement } from '../src/tug.js'
import type { ConveyChemistryElement } from '../src/chemistry.js'
import { proseAction, type ConveyProseElement } from '../src/prose.js'
import type { ConveyAttentionGridElement } from '../src/attention-grid.js'

// With `prefers-reduced-motion: reduce`: nothing shakes, leans or grows in time. The state is
// still told, at once: the conflict outline, the pulled outline, the filaments, the surface.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const center = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
function pointer(el: Element, type: string, x: number, y: number, buttons = 1): void {
  el.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, buttons, button: 0 }),
  )
}

afterEach(() => {
  document.body.innerHTML = ''
})

it('runs at rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

it('sieve: a dead end does not shake, but the conflicting chip is still outlined and the pivot still works', () => {
  document.body.innerHTML = '<convey-system><convey-sieve></convey-sieve></convey-system>'
  const el = document.querySelector('convey-sieve') as ConveySieveElement<{ open: boolean }, string>
  el.items = [{ open: true }, { open: false }]
  el.facets = [
    { key: 'open', label: 'Open', predicate: (i) => i.open },
    { key: 'closed', label: 'Closed', predicate: (i) => !i.open },
  ]
  const chips = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button')]
  chips()[0]!.click()
  chips()[1]!.click()
  expect(chips()[1]!.getAnimations()).toHaveLength(0)
  expect(chips()[0]!.hasAttribute('data-conflict')).toBe(true)
  expect(getComputedStyle(chips()[0]!.querySelector('.body')!).borderTopColor).not.toBe(
    getComputedStyle(chips()[1]!.querySelector('.body')!).borderTopColor,
  )
  chips()[1]!.click()
  expect(chips()[1]!.getAttribute('aria-checked')).toBe('true')
  expect(chips()[0]!.textContent).toBe('Undo Open')
})

function mountTug(): ConveyTugElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-tug style="position:relative;width:400px;height:200px;overflow:hidden">
        <button data-tug-source="project" style="position:absolute;left:10px;top:80px;width:120px;height:40px">Delete</button>
        <p data-tug-dependent="b1" data-tug-of="project" style="position:absolute;left:250px;top:20px;width:100px;height:30px;margin:0">Build 1</p>
      </convey-tug>
    </convey-system>`
  return document.querySelector('convey-tug') as ConveyTugElement
}

it('tug: nothing leans; a pulled dependent takes a static outline, and the filament is still drawn', () => {
  const el = mountTug()
  const b1 = el.querySelector<HTMLElement>('[data-tug-dependent]')!
  el.querySelector('[data-tug-source]')!.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
  expect(b1.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(b1).transform).toBe('none')
  expect(getComputedStyle(b1).boxShadow).not.toBe('none')
  expect(el.shadowRoot!.querySelectorAll('line')).toHaveLength(1)
  el.state.release()
  expect(getComputedStyle(b1).boxShadow).toBe('none')
})

it('chemistry: a mismatch does not shake the dragged reagent, and a match still reacts', () => {
  let reacted = 0
  document.body.innerHTML = `
    <convey-system>
      <convey-chemistry style="height:120px;width:400px">
        <div data-reagent="a" data-kind="photo" style="position:absolute;left:10px;top:40px;width:80px;height:40px">A</div>
        <div data-reagent="b" data-kind="person" style="position:absolute;left:160px;top:40px;width:80px;height:40px">B</div>
        <div data-reagent="c" data-kind="archive" style="position:absolute;left:300px;top:40px;width:80px;height:40px">C</div>
      </convey-chemistry>
    </convey-system>`
  const el = document.querySelector('convey-chemistry') as ConveyChemistryElement
  el.reactions = [{ sourceKind: 'photo', targetKind: 'person', verb: 'send', label: 'Send', onReact: () => reacted++ }]
  const [a, b, c] = ['a', 'b', 'c'].map((id) => el.querySelector(`[data-reagent="${id}"]`)!)
  pointer(a!, 'pointerdown', center(a!).x, center(a!).y)
  pointer(a!, 'pointermove', center(c!).x, center(c!).y)
  pointer(a!, 'pointerup', center(c!).x, center(c!).y, 0)
  expect(a!.getAnimations()).toHaveLength(0)
  expect(reacted).toBe(0)
  pointer(a!, 'pointerdown', center(a!).x, center(a!).y)
  pointer(a!, 'pointermove', center(b!).x, center(b!).y)
  pointer(a!, 'pointerup', center(b!).x, center(b!).y, 0)
  expect(reacted).toBe(1)
})

it('prose: a failed verb does not shake and a working one does not loop; both still say their phase', async () => {
  document.body.innerHTML = '<convey-system><convey-prose></convey-prose></convey-system>'
  const el = document.querySelector('convey-prose') as ConveyProseElement
  el.tokens = [proseAction('go', 'Go', { phase: 'failure' })]
  await sleep(0)
  const verb = el.shadowRoot!.querySelector<HTMLElement>('[data-token="go"]')!
  expect(verb.getAnimations()).toHaveLength(0)
  expect(verb.dataset.phase).toBe('failure')
  el.tokens = [proseAction('go', 'Go', { phase: 'progress' })]
  await sleep(50)
  expect(el.shadowRoot!.querySelector('convey-yield')!.shadowRoot!.querySelector('.fill')!.getAnimations()).toHaveLength(0)
  expect(el.shadowRoot!.querySelector('[data-token="go"]')!.getAttribute('aria-busy')).toBe('true')
})

it('attention grid: the surface fills at once in both directions, with no animation', async () => {
  document.body.innerHTML = '<convey-system><convey-attention-grid columns="2" expanded-padding="16px" style="width:400px;height:300px"></convey-attention-grid></convey-system>'
  const el = document.querySelector('convey-attention-grid') as ConveyAttentionGridElement<string>
  el.renderTile = (id, expand) => {
    const b = document.createElement('button')
    b.textContent = id
    b.onclick = expand
    return b
  }
  el.renderExpanded = (_id, collapse) => {
    const b = document.createElement('button')
    b.textContent = 'close'
    b.onclick = collapse
    return b
  }
  el.items = ['a', 'b', 'c', 'd']
  const surface = el.shadowRoot!.querySelector<HTMLElement>('.surface')!
  el.querySelector('button')!.click()
  expect(surface.getAnimations()).toHaveLength(0)
  const host = el.getBoundingClientRect()
  const r = surface.getBoundingClientRect()
  expect(r.left).toBeCloseTo(host.left + 16, 0)
  expect(r.bottom).toBeCloseTo(host.bottom - 16, 0)
  el.querySelector<HTMLElement>('[slot="expanded"] button')!.click()
  await sleep(20)
  expect(surface.hidden).toBe(true)
  expect(el.expanded).toBeNull()
})
