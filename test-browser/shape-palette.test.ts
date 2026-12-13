import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/components/chip.js'
import '../src/components/switch.js'
import '../src/components/avatar.js'
import '../src/components/card.js'
import '../src/field.js'
import '../src/components/badge.js'
import '../src/components/navigation-bar.js'
import '../src/components/segmented-control.js'

// What only a layout engine answers: the corner family and palette reach the shadow trees through
// inheritance, an outline sits on the visible chip and not on the touch-target box, and the
// default look is unchanged.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(systemAttrs: string, inner: string): HTMLElement {
  document.body.style.cssText = 'margin:0'
  document.body.innerHTML = `<convey-system ${systemAttrs}><div style="padding:20px;width:420px">${inner}</div></convey-system>`
  return document.querySelector('convey-system') as HTMLElement
}

const part = (host: Element, selector: string) => host.shadowRoot!.querySelector(selector) as HTMLElement
const radius = (el: HTMLElement) => getComputedStyle(el).borderTopLeftRadius

describe('corner families reach the elements', () => {
  const markup = `
    <convey-chip id="chip" clickable removable>Draft</convey-chip>
    <convey-avatar id="avatar" name="Ada Lovelace"></convey-avatar>
    <convey-switch id="switch"></convey-switch>
    <convey-card id="card">Hello</convey-card>
    <convey-segmented-control id="seg" selected="a" aria-label="v"><button value="a">A</button><button value="b">B</button></convey-segmented-control>
    <convey-navigation-bar id="nav" selected="a" aria-label="n"><button value="a">Home</button><button value="b">Find</button></convey-navigation-bar>`

  const get = (sys: HTMLElement, id: string) => sys.querySelector(`#${id}`) as HTMLElement

  it('Pill (no shape) is exactly the look before families existed', async () => {
    const sys = mount('', markup)
    await frame()
    expect(radius(part(get(sys, 'chip'), '.chip'))).toBe('999px')
    expect(radius(part(get(sys, 'chip'), '.remove'))).toBe('50%')
    expect(radius(part(get(sys, 'avatar'), '.circle'))).toBe('50%')
    expect(radius(part(get(sys, 'switch'), '.track'))).toBe('999px')
    expect(radius(part(get(sys, 'switch'), '.thumb'))).toBe('50%')
    expect(radius(part(get(sys, 'card'), '.surface'))).toBe('12px')
    expect(radius(part(get(sys, 'seg'), '.track'))).toBe('999px')
  })

  it('shape="pill" is the same as no shape', async () => {
    const sys = mount('shape="pill"', markup)
    await frame()
    expect(radius(part(get(sys, 'chip'), '.chip'))).toBe('999px')
    expect(radius(part(get(sys, 'card'), '.surface'))).toBe('12px')
  })

  it('rectangle squares every control and surface, including the chip remove target and nav pill', async () => {
    const sys = mount('shape="rectangle"', markup)
    await frame()
    for (const [id, sel] of [
      ['chip', '.chip'], ['chip', '.remove'], ['avatar', '.circle'], ['switch', '.track'], ['switch', '.thumb'],
      ['card', '.surface'], ['seg', '.track'], ['seg', '.indicator'], ['nav', '.pill'],
    ] as const) {
      expect(radius(part(get(sys, id), sel)), `${id} ${sel}`).toBe('0px')
    }
  })

  it('soft: controls and surfaces take 16px', async () => {
    const sys = mount('shape="soft"', markup)
    await frame()
    expect(radius(part(get(sys, 'chip'), '.chip'))).toBe('16px')
    expect(radius(part(get(sys, 'card'), '.surface'))).toBe('16px')
  })

  it('a custom family: controls and surfaces differ', async () => {
    const sys = mount('shape="large, none"', markup)
    await frame()
    expect(radius(part(get(sys, 'chip'), '.chip'))).toBe('16px')
    expect(radius(part(get(sys, 'card'), '.surface'))).toBe('0px')
  })

  it('a chamfered control clips with a polygon', async () => {
    const sys = mount('shape="cut-small, none"', markup)
    await frame()
    const clip = getComputedStyle(part(get(sys, 'chip'), '.chip')).clipPath
    expect(clip.startsWith('polygon(')).toBe(true)
    expect(radius(part(get(sys, 'chip'), '.chip'))).toBe('0px')
  })

  it('changing the family on the system takes effect in place', async () => {
    const sys = mount('', markup)
    await frame()
    const chip = part(get(sys, 'chip'), '.chip')
    expect(radius(chip)).toBe('999px')
    sys.setAttribute('shape', 'organic')
    expect(radius(chip)).not.toBe('999px')
    sys.removeAttribute('shape')
    expect(radius(chip)).toBe('999px')
  })
})

describe('the field draws the surface shape, as convey does', () => {
  const field = (sys: HTMLElement) => part(sys.querySelector('convey-field') as HTMLElement, '.surface')
  const markup = '<convey-field label="Name"></convey-field>'
  it.each([['', '28px'], ['shape="pill"', '28px'], ['shape="soft"', '16px'], ['shape="organic"', '35%'], ['shape="rectangle"', '0px']])(
    'family %s gives %s',
    async (attrs, expected) => {
      const sys = mount(attrs, markup)
      await frame()
      expect(radius(field(sys))).toBe(expected)
    },
  )
})

