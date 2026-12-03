import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/weight.js'
import '../src/components/card.js'
import '../src/components/list-item.js'
import '../src/components/top-bar.js'
import '../src/offer.js'
import '../src/components/expressive-offer.js'
import '../src/components/expressive-badge.js'
import { ConveyViolationError, ConveyWeightRegistry, observePlacement, type ConveyWeight } from '../src/weight.js'
import { containerFor } from '../src/tokens/color.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
})

const flush = () => new Promise((r) => setTimeout(r, 0))

/** The colour string jsdom serialises `value` to, so a painted style can be compared with it. */
function painted(value: string): string {
  const probe = document.createElement('div')
  probe.style.backgroundColor = value
  return probe.style.backgroundColor
}

describe('ConveyWeightRegistry notifications', () => {
  it('reports each id whose resolved weight changed, and only those', () => {
    const registry = new ConveyWeightRegistry({ enforce: false })
    const calls: Array<Map<unknown, ConveyWeight | undefined>> = []
    registry.subscribe((changed) => calls.push(new Map(changed)))

    registry.register('hero', 'heroic')
    registry.register('row', 'primary')
    expect(calls).toEqual([new Map([['hero', 'heroic']]), new Map([['row', 'primary']])])

    calls.length = 0
    registry.register('rival', 'heroic')
    // The contest demotes the whole visible outline one rung.
    expect(calls).toEqual([
      new Map<unknown, ConveyWeight | undefined>([
        ['hero', 'primary'],
        ['row', 'secondary'],
        ['rival', 'primary'],
      ]),
    ])

    calls.length = 0
    registry.unregister('rival')
    expect(calls).toEqual([
      new Map<unknown, ConveyWeight | undefined>([
        ['hero', 'heroic'],
        ['row', 'primary'],
        ['rival', undefined],
      ]),
    ])
  })

  it('stays quiet when nothing resolved differently, and stops after unsubscribe', () => {
    const registry = new ConveyWeightRegistry()
    let count = 0
    const unsubscribe = registry.subscribe(() => count++)
    registry.register('a', 'primary')
    registry.register('a', 'primary')
    registry.unregister('missing')
    expect(count).toBe(1)
    unsubscribe()
    registry.register('b', 'secondary')
    expect(count).toBe(1)
  })

  it('notifies before an enforced HeroOfTheHill throws, so presentation still follows', () => {
    const registry = new ConveyWeightRegistry()
    const seen: Array<Map<unknown, ConveyWeight | undefined>> = []
    registry.subscribe((changed) => seen.push(new Map(changed)))
    registry.register('a', 'heroic')
    expect(() => registry.register('b', 'heroic')).toThrow(ConveyViolationError)
    expect(seen.at(-1)).toEqual(
      new Map<unknown, ConveyWeight | undefined>([
        ['a', 'primary'],
        ['b', 'primary'],
      ]),
    )
  })

  it('a throwing listener does not stop the others', () => {
    const registry = new ConveyWeightRegistry()
    const reported: unknown[] = []
    const g = globalThis as { reportError?: (e: unknown) => void }
    const original = g.reportError
    g.reportError = (e) => reported.push(e)
    let reached = false
    registry.subscribe(() => {
      throw new Error('broken')
    })
    registry.subscribe(() => {
      reached = true
    })
    try {
      registry.register('a', 'primary')
    } finally {
      g.reportError = original
    }
    expect(reached).toBe(true)
    expect(reported).toHaveLength(1)
  })
})

