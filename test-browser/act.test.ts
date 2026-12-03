import { expect, it } from 'vitest'
// act.ts defines no element; importing it leaves <convey-offer> undefined until offer.js loads.
import { ConveyAct, ConveyActGate } from '../src/act.js'

// In a real engine: an act assigned to markup before <convey-offer> is defined still drives the
// offer once it upgrades (upgradeProperty), and a blocked act escorts focus to its gate's address.
it('an act set before upgrade blocks, escorts focus to livesAt, then invokes once satisfied', async () => {
  document.body.innerHTML = `
    <convey-system>
      <convey-gate-location identity="recipient-field"><input id="recipient" /></convey-gate-location>
      <convey-offer id="send"><span slot="invite">Send</span></convey-offer>
    </convey-system>`
  const input = document.getElementById('recipient') as HTMLInputElement
  const pending = document.getElementById('send') as HTMLElement & { act: unknown }
  pending.act = ConveyAct.send({
    id: 'invoice.send',
    subject: 'invoice.41',
    to: 'recipient',
    emphasis: 'primary',
    requires: [new ConveyActGate('recipient.chosen', 'recipient-field', () => input.value !== '')],
  })

  await import('../src/offer.js')
  await import('../src/system.js')
  await customElements.whenDefined('convey-system')
  await new Promise((resolve) => setTimeout(resolve, 0))

  const offer = document.getElementById('send')!
  expect(offer.getAttribute('resolved-weight')).toBe('primary')
  const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
  let invoked = 0
  offer.addEventListener('convey-invoke', () => invoked++)

  box.click()
  await new Promise((resolve) => setTimeout(resolve, 400))
  expect(invoked).toBe(0)
  expect(document.activeElement).toBe(input)

  input.value = 'Ada'
  box.click()
  expect(invoked).toBe(1)
})
