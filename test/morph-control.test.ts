import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/morph-control.js'
import type { ConveyMorphControlElement } from '../src/morph-control.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const make = (attrs = ''): ConveyMorphControlElement => {
  document.body.innerHTML = `<convey-system><convey-morph-control label="Volume" value="50" ${attrs}>Set volume</convey-morph-control></convey-system>`
  return document.querySelector('convey-morph-control') as ConveyMorphControlElement
}
const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T

describe('<convey-morph-control>', () => {
  it('collapsed, it is a button with the slot as its words and no slider', () => {
    const el = make()
    const face = q<HTMLButtonElement>(el, '.face')
    expect(face.hidden).toBe(false)
    expect(face.getAttribute('aria-expanded')).toBe('false')
    expect(q<HTMLElement>(el, '.slider').hidden).toBe(true)
    expect(q<HTMLElement>(el, '.surface').style.width).toBe('9.375rem')
    expect(q<HTMLElement>(el, '.surface').style.height).toBe('2.75rem')
  })

  it('a press asks to expand and does not expand itself, unless auto', () => {
    const el = make()
    const seen: unknown[] = []
    el.addEventListener('convey-toggle', (e) => seen.push((e as CustomEvent).detail))
    q<HTMLButtonElement>(el, '.face').click()
    expect(seen).toEqual([{ expanded: true }])
    expect(el.expanded).toBe(false)
    el.setAttribute('auto', '')
    q<HTMLButtonElement>(el, '.face').click()
    expect(el.expanded).toBe(true)
    expect(q<HTMLElement>(el, '.face').hidden).toBe(true)
    expect(q<HTMLElement>(el, '.slider').hidden).toBe(false)
    expect(q<HTMLElement>(el, '.surface').style.width).toBe('14.375rem')
  })

  it('expanded, it is a range input with the value, the formatted text and the badge', () => {
    const el = make('expanded')
    const range = q<HTMLInputElement>(el, '.range')
    expect(range.type).toBe('range')
    expect(range.value).toBe('50')
    expect(range.min).toBe('0')
    expect(range.max).toBe('100')
    expect(range.getAttribute('aria-label')).toBe('Volume')
    expect(range.getAttribute('aria-valuetext')).toBe('50')
    expect(q(el, '.badge').textContent).toBe('50')
    el.format = (n) => `${Math.round(n)}%`
    expect(range.getAttribute('aria-valuetext')).toBe('50%')
    expect(q(el, '.badge').textContent).toBe('50%')
    expect(q(el, '.badge').getAttribute('aria-label')).toBe('Done, 50%')
  })

  it('moving the slider asks for the value and puts the thumb back unless the page took it, or auto', () => {
    const el = make('expanded')
    const range = q<HTMLInputElement>(el, '.range')
    const seen: unknown[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail))
    range.value = '80'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    expect(seen).toEqual([{ value: 80, previous: 50 }])
    expect(el.value).toBe(50)
    expect(range.value).toBe('50')
    el.addEventListener('convey-change', (e) => (el.value = (e as CustomEvent).detail.value), { once: true })
    range.value = '30'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.value).toBe(30)
    expect(range.value).toBe('30')
    el.setAttribute('auto', '')
    range.value = '10'
    range.dispatchEvent(new Event('input', { bubbles: true }))
    expect(el.value).toBe(10)
    expect(q(el, '.badge').textContent).toBe('10')
  })

  it('collapsing is asked for by the badge and by Escape, never by moving the slider', () => {
    const el = make('expanded')
    const seen: string[] = []
    el.addEventListener('convey-collapse', () => seen.push('collapse'))
    q<HTMLButtonElement>(el, '.badge').click()
    q<HTMLInputElement>(el, '.range').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(seen).toEqual(['collapse', 'collapse'])
    expect(el.expanded).toBe(true)
    el.setAttribute('auto', '')
    q<HTMLButtonElement>(el, '.badge').click()
    expect(el.expanded).toBe(false)
    expect(q<HTMLElement>(el, '.face').hidden).toBe(false)
  })

  it('holds the value to its range', () => {
    const el = make('min="10" max="20"')
    expect(el.value).toBe(20)
    el.value = 3
    expect(el.value).toBe(10)
    el.removeAttribute('value')
    expect(el.value).toBe(10)
  })
})
