import { afterEach, expect, it } from 'vitest'
import '../src/components/scrub-field.js'
import { SCRUB_LINGER_MS, type ConveyScrubFieldElement } from '../src/components/scrub-field.js'

// In a real engine: the dot really sits under the pointer, the line really runs from the field's
// centre to it, and on release the dot lingers, overshoots through the field on its way home and
// the field swells as it arrives.

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(attrs: string): { el: ConveyScrubFieldElement; field: HTMLElement; dot: HTMLElement; line: HTMLElement } {
  document.body.innerHTML = `<div style="padding:200px"><convey-scrub-field label="Tempo" value="50" auto ${attrs}></convey-scrub-field></div>`
  const el = document.querySelector('convey-scrub-field') as ConveyScrubFieldElement
  const root = el.shadowRoot!
  return {
    el,
    field: root.querySelector('.field') as HTMLElement,
    dot: root.querySelector('.dot') as HTMLElement,
    line: root.querySelector('.line') as HTMLElement,
  }
}

function centreOf(r: DOMRect): { x: number; y: number } {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

function pointer(target: Element, type: string, x: number, y: number): void {
  target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, bubbles: true, cancelable: true, composed: true }))
}

it('sizes the field from its diameter and draws the outline at the line width', () => {
  const { field } = mount('diameter="60" outline outline-color="rgb(0, 0, 255)" shape="rounded"')
  const r = field.getBoundingClientRect()
  expect(r.height).toBeCloseTo(60, 0)
  expect(r.width).toBeCloseTo(60, 0)
  const cs = getComputedStyle(field)
  expect(cs.fontSize).toBe('24px')
  expect(cs.borderTopLeftRadius).toBe('15px')
  expect(cs.boxShadow).toContain('3px')
})

it('a drag puts the dot under the pointer on a line from the centre, and scrubs the value', () => {
  const { el, field, dot, line } = mount('axis="both" diameter="56"')
  const c = centreOf(field.getBoundingClientRect())
  pointer(field, 'pointerdown', c.x, c.y)
  pointer(field, 'pointermove', c.x + 90, c.y - 40)
  expect(el.hasAttribute('data-active')).toBe(true)
  // "100" widened the field; the line now starts from where its centre is.
  const now = centreOf(field.getBoundingClientRect())
  expect(now.x).toBeGreaterThan(c.x)
  const d = centreOf(dot.getBoundingClientRect())
  expect(d.x).toBeCloseTo(c.x + 90, 0)
  expect(d.y).toBeCloseTo(c.y - 40, 0)
  expect(dot.getBoundingClientRect().width).toBeCloseTo(56 * 0.3, 0)
  // The line's box spans centre to dot (give or take its own thickness, tilted).
  const l = line.getBoundingClientRect()
  expect(Math.abs(l.left - now.x)).toBeLessThan(2)
  expect(Math.abs(l.right - (c.x + 90))).toBeLessThan(2)
  expect(getComputedStyle(line).visibility).toBe('visible')
  // Right 90 and up 40 at 0.5 per px.
  expect(el.value).toBe(100) // 50 + (90 + 40) * 0.5, clamped
  pointer(field, 'pointerup', c.x + 90, c.y - 40)
})

it('one axis keeps the dot on the centre line', () => {
  const { field, dot } = mount('axis="horizontal"')
  const c = centreOf(field.getBoundingClientRect())
  pointer(field, 'pointerdown', c.x, c.y)
  pointer(field, 'pointermove', c.x - 70, c.y + 50)
  const d = centreOf(dot.getBoundingClientRect())
  expect(d.x).toBeCloseTo(c.x - 70, 0)
  expect(d.y).toBeCloseTo(c.y, 0)
  pointer(field, 'pointerup', c.x - 70, c.y + 50)
})

it('on release the dot lingers, overshoots through the field, the field swells, and all comes home', async () => {
  const { el, field, dot } = mount('axis="horizontal" diameter="56"')
  const c = centreOf(field.getBoundingClientRect())
  pointer(field, 'pointerdown', c.x, c.y)
  pointer(field, 'pointermove', c.x + 150, c.y)
  pointer(field, 'pointerup', c.x + 150, c.y)
  const width = field.getBoundingClientRect().width // "100" is wider than "50"
  const home = centreOf(field.getBoundingClientRect()).x

  await sleep(SCRUB_LINGER_MS / 2)
  expect(centreOf(dot.getBoundingClientRect()).x).toBeCloseTo(c.x + 150, 0) // lingering, under where the finger left

  let minX = Infinity
  let maxScale = 1
  const until = performance.now() + 1600
  while (performance.now() < until && el.hasAttribute('data-active')) {
    await new Promise((r) => requestAnimationFrame(r))
    minX = Math.min(minX, centreOf(dot.getBoundingClientRect()).x)
    maxScale = Math.max(maxScale, field.getBoundingClientRect().width / width)
  }
  expect(minX).toBeLessThan(home - 10) // overshot past the centre, out the other side
  expect(maxScale).toBeGreaterThan(1.05) // the gulp
  expect(el.hasAttribute('data-active')).toBe(false)
  await sleep(800)
  expect(field.getBoundingClientRect().width).toBeCloseTo(width, 0)
})

it('a tap opens the number for typing with focus in the input', () => {
  const { el, field } = mount('')
  const c = centreOf(field.getBoundingClientRect())
  pointer(field, 'pointerdown', c.x, c.y)
  pointer(field, 'pointerup', c.x + 2, c.y)
  expect(el.editing).toBe(true)
  const input = el.shadowRoot!.querySelector('input')!
  expect(el.shadowRoot!.activeElement).toBe(input)
  expect(input.getAttribute('aria-label')).toBe('Tempo')
  input.value = '72'
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(el.value).toBe(72)
  expect(document.activeElement).toBe(el)
})

it('a blur commits and leaves focus where it went; Enter brings focus back to the field', () => {
  const { el } = mount('')
  const next = document.createElement('button')
  next.textContent = 'next'
  document.body.append(next)
  const input = el.shadowRoot!.querySelector('input')!
  el.edit()
  expect(el.shadowRoot!.activeElement).toBe(input)
  input.value = '70'
  next.focus()
  expect(el.value).toBe(70)
  expect(el.editing).toBe(false)
  expect(document.activeElement).toBe(next)

  el.edit()
  input.value = '80'
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  expect(el.value).toBe(80)
  expect(document.activeElement).toBe(el)
})