describe('ConveyWeightRegistry placement', () => {
  it('an unplaced heroic does not occupy the slot and is not demoted', () => {
    const registry = new ConveyWeightRegistry()
    registry.register('shown', 'heroic')
    registry.register('hidden', 'heroic', false)
    expect(registry.heroicCount).toBe(1)
    expect(registry.heroConflict).toBe(false)
    expect(registry.resolvedWeight('shown')).toBe('heroic')
    expect(registry.resolvedWeight('hidden')).toBe('heroic')
  })

  it('becoming placed starts the contest (and is validated); leaving ends it', () => {
    const registry = new ConveyWeightRegistry()
    const seen: Array<Map<unknown, ConveyWeight | undefined>> = []
    registry.subscribe((changed) => seen.push(new Map(changed)))
    registry.register('shown', 'heroic')
    registry.register('hidden', 'heroic', false)
    expect(() => registry.setPlaced('hidden', true)).toThrow(ConveyViolationError)
    expect(registry.resolvedWeight('shown')).toBe('primary')
    registry.setPlaced('hidden', false)
    expect(registry.resolvedWeight('shown')).toBe('heroic')
    expect(seen.at(-1)).toEqual(
      new Map<unknown, ConveyWeight | undefined>([
        ['shown', 'heroic'],
        ['hidden', 'heroic'],
      ]),
    )
  })

  it('a re-registration keeps the placement it had', () => {
    const registry = new ConveyWeightRegistry({ enforce: false })
    registry.register('a', 'primary', false)
    registry.register('a', 'heroic')
    expect(registry.isPlaced('a')).toBe(false)
    expect(registry.heroicCount).toBe(0)
  })
})

describe('observePlacement', () => {
  it('counts an element as placed when ResizeObserver is missing (jsdom)', () => {
    expect(typeof ResizeObserver).toBe('undefined')
    const el = document.createElement('div')
    const seen: boolean[] = []
    observePlacement(el, (placed) => seen.push(placed))
    expect(seen).toEqual([true])
  })

  it('reports the measured area and its changes when ResizeObserver exists', () => {
    const observers: Array<() => void> = []
    class FakeResizeObserver {
      constructor(private readonly callback: () => void) {
        observers.push(() => this.callback())
      }
      observe(): void {}
      disconnect(): void {}
    }
    const g = globalThis as { ResizeObserver?: unknown }
    g.ResizeObserver = FakeResizeObserver
    try {
      const el = document.createElement('div')
      document.body.appendChild(el)
      let size = { width: 0, height: 0 }
      el.getBoundingClientRect = () => ({ ...size }) as DOMRect
      const seen: boolean[] = []
      observePlacement(el, (placed) => seen.push(placed))
      size = { width: 10, height: 10 }
      observers[0]!()
      observers[0]!() // no change, no report
      size = { width: 10, height: 0 }
      observers[0]!()
      expect(seen).toEqual([false, true, false])
    } finally {
      delete g.ResizeObserver
    }
  })
})

function system(html: string, enforce = false): ConveySystemElement {
  document.body.innerHTML = `<convey-system${enforce ? '' : ' enforce="false"'}>${html}</convey-system>`
  return document.querySelector('convey-system') as ConveySystemElement
}

