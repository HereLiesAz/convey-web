import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/yield.js'
import '../src/kinetic/body.js'

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.dir = ''
})

describe('<convey-yield> fill geometry', () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    it(`is anchored at the trailing edge (${dir}), as convey's drawYieldFill draws it`, async () => {
      document.body.innerHTML = `<div dir="${dir}"><convey-yield state="determinate" progress="0.25"><div style="width:200px;height:40px">Save</div></convey-yield></div>`
      const y = document.querySelector('convey-yield')!
      await sleep(260)
      const box = y.shadowRoot!.querySelector('.wrapper')!.getBoundingClientRect()
      const fill = y.shadowRoot!.querySelector('.fill')!.getBoundingClientRect()
      expect(fill.width).toBeCloseTo(box.width * 0.25, 0)
      if (dir === 'ltr') expect(fill.right).toBeCloseTo(box.right, 0)
      else expect(fill.left).toBeCloseTo(box.left, 0)
    })
  }

  it('the default fill is the content colour at a quarter strength, visible on a dark surface', async () => {
    document.body.innerHTML =
      '<div style="background:#000;color:rgb(255,255,255)"><convey-yield state="determinate" progress="1"><div style="width:100px;height:20px">x</div></convey-yield></div>'
    const fill = document.querySelector('convey-yield')!.shadowRoot!.querySelector('.fill') as HTMLElement
    const bg = getComputedStyle(fill).backgroundColor
    // Computed as white at alpha 0.25, in whatever syntax the engine serialises color-mix to.
    expect(bg).not.toBe('rgba(0, 0, 0, 0)')
    expect(bg).toMatch(/0\.25/)
    expect(bg).not.toMatch(/^rgba\(0, 0, 0/)
  })
})

describe('<convey-body> does not replay entered lines on resize', () => {
  it('a line that has entered stays entered when the block is resized', async () => {
    document.body.innerHTML = `
      <convey-body load="manual" style="display:block;width:600px">
        <p>She sprints across the yard, chasing the light.</p>
        <p>He considered the offer for a long while.</p>
      </convey-body>`
    const body = document.querySelector('convey-body') as HTMLElement
    await frame()
    await sleep(900) // the reveal entrance plays and finishes
    const rows = [...body.shadowRoot!.querySelectorAll('.row')] as HTMLElement[]
    expect(rows.length).toBe(2)
    for (const row of rows) {
      expect(row.getAnimations()).toHaveLength(0)
      expect(getComputedStyle(row).opacity).toBe('1')
    }

    body.style.width = '420px'
    await frame()
    await frame()
    for (const row of rows) {
      expect(row.isConnected).toBe(true)
      expect(row.getAnimations()).toHaveLength(0)
      expect(getComputedStyle(row).opacity).toBe('1')
    }
  })

  it('a resize that switches between flow and scroll entrances does not replay lines that entered', async () => {
    document.body.innerHTML = `
      <convey-body load="manual" style="display:block;width:600px">
        <p>She sprints across the yard, chasing the light.</p>
        <p>He considered the offer for a long while.</p>
        <p>They carried the boxes up the stairs at dusk.</p>
      </convey-body>`
    const body = document.querySelector('convey-body') as HTMLElement
    await frame()
    await sleep(900)
    const rows = [...body.shadowRoot!.querySelectorAll('.row')] as HTMLElement[]
    const viewport = body.shadowRoot!.querySelector('.viewport') as HTMLElement
    expect(viewport.dataset.entrance).toBe('flow')
    const settled = () => {
      for (const row of rows) {
        expect(row.getAnimations()).toHaveLength(0)
        expect(row.style.opacity).toBe('')
        expect(row.style.transform).toBe('')
        expect(getComputedStyle(row).opacity).toBe('1')
      }
    }
    settled()

    body.style.height = '40px' // now its own scroll container
    await frame()
    await frame()
    expect(viewport.dataset.entrance).toBe('scroll')
    settled()

    body.style.height = '' // back in the page's flow
    await frame()
    await frame()
    expect(viewport.dataset.entrance).toBe('flow')
    settled()
  })
})
