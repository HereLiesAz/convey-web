import { afterEach, describe, expect, it } from 'vitest'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import '../src/yield.js'
import type { ConveyYieldElement } from '../src/yield.js'

describe('convey-yield', () => {
  it('applies the fill width for a determinate progress', () => {
    document.body.innerHTML = '<convey-yield state="determinate" progress="0.5"><button>Submit</button></convey-yield>'
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.width).toBe('50%')
  })

  it('coerces an out-of-range progress into 0..1', () => {
    document.body.innerHTML = '<convey-yield state="determinate" progress="5"><button>Submit</button></convey-yield>'
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.width).toBe('100%')
  })

  it('collapses the fill back to 0 on idle', () => {
    document.body.innerHTML = '<convey-yield state="determinate" progress="0.8"><button>Submit</button></convey-yield>'
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    el.setAttribute('state', 'idle')
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.width).toBe('0px')
  })

  it('defaults to idle with an unrecognized state value', () => {
    document.body.innerHTML = '<convey-yield state="bogus"><button>Submit</button></convey-yield>'
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.width).toBe('0px')
  })

  it('applies a custom fill-color', () => {
    document.body.innerHTML = '<convey-yield fill-color="rgb(255, 0, 0)"><button>Submit</button></convey-yield>'
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    const fill = el.shadowRoot!.querySelector('.fill') as HTMLElement
    expect(fill.style.backgroundColor).toBe('rgb(255, 0, 0)')
  })
})

describe('convey-yield accessibility and motion policy', () => {
  function mount(attrs: string) {
    document.body.innerHTML = `<convey-yield ${attrs}><button>Submit</button></convey-yield>`
    const el = document.querySelector('convey-yield') as ConveyYieldElement
    return { el, fill: el.shadowRoot!.querySelector('.fill') as HTMLElement }
  }

  afterEach(() => {
    ConveyMotionPolicy.clear('test')
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
  })

  it('idle exposes nothing', () => {
    const { el, fill } = mount('')
    expect(el.hasAttribute('aria-busy')).toBe(false)
    expect(fill.hasAttribute('role')).toBe(false)
  })

  it('determinate is aria-busy with a named progressbar carrying a percentage', () => {
    const { el, fill } = mount('state="determinate" progress="0.42" label="Uploading"')
    expect(el.getAttribute('aria-busy')).toBe('true')
    expect(fill.getAttribute('role')).toBe('progressbar')
    expect(fill.getAttribute('aria-label')).toBe('Uploading')
    expect(fill.getAttribute('aria-valuemin')).toBe('0')
    expect(fill.getAttribute('aria-valuemax')).toBe('100')
    expect(fill.getAttribute('aria-valuenow')).toBe('42')
  })

  it('indeterminate is a progressbar with no value, and returning to idle clears everything', () => {
    const { el, fill } = mount('state="indeterminate"')
    expect(fill.getAttribute('role')).toBe('progressbar')
    expect(fill.hasAttribute('aria-valuenow')).toBe(false)
    el.setAttribute('state', 'idle')
    expect(el.hasAttribute('aria-busy')).toBe(false)
    expect(fill.hasAttribute('role')).toBe(false)
    expect(fill.hasAttribute('aria-valuenow')).toBe(false)
  })

  it('the progressbar value follows a progress change', () => {
    const { el, fill } = mount('state="determinate" progress="0.1"')
    el.setAttribute('progress', '0.9')
    expect(fill.getAttribute('aria-valuenow')).toBe('90')
  })

  it('the label has a default and updates live', () => {
    const { el, fill } = mount('state="indeterminate"')
    expect(fill.getAttribute('aria-label')).toBe('Progress')
    el.setAttribute('label', 'Saving')
    expect(fill.getAttribute('aria-label')).toBe('Saving')
  })

  it('without WAAPI the indeterminate state rests full-width at half opacity instead of a dead 0px bar', () => {
    const { fill } = mount('state="indeterminate"')
    expect(fill.style.width).toBe('100%')
    expect(fill.style.opacity).toBe('0.5')
  })

  it('with WAAPI under full motion it loops and does not rest', () => {
    let options: KeyframeAnimationOptions | undefined
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = (_kf: unknown, o: KeyframeAnimationOptions) => {
      options = o
      return { addEventListener() {}, cancel() {}, commitStyles() {} }
    }
    const { fill } = mount('state="indeterminate" period="800"')
    expect(options).toMatchObject({ iterations: Infinity, direction: 'alternate', duration: 400 })
    expect(fill.style.opacity).toBe('')
  })

  it('under rest it rests on the working tint instead of looping, and leaving rest restarts the loop', () => {
    let plays = 0
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = () => {
      plays++
      return { addEventListener() {}, cancel() {}, commitStyles() {} }
    }
    ConveyMotionPolicy.set('test', 'rest')
    const { fill } = mount('state="indeterminate"')
    expect(plays).toBe(0)
    expect(fill.style.opacity).toBe('0.5')
    ConveyMotionPolicy.clear('test')
    expect(plays).toBe(1)
    expect(fill.style.opacity).toBe('')
  })

  it('stops the loop and unsubscribes from the policy on disconnect', () => {
    let cancelled = 0
    ;(HTMLElement.prototype as unknown as { animate: unknown }).animate = () => ({
      addEventListener() {},
      cancel() {
        cancelled++
      },
      commitStyles() {},
    })
    const { el } = mount('state="indeterminate"')
    el.remove()
    expect(cancelled).toBeGreaterThan(0)
    const before = cancelled
    ConveyMotionPolicy.set('test', 'rest') // a disconnected element must not react
    expect(cancelled).toBe(before)
  })
})
