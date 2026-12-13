import { beforeAll, describe, expect, it } from 'vitest'
import '../src/components/expressive-offer.js'
import '../src/system.js'
import { ConveyExpressiveShape } from '../src/tokens/expressive-shape.js'
import type { ConveyExpressiveOfferElement } from '../src/components/expressive-offer.js'

beforeAll(async () => {
  await ConveyExpressiveShape.ensureLoaded()
})

async function flush(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}

function offerHtml(phase = 'invite'): string {
  return `
    <convey-expressive-offer phase="${phase}">
      <span slot="invite">Go</span>
      <span slot="progress">...</span>
      <span slot="success">✓</span>
    </convey-expressive-offer>
  `
}

describe('convey-expressive-offer', () => {
  it('applies the rest shape at invite', async () => {
    document.body.innerHTML = offerHtml('invite')
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    expect(el.shape.clipPath).toMatch(/circle/)
  })

  it('applies the busy shape at progress', async () => {
    document.body.innerHTML = offerHtml('progress')
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    expect(el.shape.clipPath).toMatch(/cookie9Sided/)
  })

  it('applies the resolved shape at success', async () => {
    document.body.innerHTML = offerHtml('success')
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    expect(el.shape.clipPath).toMatch(/heart/)
  })

  it('respects custom shape name attributes', async () => {
    document.body.innerHTML = `
      <convey-expressive-offer phase="progress" rest-shape="pill" busy-shape="burst" resolved-shape="gem">
        <span slot="invite">Go</span>
      </convey-expressive-offer>
    `
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    expect(el.shape.clipPath).toMatch(/burst/)
  })

  it('still dispatches convey-invoke when clicked at invite', async () => {
    document.body.innerHTML = offerHtml('invite')
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    let fired = false
    el.addEventListener('convey-invoke', () => (fired = true))
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(fired).toBe(true)
  })
})

describe('convey-expressive-offer colours', () => {
  it('paints the weight\'s container colours by default, so the shape swap is visible', async () => {
    const { ConveyColorVar, containerFor, contentFor } = await import('../src/tokens/color.js')
    document.body.innerHTML = offerHtml('invite').replace('<convey-expressive-offer ', '<convey-expressive-offer weight="primary" ')
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    const box = el.shadowRoot!.querySelector('.box') as HTMLElement
    const probe = document.createElement('div')
    probe.style.backgroundColor = containerFor('primary', ConveyColorVar)
    probe.style.color = contentFor('primary', ConveyColorVar)
    expect(box.style.backgroundColor).toBe(probe.style.backgroundColor)
    expect(box.style.color).toBe(probe.style.color)
  })

  it('an explicit target-color wins over the weight default', async () => {
    document.body.innerHTML = '<convey-expressive-offer target-color="rgb(1, 2, 3)"><span slot="invite">Go</span></convey-expressive-offer>'
    const el = document.querySelector('convey-expressive-offer') as ConveyExpressiveOfferElement
    await flush()
    expect((el.shadowRoot!.querySelector('.box') as HTMLElement).style.backgroundColor).toBe('rgb(1, 2, 3)')
  })

  it('a plain <convey-offer> paints nothing it was not told to', async () => {
    await import('../src/offer.js')
    document.body.innerHTML = '<convey-offer><span slot="invite">Go</span></convey-offer>'
    const el = document.querySelector('convey-offer') as HTMLElement
    expect((el.shadowRoot!.querySelector('.box') as HTMLElement).style.backgroundColor).toBe('')
  })
})
