import { describe, expect, it, vi } from 'vitest'
import '../src/reversal.js'
import { ConveyReversalState } from '../src/reversal.js'
import type { ConveyReversalElement } from '../src/reversal.js'

describe('ConveyReversalState', () => {
  it('starts with the given items and no pending item', () => {
    const state = new ConveyReversalState([1, 2, 3])
    expect(state.items).toEqual([1, 2, 3])
    expect(state.pending).toBeNull()
  })

  it('destroy() marks an item pending without removing it yet', () => {
    const state = new ConveyReversalState([1, 2, 3])
    state.destroy(2)
    expect(state.pending).toBe(2)
    expect(state.items).toEqual([1, 2, 3])
  })

  it('commit() removes the pending item', () => {
    const state = new ConveyReversalState([1, 2, 3])
    state.destroy(2)
    state.commit()
    expect(state.items).toEqual([1, 3])
    expect(state.pending).toBeNull()
  })

  it('restore() cancels the pending destruction', () => {
    const state = new ConveyReversalState([1, 2, 3])
    state.destroy(2)
    state.restore()
    expect(state.pending).toBeNull()
    expect(state.items).toEqual([1, 2, 3])
  })

  it('destroying a second item while one is pending commits the first immediately', () => {
    const state = new ConveyReversalState([1, 2, 3])
    state.destroy(1)
    state.destroy(2)
    expect(state.items).toEqual([2, 3]) // 1 was committed
    expect(state.pending).toBe(2)
  })

  it('commit() is a safe no-op when nothing is pending', () => {
    const state = new ConveyReversalState([1, 2])
    expect(() => state.commit()).not.toThrow()
    expect(state.items).toEqual([1, 2])
  })

  it('notifies subscribers on destroy/restore/commit, not on no-op calls', () => {
    const state = new ConveyReversalState([1])
    const listener = vi.fn()
    state.onChange(listener)

    state.commit() // no-op, nothing pending
    expect(listener).not.toHaveBeenCalled()

    state.destroy(1)
    expect(listener).toHaveBeenCalledTimes(1)

    state.restore()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('onChange returns an unsubscribe function', () => {
    const state = new ConveyReversalState([1])
    const listener = vi.fn()
    const unsubscribe = state.onChange(listener)
    unsubscribe()
    state.destroy(1)
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('convey-reversal', () => {
  it('shows content, not residue, when its item is not pending', () => {
    document.body.innerHTML = '<convey-reversal><div slot="content">Row</div></convey-reversal>'
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'

    const contentSlot = el.shadowRoot!.querySelector('slot[name="content"]') as HTMLElement
    const residue = el.shadowRoot!.querySelector('.residue') as HTMLElement
    expect(contentSlot.style.display).not.toBe('none')
    expect(residue.style.display).toBe('none')
  })

  it('shows residue, not content, when its item becomes pending', () => {
    document.body.innerHTML = '<convey-reversal><div slot="content">Row</div></convey-reversal>'
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'

    state.destroy('row-1')

    const contentSlot = el.shadowRoot!.querySelector('slot[name="content"]') as HTMLElement
    const residue = el.shadowRoot!.querySelector('.residue') as HTMLElement
    expect(contentSlot.style.display).toBe('none')
    expect(residue.style.display).not.toBe('none')
  })

  it('clicking the residue restores the item', () => {
    document.body.innerHTML = '<convey-reversal><div slot="content">Row</div></convey-reversal>'
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'
    state.destroy('row-1')

    ;(el.shadowRoot!.querySelector('.residue') as HTMLElement).click()
    expect(state.pending).toBeNull()
    expect(state.items).toEqual(['row-1'])
  })

  it('commits automatically once window-ms elapses', () => {
    vi.useFakeTimers()
    try {
      document.body.innerHTML = '<convey-reversal window-ms="1000"><div slot="content">Row</div></convey-reversal>'
      const el = document.querySelector('convey-reversal') as ConveyReversalElement
      const state = new ConveyReversalState(['row-1'])
      el.state = state
      el.item = 'row-1'
      state.destroy('row-1')

      vi.advanceTimersByTime(999)
      expect(state.items).toEqual(['row-1'])

      vi.advanceTimersByTime(2)
      expect(state.items).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a click while showing ordinary content does not restore anything', () => {
    document.body.innerHTML = '<convey-reversal><div slot="content">Row</div></convey-reversal>'
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'

    const restoreSpy = vi.spyOn(state, 'restore')
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(restoreSpy).not.toHaveBeenCalled()
  })
})

describe('convey-reversal accessibility and lifecycle', () => {
  function mount(attrs = '') {
    document.body.innerHTML = `<convey-reversal ${attrs}><div slot="content">Row</div></convey-reversal>`
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'
    const residue = el.shadowRoot!.querySelector('.residue') as HTMLElement
    const status = el.shadowRoot!.querySelector('.status') as HTMLElement
    return { el, state, residue, status }
  }
  const key = (target: Element, k: string) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true })
    target.dispatchEvent(e)
    return e
  }

  it('the residue is a keyboard-operable button', () => {
    const { state, residue } = mount()
    expect(residue.getAttribute('role')).toBe('button')
    expect(residue.getAttribute('tabindex')).toBe('0')
    state.destroy('row-1')
    key(residue, 'Enter')
    expect(state.pending).toBeNull()
    state.destroy('row-1')
    key(residue, ' ')
    expect(state.pending).toBeNull()
  })

  it('announces the removal through a polite status region, and clears it on restore', () => {
    const { state, status, residue } = mount('label="Message"')
    expect(status.getAttribute('role')).toBe('status')
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(status.textContent).toBe('')
    state.destroy('row-1')
    expect(status.textContent).toBe('Message removed. Undo available.')
    residue.click()
    expect(status.textContent).toBe('')
  })

  it('the default residue names what it undoes', () => {
    const { state, el } = mount('label="Message"')
    state.destroy('row-1')
    expect(el.shadowRoot!.querySelector('.what')!.textContent?.trim()).toBe('Message')
  })

  it('the window does not elapse while the residue holds focus, and restarts when focus leaves', () => {
    vi.useFakeTimers()
    try {
      const { state, residue } = mount('window-ms="1000"')
      state.destroy('row-1')
      residue.dispatchEvent(new FocusEvent('focusin'))
      vi.advanceTimersByTime(5000)
      expect(state.pending).toBe('row-1')
      residue.dispatchEvent(new FocusEvent('focusout'))
      vi.advanceTimersByTime(999)
      expect(state.pending).toBe('row-1')
      vi.advanceTimersByTime(2)
      expect(state.pending).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays subscribed across a move in the DOM (disconnect then reconnect)', () => {
    const { el, state } = mount()
    document.body.appendChild(document.createElement('div'))
    const holder = document.createElement('div')
    document.body.appendChild(holder)
    holder.appendChild(el) // moves: disconnectedCallback then connectedCallback
    state.destroy('row-1')
    const content = el.shadowRoot!.querySelector('slot[name="content"]') as HTMLElement
    expect(content.style.display).toBe('none')
  })

  it('does not react to state or run its commit timer once removed', () => {
    vi.useFakeTimers()
    try {
      const { el, state } = mount('window-ms="500"')
      el.remove()
      state.destroy('row-1')
      vi.advanceTimersByTime(2000)
      expect(state.pending).toBe('row-1') // no timer: the element was gone before the destroy
      const content = el.shadowRoot!.querySelector('slot[name="content"]') as HTMLElement
      expect(content.style.display).toBe('') // and it did not render the residue
    } finally {
      vi.useRealTimers()
    }
  })

  it('commits a pending destruction when it leaves the document, since no residue is left to undo it', async () => {
    const { el, state } = mount('window-ms="60000"')
    state.destroy('row-1')
    el.remove()
    expect(state.pending).toBe('row-1') // checked in a microtask, not synchronously
    await Promise.resolve()
    expect(state.pending).toBeNull()
    expect(state.items).toEqual([])
  })

  it('a move within the same run does not commit, and the window restarts', async () => {
    vi.useFakeTimers()
    try {
      const { el, state } = mount('window-ms="500"')
      state.destroy('row-1')
      const holder = document.createElement('div')
      document.body.appendChild(holder)
      holder.appendChild(el)
      await Promise.resolve()
      expect(state.pending).toBe('row-1')
      vi.advanceTimersByTime(501)
      expect(state.pending).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('a re-render that replaces it with another element for the same item does not commit', async () => {
    const { el, state } = mount()
    state.destroy('row-1')
    const next = document.createElement('convey-reversal') as ConveyReversalElement
    next.state = state
    next.item = 'row-1'
    el.replaceWith(next)
    await Promise.resolve()
    expect(state.pending).toBe('row-1')
    expect((next.shadowRoot!.querySelector('.residue') as HTMLElement).style.display).toBe('block')
  })

  it('moves focus from the content to the residue on destroy, and back to the content on restore', () => {
    document.body.innerHTML =
      '<convey-reversal><div slot="content">Row <button id="del">Delete</button></div></convey-reversal>'
    const el = document.querySelector('convey-reversal') as ConveyReversalElement
    const state = new ConveyReversalState(['row-1'])
    el.state = state
    el.item = 'row-1'
    const del = document.getElementById('del') as HTMLButtonElement
    const residue = el.shadowRoot!.querySelector('.residue') as HTMLElement

    del.focus()
    state.destroy('row-1')
    expect(el.shadowRoot!.activeElement).toBe(residue)

    state.restore()
    expect(document.activeElement).toBe(del)
  })

  it('does not take focus on destroy when focus was elsewhere', () => {
    const { el, state } = mount()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    state.destroy('row-1')
    expect(document.activeElement).toBe(outside)
    expect(el.shadowRoot!.activeElement).toBeNull()
  })

  it('returns focus to the host on restore when the content has nothing focusable', () => {
    const { el, state, residue } = mount()
    state.destroy('row-1')
    residue.focus()
    state.restore()
    expect(document.activeElement).toBe(el)
    expect(el.getAttribute('tabindex')).toBe('-1')
  })
})
