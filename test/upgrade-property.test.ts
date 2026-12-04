import { describe, expect, it, vi } from 'vitest'
import { ConveyOfferElement } from '../src/offer.js'
import { ConveyEscortedElement, ConveyGate } from '../src/escort.js'
import { ConveyReversalElement, ConveyReversalState } from '../src/reversal.js'
import { ConveySystemElement } from '../src/system.js'
import { ConveyActTextElement } from '../src/decoration.js'
import { ConveyDesignElement, ConveyDesignPageElement, ConveyDesignSolver } from '../src/components/design.js'
import { ConveySwitchElement } from '../src/components/switch.js'
import { ConveyExpressiveOfferElement } from '../src/components/expressive-offer.js'
import { ConveyPracticeRegistry } from '../src/practice.js'
import { ConveyGrammar } from '../src/grammar.js'
import { ConveyShape } from '../src/tokens/shape.js'
import { upgradeProperty as kineticUpgradeProperty } from '../src/kinetic/kinetic-text.js'
import { upgradeProperty } from '../src/upgrade.js'

// A property set on an element before its definition runs (markup parsed before the module, or
// a framework assigning props to a not-yet-upgraded node) lands as an own data property. Without
// upgradeProperty, that own property shadows the class accessor after the upgrade: the setter
// never runs, so the element's private state keeps its default.

let seq = 0

/** Creates an undefined element, assigns `props` to it, connects it, then defines its tag (which upgrades it). */
function upgradeAfterAssigning<T extends HTMLElement>(
  base: new () => T,
  props: Record<string, unknown>,
  html = '',
): T {
  const tag = `x-upgrade-${++seq}`
  const el = document.createElement(tag)
  el.innerHTML = html
  for (const [k, v] of Object.entries(props)) (el as unknown as Record<string, unknown>)[k] = v
  document.body.appendChild(el)
  customElements.define(tag, class extends (base as unknown as typeof HTMLElement) {} as unknown as CustomElementConstructor)
  return el as unknown as T
}

function expectNoShadowing(el: HTMLElement, props: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(props)) {
    expect(Object.prototype.hasOwnProperty.call(el, k), `own "${k}" still shadows the accessor`).toBe(false)
    expect((el as unknown as Record<string, unknown>)[k]).toBe(v)
  }
}

describe('properties set before upgrade reach the accessor', () => {
  it('the kinetic entry point still exports the shared helper', () => {
    expect(kineticUpgradeProperty).toBe(upgradeProperty)
  })

  it('<convey-offer>: a gate set before definition blocks the act', () => {
    const gate = new ConveyGate('email', () => false)
    const props = { gate, shape: ConveyShape.Small }
    document.body.innerHTML = ''
    const el = upgradeAfterAssigning(ConveyOfferElement, props, '<span slot="invite">Send</span>')
    expectNoShadowing(el, props)

    const invoked = vi.fn()
    el.addEventListener('convey-invoke', invoked)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(invoked).not.toHaveBeenCalled()
  })

  it('<convey-expressive-offer> inherits the same upgrade', () => {
    const gate = new ConveyGate('email', () => false)
    const el = upgradeAfterAssigning(ConveyExpressiveOfferElement, { gate })
    expect(Object.prototype.hasOwnProperty.call(el, 'gate')).toBe(false)
    const invoked = vi.fn()
    el.addEventListener('convey-invoke', invoked)
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    expect(invoked).not.toHaveBeenCalled()
  })

  it('<convey-escorted>: a gate set before definition blocks the click', () => {
    const gate = new ConveyGate('email', () => false)
    const el = upgradeAfterAssigning(ConveyEscortedElement, { gate }, '<button>Send</button>')
    expectNoShadowing(el, { gate })

    const clicked = vi.fn()
    el.addEventListener('convey-click', clicked)
    el.querySelector('button')!.click()
    expect(clicked).not.toHaveBeenCalled()
  })

  it('<convey-reversal>: item and state set before definition render the residue', () => {
    const item = { id: 1 }
    const state = new ConveyReversalState([item])
    state.destroy(item)
    const props = { item, state }
    const el = upgradeAfterAssigning(ConveyReversalElement, props, '<div slot="content">Row</div>')
    expectNoShadowing(el, props)
    expect((el.shadowRoot!.querySelector('.residue') as HTMLElement).style.display).toBe('block')
  })

  it('<convey-system>: grammar', () => {
    const grammar = ConveyGrammar.Default
    const el = upgradeAfterAssigning(ConveySystemElement, { grammar })
    expectNoShadowing(el, { grammar })
  })

  it('<convey-act-text>: a registry set before definition is the one practice is recorded in', () => {
    const registry = new ConveyPracticeRegistry()
    const el = upgradeAfterAssigning(ConveyActTextElement, { registry })
    el.setAttribute('text', 'open')
    expectNoShadowing(el, { registry })
    ;(el.shadowRoot!.querySelector('.marker') as HTMLElement).click()
    expect(registry.operationCount(el)).toBe(1)
  })

  it('<convey-design>: lines and the rest render', () => {
    const props = {
      lines: [{ text: 'Hello', level: 'title' as const }],
      fullWidthSp: 300,
      baseSizeSp: 16,
      ratio: ConveyDesignSolver.DEFAULT_RATIO,
      color: 'rgb(1, 2, 3)',
      measure: ConveyDesignSolver.naturalWidth,
    }
    const el = upgradeAfterAssigning(ConveyDesignElement, props)
    expectNoShadowing(el, props)
    expect(el.shadowRoot!.textContent).toContain('Hello')
  })

  it('<convey-design-page>: blocks and the rest render', () => {
    const props = {
      blocks: [[{ text: 'Page', level: 'title' as const }]],
      fullWidthSp: 300,
      baseSizeSp: 16,
      ratio: ConveyDesignSolver.DEFAULT_RATIO,
      color: 'rgb(1, 2, 3)',
      blockSpacingPx: 8,
      measure: ConveyDesignSolver.naturalWidth,
    }
    const el = upgradeAfterAssigning(ConveyDesignPageElement, props)
    expectNoShadowing(el, props)
    expect(el.shadowRoot!.textContent).toContain('Page')
  })

  it('<convey-switch>: checked and value set before definition reach the attributes', () => {
    const el = upgradeAfterAssigning(ConveySwitchElement, { checked: true, value: 'yes' })
    expectNoShadowing(el, { checked: true, value: 'yes' })
    expect(el.getAttribute('checked')).not.toBeNull()
    expect(el.getAttribute('aria-checked')).toBe('true')
    expect(el.getAttribute('value')).toBe('yes')
  })

  it('<convey-switch>: a gate set before definition still gates the toggle', () => {
    const gate = new ConveyGate('plan', () => false)
    const el = upgradeAfterAssigning(ConveySwitchElement, { gate })
    expectNoShadowing(el, { gate })
    el.setAttribute('auto', '')
    el.click()
    expect(el.hasAttribute('checked')).toBe(false)
  })
})
