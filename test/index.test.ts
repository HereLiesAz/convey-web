import { describe, expect, it } from 'vitest'
import * as api from '../src/index.js'

// Nothing else imports the package entry point, so a missing or misspelt re-export (or an
// element a module forgot to define) would otherwise only show up in a consumer's build.
describe('package entry point (src/index.ts)', () => {
  it('registers every custom element it ships', () => {
    const tags = [
      'convey-weight', 'convey-system', 'convey-gate-location', 'convey-escorted', 'convey-reversal',
      'convey-yield', 'convey-migration', 'convey-offer', 'convey-origin', 'convey-enter',
      'convey-employment', 'convey-act-text', 'convey-affordance', 'convey-badge', 'convey-chip',
      'convey-switch', 'convey-avatar', 'convey-list-item', 'convey-card', 'convey-design',
      'convey-design-page', 'convey-segmented-control', 'convey-top-bar', 'convey-navigation-bar',
      'convey-expressive-badge', 'convey-expressive-compound-badge', 'convey-expressive-tile',
      'convey-expressive-offer', 'convey-fuse', 'convey-shoal', 'convey-summons', 'convey-tether',
      'convey-scrub-field',
      'convey-dog-ear', 'convey-palimpsest',
      'convey-state-host', 'convey-tell', 'convey-input-message',
    ]
    for (const tag of tags) expect(customElements.get(tag), tag).toBeDefined()
  })

  it('each tag maps to the class the entry point exports for it', () => {
    expect(customElements.get('convey-switch')).toBe(api.ConveySwitchElement)
    expect(customElements.get('convey-offer')).toBe(api.ConveyOfferElement)
    expect(customElements.get('convey-system')).toBe(api.ConveySystemElement)
    expect(customElements.get('convey-expressive-offer')).toBe(api.ConveyExpressiveOfferElement)
    expect(customElements.get('convey-fuse')).toBe(api.ConveyFuseElement)
    expect(customElements.get('convey-shoal')).toBe(api.ConveyShoalElement)
    expect(customElements.get('convey-summons')).toBe(api.ConveySummonsElement)
    expect(customElements.get('convey-tether')).toBe(api.ConveyTetherElement)
    expect(customElements.get('convey-scrub-field')).toBe(api.ConveyScrubFieldElement)
    expect(customElements.get('convey-dog-ear')).toBe(api.ConveyDogEarElement)
    expect(customElements.get('convey-palimpsest')).toBe(api.ConveyPalimpsestElement)
    expect(customElements.get('convey-state-host')).toBe(api.ConveyStateHostElement)
    expect(customElements.get('convey-tell')).toBe(api.ConveyTellElement)
    expect(customElements.get('convey-input-message')).toBe(api.ConveyInputMessageElement)
    expect(customElements.get('convey-tell')!.prototype).toBeInstanceOf(api.ConveyStatefulElement)
  })

  it('exports the runtime vocabulary a consumer is told about', () => {
    const names = [
      'ConveyMotion', 'ConveyMotionPolicy', 'animateChange', 'safeAnimate', 'whenContextReady',
      'ConveyShape', 'ConveyShapeSets', 'parseShapeSet', 'shapeSetVariables', 'ConveyExpressiveShape', 'ConveyColor', 'ConveyColorVar', 'resolvePalette', 'ConveySize', 'ConveyType',
      'ConveyWeightRegistry', 'ConveyViolationError', 'isConveyWeight', 'parseConveyWeight',
      'ConveyGrammar', 'ConveyEscortRegistry', 'ConveyGate', 'ConveyReversalState',
      'ConveyEmploymentRegistry', 'ConveyJobs', 'isConveyJob', 'ConveyPracticeRegistry',
      'ConveyScrollParallaxController', 'ConveyAffordance', 'applyConveyAffordance',
      'conveyRipple', 'conveyPress', 'conveyLongPress', 'conveySwipe', 'conveyLiftOnHover',
      'ConveyMorphController', 'ConveyLife', 'applyConveyLife', 'ConveyDesignSolver',
      'fuseLengthMillis', 'ConveyFuseJobs', 'nearestFuse', 'shoalLean', 'ghostThickness', 'ConveyShoalJobs',
      'ConveyActRegistry', 'nearestActRegistry', 'summonsMatch', 'summonsTermsOf', 'ConveySummonsJobs',
      'tetherGeometry', 'ConveyTetherJobs', 'PULL_BACK_PX',
      'dogEarSize', 'cloneDraft', 'ConveyDogEarJobs', 'TEAR_PX',
      'palimpsestDiff', 'palimpsestOffsets', 'ConveyPalimpsestJobs', 'REGISTER_FRACTION',
      'ConveyState', 'ConveyStates', 'ConveyStateController', 'parseConveyState', 'isTransient', 'acceptsAct',
      'labelForState', 'parseConveyLabels', 'conveyInPlaceReason', 'conveyStateDescription', 'conveyFieldSubmit',
      'applyStateMotion', 'applyYieldFill', 'applyInputYieldPulse', 'attachFocusRing', 'refuseShakeSteps',
      'refuseShakeDurations', 'ConveyStatefulElement', 'ConveyTellJobs', 'tellFrame', 'tellDecay',
      'tellShouldTeach', 'tellDotPosition', 'providePracticeRegistry', 'nearestPracticeRegistry',
    ]
    for (const name of names) expect((api as Record<string, unknown>)[name], name).toBeDefined()
  })

  it('does not leak the kinetic entry point into the main bundle', () => {
    expect(customElements.get('convey-kinetic-text')).toBeUndefined()
    expect((api as Record<string, unknown>).ConveyVerbLexicon).toBeUndefined()
    expect((api as Record<string, unknown>).conveyVerbResolver).toBeUndefined()
  })

  it('the exported motion policy is the same instance the components consult', async () => {
    const { ConveyMotionPolicy } = await import('../src/tokens/motion.js')
    expect(api.ConveyMotionPolicy).toBe(ConveyMotionPolicy)
  })
})
