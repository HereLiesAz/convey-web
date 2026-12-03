import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/switch.js'
import '../src/components/chip.js'
import '../src/components/segmented-control.js'
import '../src/components/navigation-bar.js'
import '../src/components/badge.js'
import '../src/components/card.js'
import '../src/components/list-item.js'
import '../src/components/avatar.js'
import '../src/components/top-bar.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

afterEach(() => {
  document.body.innerHTML = ''
  ConveyMotionPolicy.clear('test')
  vi.restoreAllMocks()
})

function key(target: Element, k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true })
  target.dispatchEvent(e)
  return e
}

function collectErrors(): { errors: unknown[]; stop: () => void } {
  const errors: unknown[] = []
  const on = (e: ErrorEvent) => {
    errors.push(e.error)
    e.preventDefault()
  }
  window.addEventListener('error', on)
  return { errors, stop: () => window.removeEventListener('error', on) }
}

describe('convey-switch', () => {
  function mount(attrs = '', inner = '') {
    document.body.innerHTML = `<convey-switch ${attrs}>${inner}</convey-switch>`
    return document.querySelector('convey-switch') as HTMLElement & { checked: boolean; value: string }
  }

  it('is the control: a focusable role=switch with aria-checked following state', () => {
    const el = mount('aria-label="Notifications"')
    expect(el.getAttribute('role')).toBe('switch')
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(el.getAttribute('aria-checked')).toBe('false')
    el.setAttribute('checked', '')
    expect(el.getAttribute('aria-checked')).toBe('true')
  })

  it('checked is a settable property that writes the attribute', () => {
    const el = mount()
    el.checked = true
    expect(el.hasAttribute('checked')).toBe(true)
    expect(el.getAttribute('aria-checked')).toBe('true')
    el.checked = false
    expect(el.hasAttribute('checked')).toBe(false)
  })

  it('Space and Enter on the host toggle it (it is reachable and operable by keyboard)', () => {
    const el = mount()
    const seen: boolean[] = []
    el.addEventListener('convey-change', (e) => seen.push((e as CustomEvent).detail.checked))
    expect(key(el, ' ').defaultPrevented).toBe(true)
    key(el, 'Enter')
    key(el, 'a')
    expect(seen).toEqual([true, true]) // controlled: not self-mutating, so both report "on"
  })

  it('does not change its own checked state by default (controlled)', () => {
    const el = mount()
    el.click()
    expect(el.checked).toBe(false)
  })

  it('auto toggles itself and fires native input and change', () => {
    const el = mount('auto')
    const events: string[] = []
    el.addEventListener('input', () => events.push('input'))
    el.addEventListener('change', () => events.push('change'))
    el.click()
    expect(el.checked).toBe(true)
    expect(events).toEqual(['input', 'change'])
  })

  it('disabled: not focusable, aria-disabled, and neither click nor keys toggle', () => {
    const el = mount('disabled')
    const spy = vi.fn()
    el.addEventListener('convey-change', spy)
    expect(el.hasAttribute('tabindex')).toBe(false)
    expect(el.getAttribute('aria-disabled')).toBe('true')
    el.click()
    key(el, ' ')
    expect(spy).not.toHaveBeenCalled()
    el.removeAttribute('disabled')
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(el.getAttribute('aria-disabled')).toBe('false')
  })

  it('a keystroke from slotted content (e.g. a link inside the label) does not toggle it', () => {
    const el = mount('', '<a href="#x">terms</a>')
    const spy = vi.fn()
    el.addEventListener('convey-change', spy)
    key(el.querySelector('a')!, 'Enter')
    expect(spy).not.toHaveBeenCalled()
  })

  it('thumb travel is calc(track width - track height), so it is exact in any unit', () => {
    const el = mount('checked track-width="4rem" track-height="2rem" thumb-size="1.5rem"')
    const thumb = el.shadowRoot!.querySelector('.thumb') as HTMLElement
    // parseFloat('4rem') * ... would have produced NaNpx / a px value in the wrong unit.
    expect(thumb.style.transform).toMatch(/^translateX\(calc\((4rem - 2rem|2rem)\)\)$/)
  })

  it('unchecked thumb rests at zero travel', () => {
    const el = mount('')
    const thumb = el.shadowRoot!.querySelector('.thumb') as HTMLElement
    expect(thumb.style.transform).toBe('translateX(0px)')
  })

  it('formResetCallback restores the initial checked state', () => {
    const el = mount('checked') as unknown as { formResetCallback(): void; checked: boolean }
    el.checked = false
    el.formResetCallback()
    expect(el.checked).toBe(true)
  })

  it('formResetCallback restores the state from the first connection, not from a later move', () => {
    const el = mount('checked') as unknown as HTMLElement & { formResetCallback(): void; checked: boolean }
    el.checked = false
    const holder = document.createElement('div')
    document.body.appendChild(holder)
    holder.appendChild(el) // a move reconnects it while unchecked
    el.formResetCallback()
    expect(el.checked).toBe(true)
  })

  it('formDisabledCallback disables it like its own disabled attribute, and re-enables it', () => {
    const el = mount('auto') as unknown as HTMLElement & { formDisabledCallback(d: boolean): void; checked: boolean }
    el.formDisabledCallback(true)
    expect(el.getAttribute('aria-disabled')).toBe('true')
    expect(el.hasAttribute('tabindex')).toBe(false)
    el.click()
    expect(el.checked).toBe(false)
    el.formDisabledCallback(false)
    expect(el.getAttribute('aria-disabled')).toBe('false')
    expect(el.getAttribute('tabindex')).toBe('0')
    el.click()
    expect(el.checked).toBe(true)
  })

  it('formStateRestoreCallback restores from the saved state', () => {
    const el = mount('') as unknown as { formStateRestoreCallback(s: unknown): void; checked: boolean }
    el.formStateRestoreCallback('checked')
    expect(el.checked).toBe(true)
    el.formStateRestoreCallback('unchecked')
    expect(el.checked).toBe(false)
  })

  it('is declared form-associated', async () => {
    const { ConveySwitchElement } = await import('../src/components/switch.js')
    expect(ConveySwitchElement.formAssociated).toBe(true)
  })
})

