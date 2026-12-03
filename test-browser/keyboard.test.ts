import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import '../src/system.js'
import '../src/escort.js'
import '../src/offer.js'
import '../src/decoration.js'
import '../src/reversal.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/list-item.js'
import '../src/components/chip.js'
import '../src/components/segmented-control.js'
import { ConveyGate } from '../src/escort.js'
import { ConveyReversalState } from '../src/reversal.js'

// Real keys, real focus, real form submission. Each test names the old failure.

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

function mount(html: string): HTMLElement {
  document.body.innerHTML = html
  return document.body.firstElementChild as HTMLElement
}

function count(el: Element, type: string): () => number {
  let n = 0
  el.addEventListener(type, () => n++)
  return () => n
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('convey-switch', () => {
  it('is reachable by Tab, toggles on Space and Enter, and states its state', async () => {
    const sw = mount('<convey-switch auto aria-label="Alerts"></convey-switch>')
    await frame()
    expect(sw.getAttribute('role')).toBe('switch')
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await userEvent.tab()
    expect(document.activeElement).toBe(sw)
    await userEvent.keyboard(' ')
    expect(sw.hasAttribute('checked')).toBe(true)
    expect(sw.getAttribute('aria-checked')).toBe('true')
    await userEvent.keyboard('{Enter}')
    expect(sw.hasAttribute('checked')).toBe(false)
  })

  it('submits its value with a form only while checked, and a reset restores the initial state', async () => {
    const form = mount(
      '<form><convey-switch auto name="dark" value="yes" checked aria-label="Dark"></convey-switch><convey-switch auto name="beta" aria-label="Beta"></convey-switch></form>',
    ) as HTMLFormElement
    await frame()
    const [dark, beta] = [...form.querySelectorAll('convey-switch')] as HTMLElement[]
    expect(Object.fromEntries(new FormData(form))).toEqual({ dark: 'yes' })

    dark!.click()
    beta!.click()
    expect(Object.fromEntries(new FormData(form))).toEqual({ beta: 'on' })

    form.reset()
    expect(Object.fromEntries(new FormData(form))).toEqual({ dark: 'yes' })
    expect(dark!.hasAttribute('checked')).toBe(true)
    expect(beta!.hasAttribute('checked')).toBe(false)
  })

  it('a reset after the switch was moved restores its first state, not the one it was moved in', async () => {
    const form = mount(
      '<form><div id="a"><convey-switch auto name="dark" value="yes" checked aria-label="Dark"></convey-switch></div><div id="b"></div></form>',
    ) as HTMLFormElement
    await frame()
    const sw = form.querySelector('convey-switch') as HTMLElement
    sw.click()
    form.querySelector('#b')!.appendChild(sw)
    form.reset()
    expect(sw.hasAttribute('checked')).toBe(true)
    expect(Object.fromEntries(new FormData(form))).toEqual({ dark: 'yes' })
  })

  it('a disabled fieldset disables it: no toggle, out of the tab order', async () => {
    const form = mount(
      '<form><fieldset disabled><convey-switch auto name="dark" aria-label="Dark"></convey-switch></fieldset><button>after</button></form>',
    ) as HTMLFormElement
    await frame()
    const sw = form.querySelector('convey-switch') as HTMLElement
    const fieldset = form.querySelector('fieldset')!
    expect(sw.getAttribute('aria-disabled')).toBe('true')
    sw.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(sw.hasAttribute('checked')).toBe(false)
    await userEvent.tab()
    expect(document.activeElement).not.toBe(sw)

    fieldset.disabled = false
    expect(sw.getAttribute('aria-disabled')).toBe('false')
    sw.click()
    expect(sw.hasAttribute('checked')).toBe(true)
  })

  it('without auto it only reports the change and leaves the state to the caller', async () => {
    const sw = mount('<convey-switch aria-label="Alerts"></convey-switch>')
    await frame()
    const changes = count(sw, 'convey-change')
    await userEvent.tab()
    await userEvent.keyboard(' ')
    expect(changes()).toBe(1)
    expect(sw.hasAttribute('checked')).toBe(false)
  })
})

describe('keys typed inside a clickable surface belong to what they are typed into', () => {
  for (const [tag, inner] of [
    ['convey-card', '<input id="field" />'],
    ['convey-list-item', '<input slot="title" id="field" />'],
  ] as const) {
    it(`${tag}: spaces and Enter in a nested input are not swallowed, and fire no click`, async () => {
      const host = mount(`<${tag} clickable>${inner}</${tag}>`)
      await frame()
      const clicks = count(host, 'convey-click')
      const input = document.getElementById('field') as HTMLInputElement
      input.focus()
      await userEvent.keyboard('a b{Enter}c')
      // The old handler preventDefault()ed the space, so this read "ab".
      expect(input.value).toBe('a bc')
      expect(clicks()).toBe(0)
    })

    it(`${tag}: Enter and Space on the surface itself activate once each`, async () => {
      const host = mount(`<${tag} clickable><span>body</span></${tag}>`)
      await frame()
      const clicks = count(host, 'convey-click')
      await userEvent.tab()
      expect(host.shadowRoot!.activeElement?.getAttribute('role')).toBe('button')
      await userEvent.keyboard('{Enter}')
      await userEvent.keyboard(' ')
      expect(clicks()).toBe(2)
    })
  }

  it('convey-chip: Enter and Space on the remove button remove, and do not also click the chip', async () => {
    const chip = mount('<convey-chip clickable removable>Tag</convey-chip>')
    await frame()
    const clicks = count(chip, 'convey-click')
    const removes = count(chip, 'convey-remove')
    const remove = chip.shadowRoot!.querySelector('.remove') as HTMLElement
    remove.focus()
    await userEvent.keyboard('{Enter}')
    expect(removes()).toBe(1)
    await userEvent.keyboard(' ')
    expect(removes()).toBe(2)
    expect(clicks()).toBe(0)
  })

  it('convey-chip: Delete on the focused chip removes it, and a slotted input keeps its Backspace', async () => {
    const chip = mount('<convey-chip clickable removable><input id="field" value="abc" /></convey-chip>')
    await frame()
    const removes = count(chip, 'convey-remove')
    const input = document.getElementById('field') as HTMLInputElement
    input.focus()
    input.setSelectionRange(3, 3)
    await userEvent.keyboard('{Backspace}')
    expect(input.value).toBe('ab')
    expect(removes()).toBe(0)

    ;(chip.shadowRoot!.querySelector('.chip') as HTMLElement).focus()
    await userEvent.keyboard('{Delete}')
    expect(removes()).toBe(1)
  })
})

describe('convey-segmented-control', () => {
  it('is a radiogroup with a roving tab stop and arrow-key selection', async () => {
    const group = mount(
      '<convey-segmented-control selected="b" aria-label="View"><button value="a">A</button><button value="b">B</button><button value="c">C</button></convey-segmented-control>',
    )
    await frame()
    const buttons = [...group.querySelectorAll('button')]
    expect(group.getAttribute('role')).toBe('radiogroup')
    expect(buttons.map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(buttons.map((b) => b.tabIndex)).toEqual([-1, 0, -1])

    const picked: string[] = []
    group.addEventListener('convey-select', (e) => picked.push((e as CustomEvent<{ value: string }>).detail.value))
    await userEvent.tab()
    expect(document.activeElement).toBe(buttons[1])
    await userEvent.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(buttons[2])
    await userEvent.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(buttons[0])
    await userEvent.keyboard('{End}')
    expect(picked).toEqual(['c', 'a', 'c'])
  })
})

describe('convey-reversal residue', () => {
  function setup(windowMs: number) {
    const state = new ConveyReversalState<string>(['a'])
    const el = mount(
      `<convey-reversal window-ms="${windowMs}" label="Message"><div slot="content">row a</div></convey-reversal>`,
    ) as HTMLElement & { item: unknown; state: unknown }
    el.item = 'a'
    el.state = state
    return { el, state }
  }

  it('is announced, reachable by Tab, and restored with Enter', async () => {
    const { el, state } = setup(5000)
    await frame()
    state.destroy('a')
    await frame()
    expect(el.shadowRoot!.querySelector('.status')!.textContent).toContain('Message removed')
    await userEvent.tab()
    expect((el.shadowRoot!.activeElement as HTMLElement).getAttribute('role')).toBe('button')
    await userEvent.keyboard('{Enter}')
    expect(state.pending).toBeNull()
    expect(state.items).toEqual(['a'])
  })

  it('does not commit while the residue holds focus, and does when focus leaves', async () => {
    const { el, state } = setup(150)
    await frame()
    state.destroy('a')
    await frame()
    await userEvent.tab()
    expect(el.shadowRoot!.activeElement).not.toBeNull()
    await sleep(400)
    // The old timer ran regardless of focus and committed after 150ms.
    expect(state.pending).toBe('a')
    ;(document.activeElement as HTMLElement).blur()
    await sleep(400)
    expect(state.pending).toBeNull()
    expect(state.items).toEqual([])
  })
})

describe('convey-offer', () => {
  it('is a named, focusable button that Enter and Space invoke, and it says when it is busy', async () => {
    const offer = mount('<convey-offer purpose="Send message"><span slot="invite">Send</span></convey-offer>')
    await frame()
    const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
    expect(box.getAttribute('role')).toBe('button')
    expect(box.getAttribute('aria-label')).toBe('Send message')
    const invokes = count(offer, 'convey-invoke')
    await userEvent.tab()
    expect(offer.shadowRoot!.activeElement).toBe(box)
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    expect(invokes()).toBe(2)

    offer.setAttribute('phase', 'progress')
    expect(box.getAttribute('aria-busy')).toBe('true')
    expect(box.getAttribute('aria-disabled')).toBe('true')
    offer.setAttribute('interruptible', '')
    expect(box.getAttribute('aria-disabled')).toBe('false')
  })
})

describe('convey-act-text', () => {
  it('is a button named by its text that Enter and Space activate', async () => {
    const act = mount('<convey-act-text text="terms of service"></convey-act-text>')
    await frame()
    const clicks = count(act, 'convey-click')
    const marker = act.shadowRoot!.querySelector('.marker') as HTMLElement
    expect(marker.getAttribute('role')).toBe('button')
    expect(marker.getAttribute('aria-label')).toBe('terms of service')
    await userEvent.tab()
    expect(act.shadowRoot!.activeElement).toBe(marker)
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    expect(clicks()).toBe(2)
  })
})

describe('convey-escorted blocks the act, not only the click', () => {
  function form() {
    const root = mount(`
      <convey-system>
        <form id="f">
          <convey-gate-location identity="email"><input id="email" name="email" /></convey-gate-location>
          <input id="other" name="other" />
          <convey-escorted id="esc"><button type="submit" id="go">Send</button></convey-escorted>
        </form>
      </convey-system>`)
    const f = root.querySelector('form') as HTMLFormElement
    let submits = 0
    f.addEventListener('submit', (e) => {
      e.preventDefault()
      submits++
    })
    const email = root.querySelector('#email') as HTMLInputElement
    ;(root.querySelector('#esc') as HTMLElement & { gate: ConveyGate }).gate = new ConveyGate('email', () => email.value !== '')
    return { f, email, other: root.querySelector('#other') as HTMLInputElement, submits: () => submits }
  }

  it('Enter in a field (implicit submission) does not submit while the gate is unmet, then escorts to the field', async () => {
    await customElements.whenDefined('convey-system')
    const { email, other, submits } = form()
    await frame()
    other.focus()
    await userEvent.keyboard('{Enter}')
    await sleep(500)
    expect(submits()).toBe(0)
    expect(document.activeElement).toBe(email)

    await userEvent.keyboard('me@example.com')
    other.focus()
    await userEvent.keyboard('{Enter}')
    expect(submits()).toBe(1)
  })

  it('a programmatic click of the control is blocked the same way', async () => {
    await customElements.whenDefined('convey-system')
    const { f, submits } = form()
    await frame()
    ;(f.querySelector('#go') as HTMLButtonElement).click()
    expect(submits()).toBe(0)
  })
})
