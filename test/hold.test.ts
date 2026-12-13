import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/hold.js'
import {
  ConveyHoldTimer,
  holdActionName,
  holdFaceLabel,
  holdPressDecision,
  holdProgress,
  holdStatus,
  holdUndoLabel,
  type ConveyHoldElement,
} from '../src/hold.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

// convey's ConveyHoldLogicTest, ported case for case.

describe('hold progress and the timer (convey: ConveyHoldLogicTest)', () => {
  it('progress runs linearly from zero to one and is held there', () => {
    expect(holdProgress(-50, 1200)).toBe(0)
    expect(holdProgress(0, 1200)).toBe(0)
    expect(holdProgress(600, 1200)).toBe(0.5)
    expect(holdProgress(300, 1200)).toBe(0.25)
    expect(holdProgress(1200, 1200)).toBe(1)
    expect(holdProgress(5000, 1200)).toBe(1)
  })

  it('a hold time that is not positive is rejected', () => {
    expect(() => holdProgress(10, 0)).toThrow(RangeError)
    expect(() => new ConveyHoldTimer(0)).toThrow(RangeError)
    expect(() => new ConveyHoldTimer(-1)).toThrow(RangeError)
  })

  it('a timer that was never started is idle', () => {
    const timer = new ConveyHoldTimer(1000)
    expect(timer.isRunning).toBe(false)
    expect(timer.progress(500)).toBe(0)
    expect(timer.advance(500)).toBe('idle')
    expect(timer.release(500)).toBe('idle')
  })

  it('holding reports holding until the time is reached, then completes exactly once', () => {
    const timer = new ConveyHoldTimer(1000)
    timer.start(10_000)
    expect(timer.isRunning).toBe(true)
    expect(timer.advance(10_400)).toBe('holding')
    expect(timer.progress(10_400)).toBe(0.4)
    expect(timer.advance(10_999)).toBe('holding')
    expect(timer.advance(11_000)).toBe('completed')
    expect(timer.isRunning).toBe(false)
    expect(timer.advance(11_500)).toBe('idle')
    // The fill stays where the hold ended until the next one starts.
    expect(timer.progress(11_500)).toBe(1)
  })

  it('releasing early cancels exactly once', () => {
    const timer = new ConveyHoldTimer(1000)
    timer.start(0)
    expect(timer.advance(300)).toBe('holding')
    expect(timer.release(300)).toBe('cancelled')
    expect(timer.isRunning).toBe(false)
    expect(timer.release(301)).toBe('idle')
    expect(timer.advance(2000)).toBe('idle')
  })

  it('releasing at or after the time completes even if no frame saw it', () => {
    const timer = new ConveyHoldTimer(1000)
    timer.start(0)
    expect(timer.release(1000)).toBe('completed')
    timer.start(5000)
    expect(timer.release(5999)).toBe('cancelled')
  })

  it('a timer can run again after it ended', () => {
    const timer = new ConveyHoldTimer(500)
    timer.start(0)
    expect(timer.release(100)).toBe('cancelled')
    timer.start(1000)
    expect(timer.isRunning).toBe(true)
    expect(timer.progress(1000)).toBe(0)
    expect(timer.advance(1500)).toBe('completed')
  })
})

describe('press decisions and words (convey: ConveyHoldLogicTest)', () => {
  it('only acting states begin a hold, blocked refuses, the rest are ignored', () => {
    expect(holdPressDecision('rest')).toBe('begin')
    expect(holdPressDecision('focused')).toBe('begin')
    expect(holdPressDecision('selected')).toBe('begin')
    expect(holdPressDecision('blocked')).toBe('refuse')
    expect(holdPressDecision('yielding')).toBe('ignore')
    expect(holdPressDecision('settled')).toBe('ignore')
    expect(holdPressDecision('refused')).toBe('ignore')
    expect(holdPressDecision('residue')).toBe('ignore')
  })

  it('face labels fall back to sensible defaults', () => {
    expect(holdFaceLabel('rest', {})).toBe('Hold to confirm')
    expect(holdFaceLabel('settled', {})).toBe('Done')
    expect(holdFaceLabel('blocked', {})).toBe('Hold to confirm')
    const labels = { rest: 'Hold to delete', blocked: 'Pick something first', settled: 'Deleted', refused: 'Not allowed' }
    expect(holdFaceLabel('rest', labels)).toBe('Hold to delete')
    expect(holdFaceLabel('pressed', labels)).toBe('Hold to delete')
    expect(holdFaceLabel('blocked', labels)).toBe('Pick something first')
    expect(holdFaceLabel('refused', labels)).toBe('Not allowed')
    expect(holdFaceLabel('settled', labels)).toBe('Deleted')
  })

  it('action name, undo and status', () => {
    expect(holdActionName({})).toBe('Hold to confirm')
    expect(holdActionName({ rest: 'Hold to delete' })).toBe('Hold to delete')
    expect(holdUndoLabel({})).toBe('Done. Undo')
    expect(holdUndoLabel({ residue: 'Deleted. Undo' })).toBe('Deleted. Undo')

    const labels = { blocked: 'Pick something first', refused: 'Not allowed', yielding: 'Deleting', settled: 'Deleted' }
    expect(holdStatus('rest', labels)).toBeNull()
    expect(holdStatus('pressed', labels)).toBeNull()
    expect(holdStatus('blocked', labels)).toBe('Pick something first')
    expect(holdStatus('refused', labels)).toBe('Not allowed')
    expect(holdStatus('refused', { blocked: 'Pick something first' })).toBe('Pick something first')
    expect(holdStatus('yielding', labels)).toBe('Deleting')
    expect(holdStatus('settled', labels)).toBe('Deleted')
    expect(holdStatus('settled', {})).toBe('Done')
    expect(holdStatus('blocked', {})).toBeNull()
  })
})

