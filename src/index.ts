import './styles.css'

export {
  ConveyMotion,
  isElastic,
  isCriticallyDamped,
  estimatedDurationMs,
  springToLinearEasing,
  toCss,
  safeAnimate,
  animateChange,
  ConveyMotionPolicy,
} from './tokens/motion.js'
export type { AnimationSpec, SpringSpec, TweenSpec, SnapSpec, ConveyMotionLevel } from './tokens/motion.js'

export { whenContextReady } from './context.js'

export {
  ConveyShape, shapeScale, escalate, deescalate, applyShape,
  ConveyShapeSets, shapeSet, isPillSet, shapeVariables, followShape, shapeSetVariables, parseShape, parseShapeSet, resolveShape,
} from './tokens/shape.js'
export type { ConveyShapeToken, ConveyShapeSet } from './tokens/shape.js'

export { ConveyExpressiveShape } from './tokens/expressive-shape.js'

export { ConveyExpressiveType, step as expressiveTypeStep, applyExpressiveType } from './tokens/expressive-type.js'
export type { ConveyExpressiveTextStyle } from './tokens/expressive-type.js'

export {
  ConveyColor, ConveyColorVar, cssVariables, toCssVariableBlock, containerFor, contentFor, resolvePalette, colorRoleOf,
} from './tokens/color.js'
export type { ConveyPalette, ConveyColorRole } from './tokens/color.js'

export { ConveySize } from './tokens/size.js'

export { ConveyType, ConveyTypeAxes, ConveyTypePreset, ConveyTypeWidthCondensed, fontVariationSettings, toFontFaceCss } from './tokens/type.js'
export type { ConveyTypeAxis, ConveyTypeVariation } from './tokens/type.js'

export {
  ConveyWeightRegistry,
  ConveyViolationError,
  ConveyWeightElement,
  ConveyWeightLadder,
  demoteConveyWeight,
  isConveyWeight,
  parseConveyWeight,
  provideWeightRegistry,
  nearestWeightRegistry,
} from './weight.js'
export type { ConveyWeight, ConveyWeightListener } from './weight.js'

export { ConveyGrammar, ConveyGrammarBuilder, buildConveyGrammar } from './grammar.js'
export type { GrammarEntry } from './grammar.js'

export { ConveySystemElement, grammarOf } from './system.js'

export {
  ConveyGate,
  ConveyEscortRegistry,
  ConveyGateLocationElement,
  ConveyEscortedElement,
  provideEscortRegistry,
  nearestEscortRegistry,
} from './escort.js'

export { ConveyReversalState, ConveyReversalElement } from './reversal.js'

export { ConveyYieldElement } from './yield.js'

export { ConveyMigrationElement } from './migration.js'

export {
  ConveyAct,
  ConveyActGate,
  ConveyPlace,
  ConveyActSignatures,
  ConveyActMeanings,
  verbOf,
  signatureOf,
  reducedSignature,
  meaningOf,
  baseWeightOf,
  actWeightOf,
  resolveActEmphasis,
  reversalWindowMillis,
  defaultReversalWindows,
} from './act.js'
export type {
  ConveyActScope,
  ConveyActEmphasis,
  ConveyConsequence,
  ConveyConsequences,
  ConveyConsequenceKind,
  ConveyActVerb,
  ConveyActAnchor,
  ConveyActSignature,
  ConveyActWeight,
  ConveyReversalWindows,
} from './act.js'

export { ConveyOfferElement } from './offer.js'
export type { ConveyOfferPhase, ConveyOfferInvokeDetail } from './offer.js'

export { ConveyFuseElement, ConveyFuseJobs, fuseLengthMillis, nearestFuse } from './fuse.js'
export type { ConveyFuseState, ConveyFuseEventDetail } from './fuse.js'

export { ConveyShoalElement, ConveyShoalJobs, shoalLean, ghostThickness } from './shoal.js'
export type {
  ConveyShoalSelectReason,
  ConveyShoalSelectDetail,
  ConveyShoalCommitDetail,
  ConveyShoalBox,
  ConveyShoalLean,
  ConveyShoalLeanOptions,
  ConveyGhostThicknessOptions,
} from './shoal.js'

export { ConveyActRegistry, provideActRegistry, nearestActRegistry } from './act-registry.js'
export type { ConveyActEntry } from './act-registry.js'

