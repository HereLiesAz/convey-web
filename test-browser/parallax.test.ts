import { afterEach, expect, it } from 'vitest'
import { ConveyScrollParallaxController } from '../src/scroll-parallax.js'

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

afterEach(() => {
  document.body.innerHTML = ''
})

function scroller() {
  document.body.innerHTML =
    '<div id="box" style="height:200px;overflow:auto"><div style="height:800px"></div><p id="late" style="margin:0;height:40px">late</p><div style="height:400px"></div></div>'
  return { box: document.getElementById('box') as HTMLElement, late: document.getElementById('late') as HTMLElement }
}

it('an item below the fold waits, then enters as the container scrolls to it', async () => {
  const { box, late } = scroller()
  const controller = new ConveyScrollParallaxController(box)
  controller.register({ element: late, direction: 'vertical', distancePx: 48 })
  await frame()
  await frame()
  expect(late.style.opacity).toBe('0')
  box.scrollTop = 800
  await frame()
  await frame()
  expect(Number(late.style.opacity)).toBeGreaterThan(0.9)
  controller.destroy()
})

it('an item laid out hidden is revealed by its resize alone, with no scroll event', async () => {
  document.body.innerHTML =
    '<div id="box" style="height:200px;overflow:auto"><p id="p" style="margin:0;height:0;overflow:hidden">text</p></div>'
  const box = document.getElementById('box') as HTMLElement
  const p = document.getElementById('p') as HTMLElement
  const controller = new ConveyScrollParallaxController(box)
  controller.register({ element: p, direction: 'vertical', distancePx: 48 })
  await frame()
  await frame()
  p.style.height = '40px'
  await frame()
  await frame()
  await frame()
  expect(Number(p.style.opacity)).toBe(1)
  controller.destroy()
})

it('destroy gives back the inline style the item had and stops listening', async () => {
  const { box, late } = scroller()
  late.style.opacity = '0.7'
  const controller = new ConveyScrollParallaxController(box)
  controller.register({ element: late, direction: 'horizontal', distancePx: 48 })
  await frame()
  await frame()
  expect(late.style.opacity).toBe('0')
  controller.destroy()
  expect(late.style.opacity).toBe('0.7')
  expect(late.style.transform).toBe('')
  box.scrollTop = 800
  await frame()
  await frame()
  expect(late.style.opacity).toBe('0.7')
})