const make = (attrs = ''): ConveyHoldElement => {
  document.body.innerHTML = `<convey-system><convey-hold hold-millis="1000" ${attrs}></convey-hold></convey-system>`
  return document.querySelector('convey-hold') as ConveyHoldElement
}
const parts = (el: ConveyHoldElement) => ({
  btn: el.shadowRoot!.querySelector('.btn') as HTMLButtonElement,
  progress: el.shadowRoot!.querySelector('.progress') as HTMLElement,
  undo: el.shadowRoot!.querySelector('.undo') as HTMLButtonElement,
  said: el.shadowRoot!.querySelector('.said') as HTMLElement,
  face: el.shadowRoot!.querySelector('.face') as HTMLElement,
})
const down = (btn: HTMLElement) => btn.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true, composed: true }))
const up = () => window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
const keyDown = (btn: HTMLElement, k = ' ', repeat = false) =>
  btn.dispatchEvent(new KeyboardEvent('keydown', { key: k, repeat, bubbles: true, cancelable: true }))
const keyUp = (btn: HTMLElement, k = ' ') => btn.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true }))
const log = (el: HTMLElement): string[] => {
  const seen: string[] = []
  for (const name of ['convey-confirm', 'convey-cancel', 'convey-refuse', 'convey-undo']) {
    el.addEventListener(name, () => seen.push(name.slice(7)))
  }
  return seen
}