describe('palette and font reach the elements', () => {
  it('the reference colours with no override, and the override when set', async () => {
    const sys = mount('', '<convey-chip id="c" selected>x</convey-chip><convey-badge id="b" count="2"><span>y</span></convey-badge>')
    await frame()
    const chip = part(sys.querySelector('#c')!, '.chip')
    expect(getComputedStyle(chip).backgroundColor).toBe('rgb(74, 68, 88)') // #4A4458
    sys.setAttribute('palette', '{"secondaryContainer":"#112233","error":"#ff0000"}')
    expect(getComputedStyle(chip).backgroundColor).toBe('rgb(17, 34, 51)')
    expect(getComputedStyle(part(sys.querySelector('#b')!, '.badge')).backgroundColor).toBe('rgb(255, 0, 0)')
    sys.removeAttribute('palette')
    expect(getComputedStyle(chip).backgroundColor).toBe('rgb(74, 68, 88)')
  })

  it('a custom property set in CSS overrides a role too', async () => {
    const sys = mount('style="--convey-secondary-container: rgb(1, 2, 3)"', '<convey-chip id="c" selected>x</convey-chip>')
    await frame()
    expect(getComputedStyle(part(sys.querySelector('#c')!, '.chip')).backgroundColor).toBe('rgb(1, 2, 3)')
  })

  it('font-family reaches text in shadow trees; unset leaves the page typeface', async () => {
    const sys = mount('', '<convey-chip id="c">Draft</convey-chip>')
    await frame()
    const chip = part(sys.querySelector('#c')!, '.chip')
    const before = getComputedStyle(chip).fontFamily
    sys.setAttribute('font-family', 'Georgia, serif')
    expect(getComputedStyle(chip).fontFamily).toContain('Georgia')
    sys.removeAttribute('font-family')
    expect(getComputedStyle(chip).fontFamily).toBe(before)
  })
})

describe('chip outline sits on the visible chip, not the touch-target box', () => {
  const rect = (el: Element) => el.getBoundingClientRect()

  it('an interactive chip is 48px at least, the visible chip is inside and smaller', async () => {
    const sys = mount('', '<convey-chip id="c" clickable>Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    const target = part(host, '.target')
    const chip = part(host, '.chip')
    expect(rect(target).height).toBeGreaterThanOrEqual(48)
    expect(rect(target).width).toBeGreaterThanOrEqual(48)
    expect(rect(chip).height).toBe(32) // convey's ButtonSmall, not the 48 of the touch target
    expect(rect(chip).height).toBeLessThan(rect(target).height)
    // Centred in the box.
    const dy = rect(chip).top - rect(target).top - (rect(target).bottom - rect(chip).bottom)
    expect(Math.abs(dy)).toBeLessThanOrEqual(1)
  })

  it('the outline is painted on the chip: same box as the chip, not the target', async () => {
    const sys = mount('', '<convey-chip id="c" clickable outline-color="rgb(255, 0, 0)" outline-width="3px">Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    const target = part(host, '.target')
    const chip = part(host, '.chip')
    expect(getComputedStyle(chip).boxShadow).toContain('rgb(255, 0, 0)')
    expect(getComputedStyle(chip).boxShadow).toContain('inset')
    expect(getComputedStyle(chip).boxShadow).toContain('3px')
    expect(getComputedStyle(target).boxShadow).toBe('none')
    expect(getComputedStyle(target).borderTopWidth).toBe('0px')
    // The outline takes no room: the chip is as big with it as without.
    const withOutline = rect(chip)
    host.removeAttribute('outline-color')
    host.removeAttribute('outline-width')
    await frame()
    expect(rect(chip).width).toBe(withOutline.width)
    expect(rect(chip).height).toBe(withOutline.height)
    // And the box that carries it is strictly inside the touch target on both axes.
    expect(withOutline.height).toBeLessThan(rect(target).height)
  })

  it('the visible chip is inset from the touch-target box on both edges', async () => {
    const sys = mount('', '<convey-chip id="c" clickable outline-color="rgb(255, 0, 0)" outline-width="3px">Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    const target = rect(part(host, '.target'))
    const chip = rect(part(host, '.chip'))
    expect(chip.top).toBeGreaterThan(target.top + 1)
    expect(chip.bottom).toBeLessThan(target.bottom - 1)
  })

  it('a non-interactive chip keeps its content size (no touch-target floor)', async () => {
    const sys = mount('', '<convey-chip id="c">Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    expect(rect(part(host, '.target')).height).toBe(rect(part(host, '.chip')).height)
  })

  it('min-touch-target="none" sizes an interactive chip by its content', async () => {
    const sys = mount('', '<convey-chip id="c" clickable min-touch-target="none">Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    expect(rect(part(host, '.target')).height).toBe(rect(part(host, '.chip')).height)
  })

  it('a click in the touch-target margin, outside the visible chip, activates the chip', async () => {
    const sys = mount('', '<convey-chip id="c" clickable>Draft</convey-chip>')
    await frame()
    const host = sys.querySelector('#c')!
    let clicks = 0
    host.addEventListener('convey-click', () => clicks++)
    const target = rect(part(host, '.target'))
    const chip = rect(part(host, '.chip'))
    const y = (target.top + chip.top) / 2
    const el = document.elementFromPoint(chip.left + chip.width / 2, y)
    expect(el).toBe(host)
    ;(host.shadowRoot!.elementFromPoint(chip.left + chip.width / 2, y) as HTMLElement).click()
    expect(clicks).toBe(1)
  })
})