export {
  ConveySummonsElement,
  ConveySummonsJobs,
  SUMMONS_DEFAULT_SHORTCUT,
  summonsMatch,
  summonsShortcutMatches,
  summonsTermsOf,
  summonsWords,
} from './summons.js'
export type {
  ConveySummonsResolver,
  ConveySummonsChangeDetail,
  ConveySummonEventDetail,
  ConveySummonsCandidate,
  ConveySummonsMatch,
  ConveySummonsKey,
} from './summons.js'

export { ConveyTetherElement, ConveyTetherJobs, tetherGeometry, PULL_BACK_PX } from './tether.js'
export type {
  ConveyTetherState,
  ConveyTetherEventDetail,
  ConveyTetherPoint,
  ConveyTetherBox,
  ConveyTetherGeometry,
} from './tether.js'
export {
  ConveyScrubFieldElement,
  ConveyScrubFieldJobs,
  scrubMetrics,
  scrubCompatible,
  scrubConstrain,
  scrubTravel,
  scrubResolve,
  scrubValueFor,
  scrubAllows,
  scrubKeySteps,
  scrubDecimals,
  scrubGridDecimals,
  scrubFormat,
  scrubParse,
  scrubCommit,
  scrubTetherColor,
  scrubArrivalFraction,
  SCRUB_LINGER_MS,
} from './components/scrub-field.js'
export type {
  ConveyScrubAxis,
  ConveyScrubDirection,
  ConveyScrubShape,
  ConveyScrubSize,
  ConveyScrubMetrics,
  ConveyScrubPoint,
  ConveyScrubChangeDetail,
  ConveyScrubKey,
  ConveyScrubCommit,
} from './components/scrub-field.js'

export {
  ConveyApertureElement,
  ConveyApertureJobs,
  ConveyApertureRequesters,
  APERTURE_ANGLES,
  APERTURE_PIN,
  apertureOpening,
  apertureLabel,
  apertureReason,
  isPermissionDenial,
} from './aperture.js'
export type { ConveyApertureState, ConveyApertureRefuseDetail } from './aperture.js'

export {
  ConveyUnderstudyElement,
  ConveyUnderstudyJobs,
  UNDERSTUDY_GHOST_PX,
  UNDERSTUDY_REST_OPACITY,
  growFrom,
  understudyReading,
} from './understudy.js'
export type { ConveyUnderstudyState } from './understudy.js'

export { ConveyDogEarElement, ConveyDogEarJobs, dogEarSize, cloneDraft, TEAR_PX } from './dog-ear.js'
export type { ConveyDogEarState, ConveyDogEarDetail, ConveyDogEarChangeDetail, ConveyDogEarFoldOptions } from './dog-ear.js'

export {
  ConveyPalimpsestElement,
  ConveyPalimpsestJobs,
  palimpsestDiff,
  palimpsestOffsets,
  REGISTER_FRACTION,
} from './palimpsest.js'
export type {
  ConveyPalimpsestVersion,
  ConveyPalimpsestSide,
  ConveyPalimpsestState,
  ConveyPalimpsestDetail,
  ConveyPalimpsestOffset,
} from './palimpsest.js'

export {
  ConveyOriginRegistry,
  ConveyOriginElement,
  ConveyEnterElement,
  provideOriginRegistry,
  nearestOriginRegistry,
} from './enter.js'

export {
  ConveyEmploymentRegistry,
  ConveyEmploymentElement,
  ConveyJobs,
  isConveyJob,
  provideEmploymentRegistry,
  nearestEmploymentRegistry,
} from './employment.js'
export type { ConveyJob } from './employment.js'

export { ConveyPracticeRegistry, conveyPracticeDecay, decayed, conveyPracticedAffordance } from './practice.js'

export { ConveyActTextElement } from './decoration.js'

export { ConveyScrollParallax, ConveyScrollParallaxController } from './scroll-parallax.js'
export type { ConveyParallaxDirection, ConveyScrollParallaxItem } from './scroll-parallax.js'

export { ConveyAffordance, applyConveyAffordance, ConveyAffordanceElement, conveyInert } from './affordance.js'
export type { ConveyAffordanceKind, ConveyAffordanceHandle } from './affordance.js'

export { conveyRipple, conveyPress, conveyLongPress, conveySwipe } from './interaction.js'
export type { ConveyInteractionHandle, ConveySwipeDirection } from './interaction.js'