describe('<convey-hold>', () => {
  beforeEach(() => vi.useFakeTimers())

  it('fills with the real elapsed time and confirms once, when the hold completes', () => {
    const el = make()
    const { btn, progress } = parts(el)
    const seen = log(el)
    down(btn)
    expect(el.holding).toBe(true)
    vi.advanceTimersByTime(500)
    expect(Number.parseFloat(progress.style.width)).toBeGreaterThan(40)
    expect(Number.parseFloat(progress.style.width)).toBeLessThan(60)
    expect(seen).toEqual([])
    vi.advanceTimersByTime(600)
    expect(seen).toEqual(['confirm'])
    expect(el.holding).toBe(false)
    up()
    vi.advanceTimersByTime(2000)
    expect(seen).toEqual(['confirm'])
  })

  it('releasing early springs back and fires cancel, not confirm', () => {
    const el = make()
    const { btn, progress } = parts(el)
    const seen = log(el)
    down(btn)
    vi.advanceTimersByTime(300)
    up()
    expect(seen).toEqual(['cancel'])
    expect(el.holding).toBe(false)
    expect(progress.style.width).toBe('0%')
    vi.advanceTimersByTime(2000)
    expect(seen).toEqual(['cancel'])
  })

  it('the keyboard holds with Space or Enter, ignores key repeat, and a release before the time cancels', () => {
    const el = make()
    const { btn } = parts(el)
    const seen = log(el)
    keyDown(btn, ' ')
    keyDown(btn, ' ', true)
    keyDown(btn, ' ', true)
    vi.advanceTimersByTime(400)
    keyUp(btn, ' ')
    expect(seen).toEqual(['cancel'])
    keyDown(btn, 'Enter')
    vi.advanceTimersByTime(1100)
    expect(seen).toEqual(['cancel', 'confirm'])
    keyUp(btn, 'Enter')
    expect(seen).toEqual(['cancel', 'confirm'])
  })

  it('losing focus while a key is held counts as a release', () => {
    const el = make()
    const { btn } = parts(el)
    const seen = log(el)
    keyDown(btn)
    vi.advanceTimersByTime(200)
    btn.dispatchEvent(new Event('blur'))
    expect(seen).toEqual(['cancel'])
  })

  it('a click that is not a hold (assistive activation) confirms directly; the click after a hold does not', () => {
    const el = make()
    const { btn } = parts(el)
    const seen = log(el)
    btn.click()
    expect(seen).toEqual(['confirm'])
    down(btn)
    vi.advanceTimersByTime(100)
    up()
    btn.click()
    vi.advanceTimersByTime(10)
    expect(seen).toEqual(['confirm', 'cancel'])
  })

  it('a press while blocked does not start a hold: it refuses with the reason and shows refused', async () => {
    const el = make(`state="blocked" labels='{"blocked":"Pick something first"}'`)
    const { btn } = parts(el)
    const reasons: unknown[] = []
    el.addEventListener('convey-refuse', (e) => reasons.push((e as CustomEvent).detail.reason))
    down(btn)
    expect(el.holding).toBe(false)
    expect(reasons).toEqual(['Pick something first'])
    expect(el.state).toBe('refused')
    await vi.advanceTimersByTimeAsync(400)
    expect(el.state).toBe('blocked')
    expect(btn.disabled).toBe(false)
    expect(btn.getAttribute('aria-description')).toBe('Pick something first')
  })

  it('presses in yielding, settled, refused and residue are ignored', () => {
    for (const state of ['yielding', 'settled', 'refused', 'residue']) {
      const el = make(`state="${state}"`)
      const seen = log(el)
      down(parts(el).btn)
      parts(el).btn.click()
      up()
      vi.advanceTimersByTime(100)
      expect(el.holding, state).toBe(false)
      expect(seen.includes('confirm'), state).toBe(false)
    }
  })

  it('a state that stops taking the act ends the hold', () => {
    const el = make()
    const { btn } = parts(el)
    const seen = log(el)
    down(btn)
    vi.advanceTimersByTime(200)
    el.state = 'yielding'
    expect(el.holding).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(seen).toEqual([])
  })

  it('is a button named by the act, with the status as its description and no disabled', () => {
    const el = make(`labels='{"rest":"Hold to delete","yielding":"Deleting","settled":"Deleted","residue":"Deleted. Undo"}'`)
    const { btn, face, said } = parts(el)
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.getAttribute('aria-label')).toBe('Hold to delete')
    expect(face.textContent).toBe('Hold to delete')
    expect(btn.hasAttribute('aria-description')).toBe(false)
    el.state = 'yielding'
    expect(btn.getAttribute('aria-description')).toBe('Deleting')
    expect(btn.getAttribute('aria-busy')).toBe('true')
    expect(said.textContent).toBe('Deleting')
    el.state = 'settled'
    expect(btn.getAttribute('aria-description')).toBe('Deleted')
    expect(btn.dataset.phase).toBe('settled')
    expect(face.textContent).toBe('Deleted')
    expect(said.textContent).toContain('Deleted')
    expect(btn.disabled).toBe(false)
  })

  it('residue collapses the button and offers an Undo that fires convey-undo, only with the undo attribute', () => {
    const el = make(`undo labels='{"residue":"Deleted. Undo"}'`)
    const { btn, undo } = parts(el)
    const seen = log(el)
    expect(undo.hidden).toBe(true)
    el.state = 'residue'
    expect(btn.dataset.phase).toBe('residue')
    expect(btn.hidden).toBe(true)
    expect(undo.hidden).toBe(false)
    expect(undo.textContent).toBe('Deleted. Undo')
    undo.click()
    expect(seen).toEqual(['undo'])
    el.state = 'rest'
    expect(btn.hidden).toBe(false)
    expect(btn.dataset.phase).toBe('rest')
    expect(undo.hidden).toBe(true)

    const bare = make()
    bare.state = 'residue'
    expect(parts(bare).undo.hidden).toBe(true)
  })

  it('is destructive by default and takes the accent when destructive="false"; hold-millis and width are read', () => {
    const el = make()
    expect(el.destructive).toBe(true)
    expect(el.style.getPropertyValue('--cv-hold-bg')).toContain('--convey-error-container')
    el.setAttribute('destructive', 'false')
    expect(el.style.getPropertyValue('--cv-hold-bg')).toContain('--convey-primary')
    expect(el.holdMillis).toBe(1000)
    el.setAttribute('hold-millis', '-5')
    expect(el.holdMillis).toBe(1200)
    expect(() => (el.holdMillis = 0)).toThrow(RangeError)
    el.setAttribute('width', '12rem')
    expect(el.style.getPropertyValue('--cv-hold-w')).toBe('12rem')
  })

  it('registers at least four jobs with the surface and unregisters on removal', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registry = system.employmentRegistry as ConveyEmploymentRegistry
    const registered: string[][] = []
    const unregistered: unknown[] = []
    const register = registry.register.bind(registry)
    registry.register = (id, jobs, ambient) => {
      registered.push([...jobs].sort())
      register(id, jobs, ambient)
    }
    registry.unregister = (id) => void unregistered.push(id)
    const el = document.createElement('convey-hold')
    system.append(el)
    expect(registered).toEqual([['confirm', 'interrupt', 'invite', 'progress', 'warn']])
    el.remove()
    expect(unregistered).toEqual([el])
  })
})