describe('resolved weight reflection', () => {
  it('demotes every weighted element on a contest and restores the loser when the hero leaves', () => {
    system(`
      <convey-card id="hero" weight="heroic"></convey-card>
      <convey-list-item id="row" weight="primary"><span slot="title">Row</span></convey-list-item>
      <convey-weight id="plain" weight="secondary"></convey-weight>
      <convey-top-bar id="bar"></convey-top-bar>
      <convey-offer id="offer" weight="tertiary"></convey-offer>
    `)
    const $ = (id: string) => document.getElementById(id)!
    expect($('hero').getAttribute('resolved-weight')).toBe('heroic')
    expect($('row').getAttribute('resolved-weight')).toBe('primary')
    expect($('plain').getAttribute('resolved-weight')).toBe('secondary')
    expect($('bar').getAttribute('resolved-title-weight')).toBe('primary')
    expect($('offer').getAttribute('resolved-weight')).toBe('tertiary')

    const rival = document.createElement('convey-list-item')
    rival.setAttribute('weight', 'heroic')
    document.querySelector('convey-system')!.appendChild(rival)

    expect($('hero').getAttribute('resolved-weight')).toBe('primary')
    expect(rival.getAttribute('resolved-weight')).toBe('primary')
    expect($('row').getAttribute('resolved-weight')).toBe('secondary')
    expect($('plain').getAttribute('resolved-weight')).toBe('tertiary')
    expect($('bar').getAttribute('resolved-title-weight')).toBe('secondary')
    expect($('offer').getAttribute('resolved-weight')).toBe('supporting')
    // Declarations are never rewritten.
    expect($('hero').getAttribute('weight')).toBe('heroic')
    expect(rival.getAttribute('weight')).toBe('heroic')

    $('hero').remove()
    expect(rival.getAttribute('resolved-weight')).toBe('heroic')
    expect($('row').getAttribute('resolved-weight')).toBe('primary')
    expect($('bar').getAttribute('resolved-title-weight')).toBe('primary')
  })

  it('with enforcement on, the violation is still reported and the outline still demotes', () => {
    const errors: unknown[] = []
    const onError = (e: ErrorEvent) => {
      errors.push(e.error)
      e.preventDefault()
    }
    window.addEventListener('error', onError)
    system('<convey-card id="a" weight="heroic"></convey-card><convey-card id="b" weight="heroic"></convey-card>', true)
    window.removeEventListener('error', onError)
    expect(errors.some((e) => e instanceof ConveyViolationError)).toBe(true)
    expect(document.getElementById('a')!.getAttribute('resolved-weight')).toBe('primary')
    expect(document.getElementById('b')!.getAttribute('resolved-weight')).toBe('primary')
  })

  it('follows a live change of the declared weight', () => {
    system('<convey-card id="a" weight="heroic"></convey-card><convey-card id="b" weight="secondary"></convey-card>')
    const b = document.getElementById('b')!
    b.setAttribute('weight', 'heroic')
    expect(document.getElementById('a')!.getAttribute('resolved-weight')).toBe('primary')
    b.setAttribute('weight', 'tertiary')
    expect(document.getElementById('a')!.getAttribute('resolved-weight')).toBe('heroic')
    expect(b.getAttribute('resolved-weight')).toBe('tertiary')
  })

  it('outside a system the declaration (or default) is reflected', () => {
    document.body.innerHTML = '<convey-card weight="heroic"></convey-card><convey-list-item></convey-list-item>'
    expect(document.querySelector('convey-card')!.getAttribute('resolved-weight')).toBe('heroic')
    expect(document.querySelector('convey-list-item')!.getAttribute('resolved-weight')).toBe('secondary')
  })

  it("<convey-expressive-offer> paints the resolved level's colours", () => {
    system('<convey-expressive-offer id="offer" weight="heroic"></convey-expressive-offer>')
    const offer = document.getElementById('offer')!
    const box = offer.shadowRoot!.querySelector('.box') as HTMLElement
    expect(box.style.backgroundColor).toBe(painted(containerFor('heroic')))
    const rival = document.createElement('convey-weight')
    rival.setAttribute('weight', 'heroic')
    document.querySelector('convey-system')!.appendChild(rival)
    expect(offer.getAttribute('resolved-weight')).toBe('primary')
    expect(box.style.backgroundColor).toBe(painted(containerFor('primary')))
    rival.remove()
    expect(box.style.backgroundColor).toBe(painted(containerFor('heroic')))
  })
})

describe('expressive badges paint the resolved level', () => {
  for (const [tag, part] of [
    ['convey-expressive-badge', '.box'],
    ['convey-expressive-compound-badge', '.primary'],
    ['convey-expressive-tile', '.box'],
  ] as const) {
    it(`${tag} demotes with the outline and restores when the rival leaves`, async () => {
      system(`<${tag} id="badge" label="x" weight="heroic"></${tag}><convey-weight id="rival" weight="heroic"></convey-weight>`)
      await flush()
      const badge = document.getElementById('badge')!
      const fill = badge.shadowRoot!.querySelector(part) as HTMLElement
      expect(badge.getAttribute('weight')).toBe('heroic')
      expect(badge.getAttribute('resolved-weight')).toBe('primary')
      expect(fill.style.backgroundColor).toBe(painted(containerFor('primary')))

      document.getElementById('rival')!.remove()
      await flush()
      expect(badge.getAttribute('resolved-weight')).toBe('heroic')
      expect(fill.style.backgroundColor).toBe(painted(containerFor('heroic')))
    })
  }

  it('outside a registry a badge paints its declaration', async () => {
    document.body.innerHTML = '<convey-expressive-badge label="x" weight="heroic"></convey-expressive-badge>'
    await flush()
    const badge = document.querySelector('convey-expressive-badge')!
    expect(badge.getAttribute('resolved-weight')).toBe('heroic')
    const box = badge.shadowRoot!.querySelector('.box') as HTMLElement
    expect(box.style.backgroundColor).toBe(painted(containerFor('heroic')))
  })
})
