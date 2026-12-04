import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/understudy.js'
import {
  ConveyUnderstudyJobs,
  UNDERSTUDY_GHOST_PX,
  growFrom,
  understudyReading,
  type ConveyUnderstudyElement,
} from '../src/understudy.js'
import type { ConveySystemElement } from '../src/system.js'

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

function mount(items = '', attrs = 'label="note"'): { el: ConveyUnderstudyElement; example: HTMLElement } {
  document.body.innerHTML = `
    <convey-system>
      <convey-understudy ${attrs}>
        <article data-understudy style="opacity: 0.9">
          <h3>Groceries</h3>
          <button data-understudy-step="swipe to archive">Archive</button>
        </article>
        ${items}
      </convey-understudy>
    </convey-system>`
  return {
    el: document.querySelector('convey-understudy') as ConveyUnderstudyElement,
    example: document.querySelector('[data-understudy]') as HTMLElement,
  }
}

const statusOf = (el: ConveyUnderstudyElement) =>
  el.shadowRoot!.querySelector('.status')!.lastElementChild?.textContent ?? ''
const ghostOf = (el: ConveyUnderstudyElement) => el.shadowRoot!.querySelector('.ghost') as HTMLButtonElement

function addItem(el: ConveyUnderstudyElement, id = 'n1'): void {
  const item = document.createElement('article')
  item.dataset.id = id
  item.textContent = 'Letter to Ada'
  el.append(item)
}

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('pure parts', () => {
  it('growFrom maps the destination box onto the origin box', () => {
    expect(growFrom({ left: 10, top: 20, width: 40, height: 20 }, { left: 0, top: 100, width: 200, height: 80 })).toBe(
      'translate(10px, -80px) scale(0.2, 0.25)',
    )
  })

  it('reads an example and its steps as sentences', () => {
    expect(understudyReading('note', '  Groceries\n  Archive ', ['swipe to archive', ' press to open '])).toBe(
      'Example note: Groceries Archive. Swipe to archive. Press to open',
    )
    expect(understudyReading('item', '', [])).toBe('Example item')
  })
})

describe('<convey-understudy>', () => {
  it('performs once in an empty collection, reads itself out, and rests marked as an example', async () => {
    const { el, example } = mount()
    await flush()
    expect(el.state).toBe('resting')
    expect(el.getAttribute('state')).toBe('resting')
    expect(example.hasAttribute('inert')).toBe(true)
    expect(example.style.opacity).toBe('0.55')
    expect(example.style.outline.toLowerCase()).toBe('1px dashed currentcolor')
    expect(statusOf(el)).toBe('Example note: Groceries Archive. Swipe to archive')
  })

  it('leaves as a Ghost on the first create, comes back when pressed, and goes when the window passes', async () => {
    vi.useFakeTimers()
    const { el, example } = mount('', 'label="note" window-ms="5000"')
    await flush()
    addItem(el)
    await flush()
    expect(el.state).toBe('ghost')
    expect(example.style.height).toBe(`${UNDERSTUDY_GHOST_PX}px`)
    expect(ghostOf(el).getAttribute('aria-label')).toBe('Example note removed. Press to bring it back')
    expect(statusOf(el)).toBe('Example note removed')

    ghostOf(el).click()
    expect(el.state).toBe('resting')
    expect(example.style.height).toBe('')
    expect(statusOf(el)).toBe('Example note back')

    // Still items: the next create sends it off again.
    addItem(el, 'n2')
    await flush()
    expect(el.state).toBe('ghost')
    const dismissed = vi.fn()
    el.addEventListener('convey-understudy-dismiss', dismissed)
    vi.advanceTimersByTime(5000)
    expect(el.state).toBe('gone')
    expect(dismissed).toHaveBeenCalledTimes(1)
    expect(example.hidden).toBe(true)
    // What the caller had is given back.
    expect(example.style.opacity).toBe('0.9')
    expect(example.style.height).toBe('')
    expect(example.hasAttribute('inert')).toBe(false)
  })

  it('focus on the Ghost holds its window', async () => {
    vi.useFakeTimers()
    const { el } = mount('', 'label="note" window-ms="1000"')
    await flush()
    addItem(el)
    await flush()
    ghostOf(el).focus()
    vi.advanceTimersByTime(5000)
    expect(el.state).toBe('ghost')
    ghostOf(el).blur()
    vi.advanceTimersByTime(1000)
    expect(el.state).toBe('gone')
  })

  it('a collection that already has items never shows the example', async () => {
    const dismissed = vi.fn()
    document.addEventListener('convey-understudy-dismiss', dismissed)
    const { el, example } = mount('<article data-id="n1">Letter</article>')
    await flush()
    expect(el.state).toBe('gone')
    expect(example.hidden).toBe(true)
    expect(dismissed).not.toHaveBeenCalled()
    document.removeEventListener('convey-understudy-dismiss', dismissed)
  })

  it('does not come back when the collection empties again', async () => {
    const { el } = mount()
    await flush()
    addItem(el)
    await flush()
    el.dismiss()
    el.querySelector('[data-id]')!.remove()
    await flush()
    expect(el.state).toBe('gone')
  })

  it('registers its four jobs', () => {
    mount()
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyUnderstudyJobs).toEqual(['invite', 'identify', 'locate', 'report'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