describe('convey-chip', () => {
  function mount(attrs: string, inner = 'Draft') {
    document.body.innerHTML = `<convey-chip ${attrs}>${inner}</convey-chip>`
    const el = document.querySelector('convey-chip') as HTMLElement
    return { el, chip: el.shadowRoot!.querySelector('.chip') as HTMLElement }
  }

  it('clickable exposes role=button, a tab stop and aria-pressed following selected', () => {
    const { el, chip } = mount('clickable')
    expect(chip.getAttribute('role')).toBe('button')
    expect(chip.getAttribute('tabindex')).toBe('0')
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    el.setAttribute('selected', '')
    expect(chip.getAttribute('aria-pressed')).toBe('true')
  })

  it('clickable and removable are live: toggling them after connect takes effect', () => {
    const { el, chip } = mount('')
    expect(chip.hasAttribute('role')).toBe(false)
    el.setAttribute('clickable', '')
    expect(chip.getAttribute('role')).toBe('button')
    el.removeAttribute('clickable')
    expect(chip.hasAttribute('role')).toBe(false)
    expect(el.shadowRoot!.querySelector('.remove')).toBeNull()
    el.setAttribute('removable', '')
    expect(el.shadowRoot!.querySelector('.remove')).not.toBeNull()
    el.removeAttribute('removable')
    expect(el.shadowRoot!.querySelector('.remove')).toBeNull()
  })

  it('Enter and Space on the chip itself activate it', () => {
    const { el, chip } = mount('clickable')
    const spy = vi.fn()
    el.addEventListener('convey-click', spy)
    key(chip, 'Enter')
    key(chip, ' ')
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('a keystroke from the remove button does not also activate the chip, and does not get swallowed', () => {
    const { el } = mount('clickable removable')
    const click = vi.fn()
    el.addEventListener('convey-click', click)
    const remove = el.shadowRoot!.querySelector('.remove') as HTMLElement
    const e = key(remove, 'Enter')
    expect(click).not.toHaveBeenCalled()
    expect(e.defaultPrevented).toBe(false) // the button keeps its native Enter-to-click
  })

  it('clicking the remove button removes without activating the chip', () => {
    const { el } = mount('clickable removable')
    const click = vi.fn()
    const remove = vi.fn()
    el.addEventListener('convey-click', click)
    el.addEventListener('convey-remove', remove)
    ;(el.shadowRoot!.querySelector('.remove') as HTMLElement).click()
    expect(remove).toHaveBeenCalledOnce()
    expect(click).not.toHaveBeenCalled()
  })

  it('Delete and Backspace on a focused removable chip remove it', () => {
    const { el, chip } = mount('clickable removable')
    const remove = vi.fn()
    el.addEventListener('convey-remove', remove)
    key(chip, 'Delete')
    key(chip, 'Backspace')
    expect(remove).toHaveBeenCalledTimes(2)
  })

  it('names the remove button after the chip', () => {
    const { el } = mount('removable', 'Draft')
    expect((el.shadowRoot!.querySelector('.remove') as HTMLElement).getAttribute('aria-label')).toBe('Remove Draft')
  })

  it('adding listeners once: toggling removable repeatedly never multiplies convey-remove', () => {
    const { el } = mount('removable')
    el.removeAttribute('removable')
    el.setAttribute('removable', '')
    el.removeAttribute('removable')
    el.setAttribute('removable', '')
    const remove = vi.fn()
    el.addEventListener('convey-remove', remove)
    ;(el.shadowRoot!.querySelector('.remove') as HTMLElement).click()
    expect(remove).toHaveBeenCalledOnce()
  })

  it('a click on a non-clickable chip does nothing', () => {
    const { el, chip } = mount('')
    const spy = vi.fn()
    el.addEventListener('convey-click', spy)
    chip.click()
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('convey-segmented-control', () => {
  function mount(selected = 'b') {
    document.body.innerHTML = `<convey-segmented-control selected="${selected}" aria-label="View">
      <button value="a">A</button><button value="b">B</button><button value="c">C</button>
    </convey-segmented-control>`
    const el = document.querySelector('convey-segmented-control') as HTMLElement
    return { el, seg: [...el.querySelectorAll('button')] as HTMLButtonElement[] }
  }

  it('is a radiogroup of radios with a roving tab stop on the selected one', () => {
    const { el, seg } = mount('b')
    expect(el.getAttribute('role')).toBe('radiogroup')
    expect(seg.map((s) => s.getAttribute('role'))).toEqual(['radio', 'radio', 'radio'])
    expect(seg.map((s) => s.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(seg.map((s) => s.getAttribute('tabindex'))).toEqual(['-1', '0', '-1'])
  })

  it('follows a change of selected', () => {
    const { el, seg } = mount('a')
    el.setAttribute('selected', 'c')
    expect(seg.map((s) => s.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true'])
    expect(seg.map((s) => s.getAttribute('tabindex'))).toEqual(['-1', '-1', '0'])
  })

  it('arrow keys move focus and report the neighbour, wrapping at the ends', () => {
    const { el, seg } = mount('a')
    const values: string[] = []
    el.addEventListener('convey-select', (e) => values.push((e as CustomEvent).detail.value))
    seg[0]!.focus()
    key(seg[0]!, 'ArrowRight')
    expect(document.activeElement).toBe(seg[1])
    key(seg[0]!, 'ArrowLeft') // from first: wraps to last
    key(seg[2]!, 'ArrowRight') // from last: wraps to first
    key(seg[1]!, 'End')
    key(seg[1]!, 'Home')
    expect(values).toEqual(['b', 'c', 'a', 'c', 'a'])
  })

  it('an unrelated key is left alone', () => {
    const { seg } = mount('a')
    expect(key(seg[0]!, 'x').defaultPrevented).toBe(false)
  })
})

describe('convey-navigation-bar', () => {
  it('is a navigation landmark and marks only the selected destination aria-current=page', () => {
    document.body.innerHTML = `<convey-navigation-bar selected="b" aria-label="Main">
      <button value="a">A</button><button value="b">B</button><button value="c">C</button>
    </convey-navigation-bar>`
    const el = document.querySelector('convey-navigation-bar') as HTMLElement
    const dest = [...el.querySelectorAll('button')]
    expect(el.getAttribute('role')).toBe('navigation')
    expect(dest.map((d) => d.getAttribute('aria-current'))).toEqual([null, 'page', null])
    el.setAttribute('selected', 'c')
    expect(dest.map((d) => d.getAttribute('aria-current'))).toEqual([null, null, 'page'])
  })
})

describe('convey-badge', () => {
  function mount(attrs: string) {
    document.body.innerHTML = `<convey-badge ${attrs}><button>Bell</button></convey-badge>`
    const el = document.querySelector('convey-badge') as HTMLElement
    const root = el.shadowRoot!
    return {
      el,
      badge: root.querySelector('.badge') as HTMLElement,
      status: root.querySelector('.status') as HTMLElement,
    }
  }

  function installAnimate(el: HTMLElement) {
    const calls: Keyframe[][] = []
    ;(el as unknown as { animate: unknown }).animate = (kf: Keyframe[]) => {
      calls.push(kf)
      return { addEventListener() {}, cancel() {}, commitStyles() {} }
    }
    return calls
  }

  it('hides the drawn badge from assistive technology and speaks through a polite status', () => {
    const { badge, status } = mount('count="3"')
    expect(badge.getAttribute('aria-hidden')).toBe('true')
    expect(status.getAttribute('role')).toBe('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('3 notifications')
  })

  it('says what is counted, and a bare dot reads as New', () => {
    expect(mount('count="2" label="messages"').status.textContent).toBe('2 messages')
    expect(mount('').status.textContent).toBe('New')
  })

  it('announces the capped value and goes silent when hidden', () => {
    const { el, status } = mount('count="150" max-count="99"')
    expect(status.textContent).toBe('99+ notifications')
    el.setAttribute('count', '0')
    expect(status.textContent).toBe('')
  })

  it('bounces only for a genuine change of a visible count', () => {
    const { el, badge } = mount('count="3"')
    const calls = installAnimate(badge)
    el.setAttribute('count', '3') // same value re-set: no event
    expect(calls).toHaveLength(0)
    el.setAttribute('count', '4')
    expect(calls).toHaveLength(1)
    expect(calls[0]!.map((k) => k.transform)).toEqual([
      'translate(50%, -50%) scale(1)',
      'translate(50%, -50%) scale(1.25)',
      'translate(50%, -50%) scale(1)',
    ])
  })

  it('an unrelated attribute change (colour) does not bounce', () => {
    const { el, badge } = mount('count="3"')
    const calls = installAnimate(badge)
    el.setAttribute('color', 'red')
    expect(calls).toHaveLength(0)
  })

  it('does not bounce for the first render or for going from hidden to visible', () => {
    const { el, badge } = mount('count="0"')
    const calls = installAnimate(badge)
    el.setAttribute('count', '5')
    expect(JSON.stringify(calls)).not.toContain('1.25') // appearing is a scale-in, not the bounce
    expect(badge.style.transform).toBe('translate(50%, -50%) scale(1)')
  })

  it('reaching zero hides it (scale 0) with the count text cleared', () => {
    const { el, badge } = mount('count="3"')
    el.setAttribute('count', '0')
    expect(badge.style.transform).toBe('translate(50%, -50%) scale(0)')
  })
})

describe('keyboard handling on card and list-item leaves nested controls alone', () => {
  it('card: Enter on the surface activates; Enter or typing from a nested field does not', () => {
    document.body.innerHTML = '<convey-card clickable><input id="f" /><button id="b">x</button></convey-card>'
    const el = document.querySelector('convey-card') as HTMLElement
    const surface = el.shadowRoot!.querySelector('.surface') as HTMLElement
    const spy = vi.fn()
    el.addEventListener('convey-click', spy)
    key(surface, 'Enter')
    expect(spy).toHaveBeenCalledOnce()
    const typing = key(document.getElementById('f')!, ' ')
    const enter = key(document.getElementById('b')!, 'Enter')
    expect(spy).toHaveBeenCalledOnce()
    expect(typing.defaultPrevented).toBe(false) // a space typed into the field is not swallowed
    expect(enter.defaultPrevented).toBe(false)
  })

  it('list-item: same contract', () => {
    document.body.innerHTML = '<convey-list-item clickable><input slot="trailing" id="f" /></convey-list-item>'
    const el = document.querySelector('convey-list-item') as HTMLElement
    const row = el.shadowRoot!.querySelector('.row') as HTMLElement
    const spy = vi.fn()
    el.addEventListener('convey-click', spy)
    key(row, ' ')
    expect(spy).toHaveBeenCalledOnce()
    const typed = key(document.getElementById('f')!, ' ')
    expect(spy).toHaveBeenCalledOnce()
    expect(typed.defaultPrevented).toBe(false)
  })

  it('clickable is live on card and list-item', () => {
    document.body.innerHTML = '<convey-card></convey-card><convey-list-item></convey-list-item>'
    for (const tag of ['convey-card', 'convey-list-item']) {
      const el = document.querySelector(tag) as HTMLElement
      const inner = el.shadowRoot!.querySelector('.surface, .row') as HTMLElement
      expect(inner.getAttribute('role')).toBeNull()
      el.setAttribute('clickable', '')
      expect(inner.getAttribute('role')).toBe('button')
      expect(inner.getAttribute('tabindex')).toBe('0')
      el.removeAttribute('clickable')
      expect(inner.getAttribute('role')).toBeNull()
    }
  })
})

describe('weight attribute on card / list-item / top-bar', () => {
  it('removing the weight attribute returns to the default secondary instead of keeping the old level', () => {
    document.body.innerHTML = '<convey-system><convey-card weight="heroic"></convey-card></convey-system>'
    const system = document.querySelector('convey-system') as HTMLElement & { weightRegistry: { declaredWeight(id: unknown): string | undefined } }
    const card = document.querySelector('convey-card') as HTMLElement
    expect(system.weightRegistry.declaredWeight(card)).toBe('heroic')
    card.removeAttribute('weight')
    expect(system.weightRegistry.declaredWeight(card)).toBe('secondary')
  })

  it('an invalid weight is reported rather than silently defaulting', () => {
    const { errors, stop } = collectErrors()
    document.body.innerHTML = '<convey-system><convey-list-item weight="huge"></convey-list-item></convey-system>'
    stop()
    expect(errors).toHaveLength(1)
    expect(String((errors[0] as Error).message)).toContain('huge')
  })
})

describe('convey-avatar', () => {
  it('is an image named by the name attribute, with the initials hidden from assistive technology', () => {
    document.body.innerHTML = '<convey-avatar name="Ada Lovelace"></convey-avatar>'
    const el = document.querySelector('convey-avatar') as HTMLElement
    expect(el.getAttribute('role')).toBe('img')
    expect(el.getAttribute('aria-label')).toBe('Ada Lovelace')
    const initials = el.shadowRoot!.querySelector('[aria-hidden="true"]')
    expect(initials?.textContent).toBe('AL')
  })

  it('font size scales from the size attribute with calc, so non-px sizes work', () => {
    document.body.innerHTML = '<convey-avatar name="Ada" size="3rem"></convey-avatar>'
    const el = document.querySelector('convey-avatar') as HTMLElement
    const initials = el.shadowRoot!.querySelector('[aria-hidden="true"]') as HTMLElement
    // 40% of the diameter in the diameter's own unit (parseFloat(size) * 0.4 + 'px' broke on rem).
    expect(initials.style.fontSize).toMatch(/calc\(3rem \* 0\.4\)|1\.2rem/)
  })
})
