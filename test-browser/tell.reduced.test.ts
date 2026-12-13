import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/tell.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyTellElement } from '../src/tell.js'

// Under `prefers-reduced-motion: reduce` a "pulse" would be a flash: the tell never plays, and its
// hint is not published as though it were teaching.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

it('never plays, and publishes no hint', async () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `<convey-tell practice-key="r" labels='{"rest":"Swipe to archive"}' style="display:block;width:300px"><div style="height:60px">x</div></convey-tell>`
  const el = document.querySelector('convey-tell') as ConveyTellElement
  await sleep(300)
  expect(el.teaching).toBe(false)
  expect(el.shadowRoot!.querySelector('.dot')!.getAnimations()).toHaveLength(0)
  expect(el.shadowRoot!.querySelector('.lean')!.getAnimations()).toHaveLength(0)
  expect(getComputedStyle(el.shadowRoot!.querySelector('.dot')!).opacity).toBe('0')
  expect(el.hasAttribute('aria-description')).toBe(false)
})

it('a blocked gesture still leans (at once) and still says why', async () => {
  document.body.innerHTML = `<convey-tell state="blocked" labels='{"blocked":"Nothing to archive"}'><div style="height:40px">x</div></convey-tell>`
  const el = document.querySelector('convey-tell') as ConveyTellElement
  await sleep(50)
  expect(getComputedStyle(el).translate).toBe('10px')
  expect(el.getAnimations()).toHaveLength(0)
  expect(el.getAttribute('aria-description')).toBe('Nothing to archive')
})
