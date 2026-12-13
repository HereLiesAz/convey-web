import { describe, expect, it } from 'vitest'
import * as api from '../src/index.js'

describe('the navigation elements (src/index.ts)', () => {
  it('registers every tag and maps it to the exported class', () => {
    expect(customElements.get('convey-tabs')).toBe(api.ConveyTabsElement)
    expect(customElements.get('convey-tab')).toBe(api.ConveyTabElement)
    expect(customElements.get('convey-rail')).toBe(api.ConveyRailElement)
    expect(customElements.get('convey-rail-step')).toBe(api.ConveyRailStepElement)
    expect(customElements.get('convey-fab')).toBe(api.ConveyFabElement)
    expect(customElements.get('convey-fab-action')).toBe(api.ConveyFabActionElement)
    expect(customElements.get('convey-morph-control')).toBe(api.ConveyMorphControlElement)
  })

  it('tabs and the rail are stateful elements; the fab and the morph control take no state, as in convey', () => {
    expect(customElements.get('convey-tabs')!.prototype).toBeInstanceOf(api.ConveyStatefulElement)
    expect(customElements.get('convey-rail')!.prototype).toBeInstanceOf(api.ConveyStatefulElement)
    expect(customElements.get('convey-fab')!.prototype).not.toBeInstanceOf(api.ConveyStatefulElement)
    expect(customElements.get('convey-morph-control')!.prototype).not.toBeInstanceOf(api.ConveyStatefulElement)
  })

  it('exports the pure functions', () => {
    for (const name of [
      'tabPress', 'tabsClampSelected', 'tabsBlockedTarget', 'tabsLeanDirection', 'tabsIndicatorLeanDp', 'tabsPanelLeanDp', 'tabsWhy',
      'tabsVisiblePanels', 'conveyTabBlocked', 'railNodeRole', 'railClampCurrent', 'railSegmentFilled', 'railNodeState',
      'railFirstBlocker', 'railPressDecision', 'railBlockedReason', 'railSummary', 'railNodeDescription',
    ] as const) {
      expect(typeof api[name], name).toBe('function')
    }
  })
})
