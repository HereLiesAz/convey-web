import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const loader = vi.hoisted(() => ({ fn: vi.fn<() => Promise<void>>() }))

vi.mock('../src/kinetic/lexicons.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/kinetic/lexicons.js')>()),
  loadConveyLexicons: loader.fn,
}))

import '../src/kinetic/body.js'
import type { ConveyBodyElement } from '../src/kinetic/body.js'
import { loadConveyVerbData } from '../src/kinetic/verb.js'
import { loadConveyNounData } from '../src/kinetic/noun.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t9\tmove very fast over a short distance',
  '00000002\t6\tcatch up to and touch another that is fleeing',
  '##LEM',
  'sprint\t00000001',
  'chase\t00000002',
  '##EXC',
  '##REF',
].join('\n')
const NOUN_BLOB = ['##SYN', '00000001\t18\t1\t0\tan animal', '##LEM', 'cheetah\t00000001', '##EXC'].join('\n')

async function installData(): Promise<void> {
  await loadConveyVerbData(VERB_BLOB)
  await loadConveyNounData(NOUN_BLOB)
}

function weightOf(el: ConveyBodyElement, text: string): number {
  const word = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.w')].find((w) => w.textContent === text)!
  return Number(/"wght" (\d+)/.exec(word.style.getPropertyValue('font-variation-settings'))![1])
}

function mountBody(attrs: Record<string, string> = {}): ConveyBodyElement {
  const el = document.createElement('convey-body') as ConveyBodyElement
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.lines = [{ text: 'The cheetah sprints.' }]
  document.body.appendChild(el)
  return el
}

// The lexicon state is module-wide: the last test installs data and everything before it
// runs against unloaded lexicons, so keep the tests in this order.
beforeEach(() => {
  loader.fn.mockReset()
  loader.fn.mockImplementation(() => new Promise(() => {}))
})

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('before the data has loaded', () => {
  it('convey-body shows the full text plainly, asks for the data, and reports loading', () => {
    const el = mountBody()
    expect(el.shadowRoot!.querySelector('p')!.textContent).toBe('The cheetah sprints.')
    expect(weightOf(el, 'sprints.')).toBe(400)
    expect(loader.fn).toHaveBeenCalledTimes(1)
    expect(el.dataset['lexicon']).toBe('loading')
  })

  it('load="manual" does not fetch anything', () => {
    const el = mountBody({ load: 'manual' })
    expect(loader.fn).not.toHaveBeenCalled()
    expect(el.dataset['lexicon']).toBe('idle')
  })

  it('load="visible" waits until the element scrolls into view', () => {
    let fire: (isIntersecting: boolean) => void = () => {}
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: IntersectionObserverCallback) {
        fire = (isIntersecting) => cb([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    })
    mountBody({ load: 'visible' })
    expect(loader.fn).not.toHaveBeenCalled()
    fire(true)
    expect(loader.fn).toHaveBeenCalledTimes(1)
  })

  it('a failed load keeps the text, fires convey-lexicon-error and marks the state failed', async () => {
    loader.fn.mockRejectedValueOnce(new Error('offline'))
    const el = document.createElement('convey-body') as ConveyBodyElement
    el.lines = [{ text: 'The cheetah sprints.' }]
    const errors = vi.fn()
    el.addEventListener('convey-lexicon-error', (e) => errors((e as CustomEvent).detail.error.message))
    document.body.appendChild(el)
    await vi.waitFor(() => expect(el.dataset['lexicon']).toBe('failed'))
    expect(errors).toHaveBeenCalledWith('offline')
    expect(el.shadowRoot!.querySelector('p')!.textContent).toBe('The cheetah sprints.')
  })

  it('retry() fetches again after a failure, and a success re-renders with weights', async () => {
    loader.fn.mockRejectedValueOnce(new Error('offline'))
    const el = mountBody()
    await vi.waitFor(() => expect(el.dataset['lexicon']).toBe('failed'))
    expect(weightOf(el, 'sprints.')).toBe(400)

    loader.fn.mockImplementation(async () => {
      await installData()
    })
    await el.retry()
    expect(loader.fn).toHaveBeenCalledTimes(2)
    expect(el.dataset['lexicon']).toBe('ready')
    expect(weightOf(el, 'sprints.')).toBe(550)
  })
})
