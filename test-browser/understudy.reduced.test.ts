import { afterEach, expect, it } from 'vitest'
import '../src/understudy.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyUnderstudyElement } from '../src/understudy.js'

// With `prefers-reduced-motion: reduce` the example is at rest from the start and nothing moves;
// the live region still reads it and its steps.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest the example rests at once and is read out', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-understudy label="note" style="width:300px">
      <article data-understudy style="height:80px">Groceries <span data-understudy-step="swipe to archive">x</span></article>
    </convey-understudy>`
  const el = document.querySelector('convey-understudy') as ConveyUnderstudyElement
  const example = document.querySelector('[data-understudy]') as HTMLElement
  await new Promise((r) => setTimeout(r, 100))
  expect(el.state).toBe('resting')
  expect(example.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(example).opacity).toBe('0.55')
  expect(el.shadowRoot!.querySelector('.status')!.textContent).toBe('Example note: Groceries x. Swipe to archive')
  const item = document.createElement('p')
  item.dataset.id = 'n1'
  el.append(item)
  await new Promise((r) => setTimeout(r, 0))
  expect(el.state).toBe('ghost')
  expect(example.getBoundingClientRect().height).toBe(28)
})
