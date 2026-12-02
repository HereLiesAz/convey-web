import { afterEach, describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import '../src/components/segmented-control.js'
import '../src/components/navigation-bar.js'
import '../src/components/chip.js'

// `border-radius: 50%` is a percentage of each axis, so on a wide box it draws an ellipse, with
// a flat-looking top and sharply curved ends. A pill is only a pill when the ends are
// semicircles. This reads real pixels: a probe just inside the left end, off the vertical
// centre, is inside a semicircular end and outside an elliptical one.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

afterEach(() => {
  document.body.innerHTML = ''
})

async function screenshotPixels(): Promise<(x: number, y: number) => [number, number, number]> {
  const shot = await page.screenshot({ save: false, base64: true } as never)
  const base64 = typeof shot === 'string' ? shot : (shot as unknown as { base64: string }).base64
  const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  const scale = bitmap.width / window.innerWidth
  return (x, y) => {
    const d = ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data
    return [d[0]!, d[1]!, d[2]!]
  }
}

const isWhite = ([r, g, b]: [number, number, number]) => r > 250 && g > 250 && b > 250

/** True when the rect's left end is a semicircle: inside at the semicircle's shoulder, where an ellipse is outside. */
async function expectPill(rect: DOMRect): Promise<void> {
  const r = rect.height / 2
  expect(rect.width).toBeGreaterThan(rect.height * 3)
  const pixel = await screenshotPixels()
  const cy = rect.top + r
  // A semicircular end covers this point, an elliptical one (50% of a box 3x or more wider) does not.
  expect(isWhite(pixel(rect.left + 0.3 * r, cy - 0.55 * r))).toBe(false)
  expect(isWhite(pixel(rect.left + 0.3 * r, cy + 0.55 * r))).toBe(false)
  // And the very corner is outside.
  expect(isWhite(pixel(rect.left + 1, rect.top + 1))).toBe(true)
}

function mount(html: string): HTMLElement {
  document.body.style.cssText = 'margin:0;background:#fff'
  document.body.innerHTML = `<div style="padding:20px;width:420px">${html}</div>`
  return document.body.firstElementChild!.firstElementChild as HTMLElement
}

describe('pills are fully rounded', () => {
  it('convey-segmented-control: the track and the sliding indicator', async () => {
    const group = mount(
      '<convey-segmented-control selected="a" aria-label="v"><button value="a">Alpha</button><button value="b">Beta</button><button value="c">Gamma</button></convey-segmented-control>',
    )
    await frame()
    await frame()
    await expectPill(group.shadowRoot!.querySelector('.track')!.getBoundingClientRect())
    // The indicator is one third of the track, still far wider than tall.
    const indicator = group.shadowRoot!.querySelector('.indicator') as HTMLElement
    expect(getComputedStyle(indicator).borderTopLeftRadius).toBe('999px')
  })

  it('convey-navigation-bar: the selected destination pill', async () => {
    const nav = mount(
      '<convey-navigation-bar selected="a" aria-label="n"><button value="a">Home</button><button value="b">Find</button></convey-navigation-bar>',
    )
    nav.style.width = '420px'
    await frame()
    await frame()
    const pill = nav.shadowRoot!.querySelector('.pill') as HTMLElement
    const rect = pill.getBoundingClientRect()
    expect(rect.width).toBeGreaterThan(rect.height)
    expect(getComputedStyle(pill).borderTopLeftRadius).toBe('999px')
  })

  it('convey-chip', async () => {
    const chip = mount('<convey-chip>A fairly long chip label</convey-chip>')
    await frame()
    await expectPill((chip.shadowRoot!.querySelector('.chip') as HTMLElement).getBoundingClientRect())
  })
})