export {
  conveyScaleOnPress,
  conveyLiftOnHover,
  conveyRotateOnHover,
  conveyScaleIn,
  conveySlideIn,
} from './transform.js'
export type { ConveyTransformHandle } from './transform.js'

export { ConveyMorphController } from './morph.js'

export { ConveyLife, applyConveyLife, triggerConveyLifeBurst } from './life.js'
export type { ConveyLifeProfile, ConveyLifeHandle } from './life.js'

export { ConveyBadgeElement } from './components/badge.js'
export { ConveyChipElement } from './components/chip.js'
export { ConveySwitchElement } from './components/switch.js'
export { ConveyAvatarElement } from './components/avatar.js'
export { ConveyListItemElement } from './components/list-item.js'
export { ConveyCardElement } from './components/card.js'

export { ConveyDesignElement, ConveyDesignPageElement, ConveyDesignSolver, columnWidth, createDomMeasurer } from './components/design.js'
export type {
  ConveyDesignLevel,
  ConveyDesignAlignment,
  ConveyDesignMotion,
  ConveyDesignColumn,
  ConveyDesignLine,
  ConveyDesignAxes,
  ConveyDesignSolvedLine,
  ConveyDesignMeasure,
} from './components/design.js'
export { ConveySegmentedControlElement } from './components/segmented-control.js'
export { ConveyTopBarElement } from './components/top-bar.js'
export { ConveyNavigationBarElement } from './components/navigation-bar.js'

export {
  ConveyExpressiveBadgeElement,
  ConveyExpressiveCompoundBadgeElement,
  ConveyExpressiveTileElement,
  accentWeightFor,
} from './components/expressive-badge.js'
export { ConveyExpressiveOfferElement } from './components/expressive-offer.js'

// ── Parity tranche C, group C5: chemistry, sieve, tug, prose, attention grid, topographical layout ──
export {
  ConveyChemistryElement, ConveyChemistryState, ConveyChemistryJobs, conveyChemistryAnnouncement,
} from './chemistry.js'
export type {
  ConveyValence, ConveyReaction, ConveyDropOutcome, ConveyChemistryDropDetail, ConveyRect, ConveyPoint,
} from './chemistry.js'
export {
  ConveySieveElement, ConveySieveState, ConveySieveJobs, conveySieveYield, SIEVE_GHOST_WINDOW_MS,
} from './sieve.js'
export type {
  ConveyFacetSpec, ConveyFacetEvaluation, ConveySievePressResult, ConveySieveChangeDetail,
} from './sieve.js'
export {
  ConveyTugElement, ConveyTugState, ConveyTugJobs, conveyTugOffset, conveyTugAnnouncement,
  TUG_HOVER_TENSION, TUG_PRESS_TENSION, TUG_MAX_DISPLACEMENT_PX,
} from './tug.js'
export type { ConveyTugLink, ConveyTugPoint, ConveyTugThreadLink, ConveyTugJumpDetail } from './tug.js'
export {
  ConveyProseElement, ConveyProseJobs, conveyProseStepQuantity, conveyProsePlainText, proseLiteral, proseChoice,
  proseQuantity, proseAction, proseChoiceLabel, proseChoiceNextIndex, proseQuantityText, PROSE_DRAG_STEP_PX,
} from './prose.js'
export type {
  ConveyProseToken, ConveyProseLiteral, ConveyProseChoice, ConveyProseQuantity, ConveyProseAction,
  ConveyProseRange, ConveyProseChangeDetail,
} from './prose.js'
export {
  ConveyAttentionGridElement, ConveyAttentionGridState, attentionOriginInsets, attentionColumns, attentionSpan,
} from './attention-grid.js'
export type { ConveyInsets, ConveyBox, ConveyAttentionEventDetail } from './attention-grid.js'
export {
  ConveyTopographicalLayoutElement, ConveyTopographicalPaths, placeTopographicalWords, topographicalWords,
  topographicalCategoryOf, setTopographicalResolver,
} from './topographical-layout.js'
export type {
  ConveyTopographicalPath, ConveyTopographicalCategoryName, PlacedWord, ConveyIntOffset, ConveyIntSize,
  ConveyTopographicalPlacement, ConveyTopographicalChangeDetail,
} from './topographical-layout.js'
// ── end C5 ──
