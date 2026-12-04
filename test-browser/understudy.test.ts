import { afterEach, expect, it } from 'vitest'
import '../src/understudy.js'
import { UNDERSTUDY_GHOST_PX, type ConveyUnderstudyElement } from '../src/understudy.js'

// In a real engine: the example waits until it is on screen, grows out of the control that
// creates items, pulses each step in turn, rests at 55 % ink, and on the first real item collapses
// to a strip with the Ghost laid exactly over it.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(top = 0): { el: ConveyUnderstudyElement; example: HTMLElement; step: HTMLElement; origin: HTMLElement } {
  document.body.innerHTML = `
    <button id="new" style="position:absolute;left:10px;top:10px;width:40px;height:20px">New</button>
    <convey-understudy label="note" origin="new" style="margin-top:${top}px;width:300px;color:#fff;background:#000">
      <article data-understudy style="height:80px">
        <h3 style="margin:0">Groceries</h3>
        <span data-understudy-step="swipe to archive" style="display:inline-block">Archive</span>
      </article>
    </convey-understudy>`
  return {
    el: document.querySelector('convey-understudy') as ConveyUnderstudyElement,
    example: document.querySelector('[data-understudy]') as HTMLElement,
    step: document.querySelector('[data-understudy-step]') as HTMLElement,
    origin: document.getElementById('new')!,
  }
}

it('waits off screen, then grows out of the create control, pulses its step, and rests', async () => {
  const { el, example, step, origin } = mount(3000)
  await sleep(100)
  expect(el.state).toBe('waiting')
  el.scrollIntoView()
  await sleep(150)
  expect(el.state).toBe('performing')
  // Early in the entrance the example is still near the control's size and place.
  const early = example.getBoundingClientRect()
  const o = origin.getBoundingClientRect()
  expect(early.width).toBeLessThan(150)
  expect(Math.abs(early.left - o.left)).toBeLessThan(60)
  await sleep(1500)
  expect(step.getAnimations().length).toBe(1)
  await sleep(1800)
  expect(el.state).toBe('resting')
  expect(Number(getComputedStyle(example).opacity)).toBeCloseTo(0.55, 2)
  expect(getComputedStyle(example).outlineStyle).toBe('dashed')
  expect(example.getBoundingClientRect().width).toBe(300)
})

it('the first real item collapses it to a strip with the Ghost laid over it', async () => {
  const { el, example } = mount()
  el.replay()
  await sleep(50)
  const item = document.createElement('article')
  item.dataset.id = 'n1'
  item.textContent = 'Letter to Ada'
  el.append(item)
  await sleep(700)
  expect(el.state).toBe('ghost')
  const ghost = el.shadowRoot!.querySelector('.ghost') as HTMLButtonElement
  const g = ghost.getBoundingClientRect()
  const e = example.getBoundingClientRect()
  expect(e.height).toBe(UNDERSTUDY_GHOST_PX)
  expect(g.top).toBeCloseTo(e.top, 0)
  expect(g.left).toBeCloseTo(e.left, 0)
  expect(g.width).toBeCloseTo(e.width, 0)
  expect(g.height).toBe(UNDERSTUDY_GHOST_PX)
  ghost.focus()
  ghost.click()
  await sleep(700)
  expect(el.state).toBe('resting')
  expect(example.getBoundingClientRect().height).toBe(80)
})

it('a padded example still folds to exactly the strip, its content hidden, and the Ghost is 44px to press', async () => {
  const { el, example } = mount()
  example.style.padding = '18px 22px'
  el.replay()
  await sleep(50)
  const item = document.createElement('article')
  item.dataset.id = 'n1'
  el.append(item)
  await sleep(700)
  expect(el.state).toBe('ghost')
  expect(example.getBoundingClientRect().height).toBe(UNDERSTUDY_GHOST_PX)
  expect(getComputedStyle(example).visibility).toBe('hidden')
  const ghost = el.shadowRoot!.querySelector('.ghost') as HTMLButtonElement
  const r = ghost.getBoundingClientRect()
  expect(r.height).toBe(UNDERSTUDY_GHOST_PX)
  // the invisible ::before widens the press area to 44 px without growing the strip
  expect(parseFloat(getComputedStyle(ghost, '::before').height)).toBeGreaterThanOrEqual(44)
  ghost.click()
  await sleep(700)
  expect(el.state).toBe('resting')
  expect(example.style.visibility).toBe('')
  expect(example.style.paddingBlock).toBe('')
})
