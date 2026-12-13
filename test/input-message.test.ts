import { afterEach, describe, expect, it } from 'vitest'
import '../src/input-message.js'
import type { ConveyInputMessageElement } from '../src/input-message.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const parts = (el: HTMLElement) => ({
  box: el.shadowRoot!.querySelector('.box') as HTMLElement,
  line: el.shadowRoot!.querySelector('.line') as HTMLElement,
})

describe('<convey-input-message>', () => {
  it('is a folded polite live region until it has words', () => {
    document.body.innerHTML = '<convey-input-message></convey-input-message>'
    const el = document.querySelector('convey-input-message') as ConveyInputMessageElement
    const { box, line } = parts(el)
    expect(line.getAttribute('role')).toBe('status')
    expect(line.getAttribute('aria-live')).toBe('polite')
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(line.textContent).toBe('')
    expect(box.style.height).toBe('')
  })

  it('unfolds and speaks when text arrives, and is not read out while it folds away', () => {
    document.body.innerHTML = '<convey-input-message></convey-input-message>'
    const el = document.querySelector('convey-input-message') as ConveyInputMessageElement
    const { box, line } = parts(el)
    el.text = 'Needs an @.'
    expect(line.textContent).toBe('Needs an @.')
    expect(line.hasAttribute('aria-hidden')).toBe(false)
    expect(box.style.height).toBe('auto')
    expect(box.style.opacity).toBe('1')
    el.removeAttribute('text')
    // Without WAAPI (jsdom) nothing animates, so it has folded and emptied at once.
    expect(line.getAttribute('aria-hidden')).toBe('true')
    expect(box.style.height).toBe('0px')
    expect(line.textContent).toBe('')
  })

  it('treats blank text as folded and reads the text property', () => {
    document.body.innerHTML = '<convey-input-message text="  "></convey-input-message>'
    const el = document.querySelector('convey-input-message') as ConveyInputMessageElement
    expect(el.text).toBeNull()
    el.text = 'Locked.'
    expect(el.text).toBe('Locked.')
    el.text = null
    expect(el.hasAttribute('text')).toBe(false)
  })

  it('sets its colour through a custom property', () => {
    document.body.innerHTML = '<convey-input-message text="x" color="rgb(1, 2, 3)"></convey-input-message>'
    const el = document.querySelector('convey-input-message') as HTMLElement
    expect(el.style.getPropertyValue('--convey-input-message-color')).toBe('rgb(1, 2, 3)')
    el.removeAttribute('color')
    expect(el.style.getPropertyValue('--convey-input-message-color')).toBe('')
  })
})
