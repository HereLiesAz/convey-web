import { afterEach, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/field.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyFieldElement } from '../src/field.js'

// With `prefers-reduced-motion: reduce` (ConveyMotionPolicy 'rest') a masked field never reveals the last
// character, whatever `last-character-millis` says; the show/hide control still works and plays nothing.

const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(attrs: string): ConveyFieldElement {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px"><convey-field label="Phrase" masked ${attrs}></convey-field></convey-system>`
  return document.querySelector('convey-field') as ConveyFieldElement
}

it('the policy is rest', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
})

it('masks every typed character at once, with the grammar time and with an explicit one', async () => {
  for (const attrs of ['', 'last-character-millis="5000"']) {
    const el = mount(attrs)
    await userEvent.click(q(el, 'input'))
    await userEvent.keyboard('ab')
    expect(el.value).toBe('ab')
    expect(q<HTMLElement>(el, '.masktext').textContent).toBe('••')
    expect(q<HTMLElement>(el, '.masktext').querySelector('.tail')).toBeNull()
  }
})

it('toggles the text with nothing playing and still refuses a press while blocked', async () => {
  const el = mount('')
  el.value = 'sample-text'
  const eye = q<HTMLButtonElement>(el, '.eye')
  eye.click()
  expect(el.shown).toBe(true)
  expect(q<HTMLInputElement>(el, 'input').type).toBe('text')
  expect(el.getAnimations({ subtree: true }).length).toBe(0)
  eye.click()
  expect(el.shown).toBe(false)
  el.state = 'blocked'
  const refusals: unknown[] = []
  el.addEventListener('convey-refuse', (e) => refusals.push((e as CustomEvent).detail))
  eye.click()
  expect(refusals).toHaveLength(1)
  expect(el.shown).toBe(false)
})
