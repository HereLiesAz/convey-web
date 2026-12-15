import { afterEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/field.js'
import type { ConveyFieldElement } from '../src/field.js'

// Masked entry in <convey-field> against a real engine: the native password input, the mask drawn over
// it, the last-character reveal, the show/hide control and the clipboard. The sample text is obviously
// fake. Waits use vi.waitFor and `settled`, never a fixed sleep.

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

afterEach(() => {
  document.body.innerHTML = ''
})

const SAMPLE = 'sample-text'

function mount(attrs = 'masked', extra = ''): ConveyFieldElement {
  document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px"><convey-field label="Phrase" ${attrs} ${extra}></convey-field></convey-system>`
  return document.querySelector('convey-field') as ConveyFieldElement
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const shown = (el: ConveyFieldElement): string => q<HTMLElement>(el, '.masktext').textContent ?? ''

describe('<convey-field masked>', () => {
  it('is a native password input drawn as mask glyphs, one per character, and keeps the real value', async () => {
    const el = mount()
    const input = q<HTMLInputElement>(el, 'input')
    expect(input.type).toBe('password')
    await userEvent.click(input)
    await userEvent.keyboard('abc')
    el.lastCharacterMillis = 0
    await userEvent.keyboard('d')
    expect(el.value).toBe('abcd')
    expect(shown(el)).toBe('••••')
    expect(getComputedStyle(input).webkitTextFillColor).toBe('rgba(0, 0, 0, 0)')
    el.value = 'x\u{1F600}'
    expect(shown(el)).toBe('••')
  })

  it('keeps the field the same height and the mask the width of the native bullets, so the caret lands on the glyphs', async () => {
    const el = mount('masked', 'last-character-millis="0"')
    const input = q<HTMLInputElement>(el, 'input')
    el.value = 'abcdefgh\u{1F600}'
    // The native input draws one bullet per UTF-16 unit; a reference input shows how wide that is.
    const ref = document.createElement('input')
    ref.type = 'password'
    ref.value = el.value
    ref.style.cssText = 'position:absolute;width:1px;padding:0;border:0;font:700 17px sans-serif'
    document.body.append(ref)
    const textWidth = (n: HTMLInputElement) => n.scrollWidth
    ref.style.font = getComputedStyle(input).font
    expect(q<HTMLElement>(el, '.masktext').getBoundingClientRect().width).toBeGreaterThan(0)
    const mask = document.createRange()
    mask.selectNodeContents(q<HTMLElement>(el, '.masktext'))
    expect(Math.abs(mask.getBoundingClientRect().width - textWidth(ref))).toBeLessThan(1.5)
    expect(el.getBoundingClientRect().height).toBeGreaterThanOrEqual(56)
  })

  it('draws a custom mask glyph at the same advance as the native bullet', async () => {
    document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px">
      <convey-field label="A" masked mask-character="*" last-character-millis="0"></convey-field>
      <convey-field label="B" masked last-character-millis="0"></convey-field></convey-system>`
    const [el, bullets] = Array.from(document.querySelectorAll<ConveyFieldElement>('convey-field'))
    el.value = 'abcdef'
    bullets.value = 'abcdef'
    const range = (n: ConveyFieldElement) => {
      const r = document.createRange()
      r.selectNodeContents(q<HTMLElement>(n, '.masktext'))
      return r.getBoundingClientRect().width
    }
    expect(q<HTMLElement>(bullets, '.masktext').textContent).toBe('•'.repeat(6))
    expect(q<HTMLElement>(el, '.masktext').textContent).toBe('******')
    expect(Math.abs(range(el) - range(bullets))).toBeLessThan(1.5)
  })

  it('shows the last typed character, then masks it after the grammar time, on blur, and not for a paste or a delete', async () => {
    const el = mount('masked', 'last-character-millis="400"')
    const input = q<HTMLInputElement>(el, 'input')
    await userEvent.click(input)
    await userEvent.keyboard('ab')
    expect(shown(el)).toBe('•b')
    await vi.waitFor(() => expect(shown(el)).toBe('••'), { timeout: 3000 })
    await userEvent.keyboard('c')
    expect(shown(el)).toBe('••c')
    await userEvent.keyboard('{Backspace}')
    expect(shown(el)).toBe('••')
    await userEvent.keyboard('d')
    expect(shown(el)).toBe('••d')
    input.blur()
    expect(shown(el)).toBe('•••')
    // A multi-character paste reveals nothing.
    await userEvent.click(input)
    await navigator.clipboard.writeText('xyz').catch(() => undefined)
    input.setRangeText('xyz', input.value.length, input.value.length, 'end')
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: 'xyz' }))
    expect(shown(el)).toBe('•'.repeat(6))
    // Inserting in the middle reveals nothing.
    input.setSelectionRange(1, 1)
    input.setRangeText('q', 1, 1, 'end')
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'q' }))
    expect(shown(el)).toBe('•'.repeat(7))
  })

  it('takes the reveal time from the grammar yield period when none is given, and lastCharacterMillis=0 never reveals', async () => {
    document.body.innerHTML = `<convey-system style="display:block;padding:24px;width:420px"><convey-field label="Phrase" masked></convey-field></convey-system>`
    const el = document.querySelector('convey-field') as ConveyFieldElement
    expect(el.lastCharacterMillis).toBeNull()
    await userEvent.click(q(el, 'input'))
    await userEvent.keyboard('a')
    expect(shown(el)).toBe('a')
    el.lastCharacterMillis = 0
    await userEvent.keyboard('b')
    expect(shown(el)).toBe('••')
  })

  it('has a 48px show/hide control inside the field that names its action and describes its state, never the value', async () => {
    const el = mount()
    el.value = SAMPLE
    const eye = q<HTMLButtonElement>(el, '.eye')
    expect(eye.hidden).toBe(false)
    const box = eye.getBoundingClientRect()
    expect(box.width).toBe(48)
    expect(box.height).toBe(48)
    const surface = q<HTMLElement>(el, '.surface').getBoundingClientRect()
    expect(box.right).toBeLessThanOrEqual(surface.right)
    expect(box.left).toBeGreaterThanOrEqual(surface.left)
    expect(q<HTMLInputElement>(el, 'input').getBoundingClientRect().right).toBeLessThanOrEqual(box.left)
    expect(eye.getAttribute('aria-label')).toBe('Show text')
    expect(eye.getAttribute('aria-description')).toBe('hidden')
    eye.click()
    await settled()
    expect(q<HTMLInputElement>(el, 'input').type).toBe('text')
    expect(el.shown).toBe(true)
    expect(shown(el)).toBe('')
    expect(eye.getAttribute('aria-label')).toBe('Hide text')
    expect(eye.getAttribute('aria-description')).toBe('shown')
    eye.click()
    await settled()
    expect(q<HTMLInputElement>(el, 'input').type).toBe('password')
    expect(shown(el)).toBe('•'.repeat(SAMPLE.length))
  })

  it('answers the keyboard on the control, ringed when focused with the keyboard', async () => {
    const el = mount()
    el.value = SAMPLE
    q<HTMLInputElement>(el, 'input').focus()
    await userEvent.tab()
    const eye = q<HTMLButtonElement>(el, '.eye')
    expect(el.shadowRoot!.activeElement).toBe(eye)
    await vi.waitFor(() => expect(getComputedStyle(q(el, '.eyering')).opacity).toBe('1'))
    await userEvent.keyboard('{Enter}')
    expect(el.shown).toBe(true)
    await userEvent.keyboard(' ')
    expect(el.shown).toBe(false)
  })

  it('refuses a press on the control while blocked, as it does a press on the field', async () => {
    const el = mount('masked state="blocked"', `labels='{"blocked":"Locked."}'`)
    const refusals: unknown[] = []
    el.addEventListener('convey-refuse', (e) => refusals.push((e as CustomEvent).detail))
    q<HTMLButtonElement>(el, '.eye').click()
    expect(refusals).toEqual([{ reason: 'Locked.' }])
    expect(el.shown).toBe(false)
    expect(q<HTMLInputElement>(el, 'input').type).toBe('password')
    await settled()
  })

  it('withholds copy, cut and drag while masked, even while shown, and still takes a paste', async () => {
    const el = mount()
    el.value = SAMPLE
    const input = q<HTMLInputElement>(el, 'input')
    for (const type of ['copy', 'cut'] as const) {
      const data = new DataTransfer()
      const event = new ClipboardEvent(type, { clipboardData: data, cancelable: true, bubbles: true })
      input.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      expect(data.types).toEqual([])
    }
    el.shown = true
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), cancelable: true, bubbles: true })
    input.dispatchEvent(copy)
    expect(copy.defaultPrevented).toBe(true)
    const paste = new ClipboardEvent('paste', { clipboardData: new DataTransfer(), cancelable: true, bubbles: true })
    input.dispatchEvent(paste)
    expect(paste.defaultPrevented).toBe(false)
    // An unmasked field is untouched.
    el.masked = false
    const free = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), cancelable: true, bubbles: true })
    input.dispatchEvent(free)
    expect(free.defaultPrevented).toBe(false)
  })

  it('sets the keyboard hygiene while masked, keeps it while shown and restores the page\'s own attributes when unmasked', async () => {
    const el = mount('masked', 'type="email" inputmode="numeric"')
    const input = q<HTMLInputElement>(el, 'input')
    const hygiene = () => [input.getAttribute('autocapitalize'), input.getAttribute('autocorrect'), input.getAttribute('spellcheck'), input.getAttribute('autocomplete')]
    expect(input.type).toBe('password')
    expect(hygiene()).toEqual(['off', 'off', 'false', 'off'])
    expect(input.getAttribute('inputmode')).toBe('numeric')
    el.shown = true
    expect(input.type).toBe('email')
    expect(hygiene()).toEqual(['off', 'off', 'false', 'off'])
    el.masked = false
    expect(input.type).toBe('email')
    expect(hygiene()).toEqual([null, null, null, null])
    el.setAttribute('autocomplete', 'one-time-code')
    el.masked = true
    expect(input.getAttribute('autocomplete')).toBe('one-time-code')
  })

  it('has no control, and no way to show the text, when revealable is false', async () => {
    const el = mount('masked revealable="false"')
    el.value = SAMPLE
    expect(q<HTMLButtonElement>(el, '.eye').hidden).toBe(true)
    el.shown = true
    expect(el.shown).toBe(false)
    expect(q<HTMLInputElement>(el, 'input').type).toBe('password')
  })

  it('speaks custom reveal labels from the attribute and the property', async () => {
    const el = mount('masked', `reveal-labels='{"show":"Zeigen","hide":"Verbergen","shown":"sichtbar","hidden":"verborgen"}'`)
    const eye = q<HTMLButtonElement>(el, '.eye')
    expect([eye.getAttribute('aria-label'), eye.getAttribute('aria-description')]).toEqual(['Zeigen', 'verborgen'])
    el.shown = true
    expect([eye.getAttribute('aria-label'), eye.getAttribute('aria-description')]).toEqual(['Verbergen', 'sichtbar'])
    el.revealLabels = { show: 'A', hide: 'B' }
    expect([eye.getAttribute('aria-label'), eye.getAttribute('aria-description')]).toEqual(['B', 'shown'])
  })

  it.each(['rest', 'pressed', 'blocked', 'yielding', 'settled', 'refused', 'removed', 'focused', 'hovered'])(
    'never puts the value in any exposed text, in state %s',
    async (state) => {
      const el = mount('masked', `state="${state}" labels='{"blocked":"Locked.","refused":"No.","yielding":"Checking","settled":"Done"}'`)
      el.value = SAMPLE
      el.shown = true
      el.shown = false
      await settled()
      const exposed: string[] = []
      for (const node of [el, ...el.shadowRoot!.querySelectorAll('*')]) {
        for (const name of ['aria-label', 'aria-description', 'title', 'aria-valuetext', 'part', 'placeholder', 'alt']) {
          const v = node.getAttribute(name)
          if (v) exposed.push(v)
        }
        if (node !== el && node.matches('.message, .live, label, .eye')) exposed.push(node.textContent ?? '')
      }
      exposed.push(el.shadowRoot!.querySelector('.live')!.textContent ?? '')
      expect(exposed.join('\n')).not.toContain(SAMPLE)
      expect(exposed.join('\n')).not.toContain('sample')
    },
  )

  it('lets the check mark and the control sit side by side when settled', async () => {
    const el = mount('masked state="settled"')
    await settled()
    const mark = q<SVGElement>(el, '.mark').getBoundingClientRect()
    const eye = q<HTMLElement>(el, '.eye').getBoundingClientRect()
    expect(mark.right).toBeLessThanOrEqual(eye.left)
  })

  it('renders an unmasked field exactly as before: no control, no mask, the page\'s own type', async () => {
    const el = mount('', 'type="email"')
    expect(q<HTMLButtonElement>(el, '.eye').hidden).toBe(true)
    expect(q<HTMLElement>(el, '.surface').hasAttribute('data-masked')).toBe(false)
    expect(q<HTMLInputElement>(el, 'input').type).toBe('email')
    expect(getComputedStyle(q(el, 'input')).webkitTextFillColor).not.toBe('rgba(0, 0, 0, 0)')
    expect(q<HTMLInputElement>(el, 'input').getBoundingClientRect().width).toBeGreaterThan(200)
  })
})
