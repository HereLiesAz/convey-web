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

export {
  ConveyPracticeRegistry, conveyPracticeDecay, decayed, conveyPracticedAffordance,
  providePracticeRegistry, nearestPracticeRegistry,
} from './practice.js'

export {
  ConveyState, ConveyStates, ConveyStateController, SETTLE_MILLIS,
  isConveyState, parseConveyState, isTransient, acceptsAct, labelForState, parseConveyLabels,
  conveyInPlaceReason, conveyStateDescription, conveyFieldSubmit, refuseMillis, yieldPeriodMillis, yieldMaxMotion,
} from './state.js'
export type { ConveyLabels, ConveyFieldSubmit } from './state.js'

export {
  applyStateMotion, applyYieldFill, applyInputYieldPulse, attachFocusRing,
  refuseShakeSteps, refuseShakeDurations, refuseShakeKeyframes, stateScale, stateLean,
  BLOCKED_LEAN_PX, REFUSE_SHAKE_AMPLITUDE_PX, PRESSED_SCALE, SETTLED_OVERSHOOT_SCALE, YIELDING_SCALE, INPUT_PULSE_LOW,
} from './state-motion.js'
export type { ConveyStateMotionOptions, ConveyStateMotionHandle } from './state-motion.js'

export { ConveyStatefulElement } from './stateful.js'

export { ConveyInputMessageElement } from './input-message.js'

export { ConveyStateHostElement } from './state-host.js'
export type { ConveyStateTarget } from './state-host.js'

export {
  ConveyTellElement, ConveyTellJobs, ConveyTellGestures,
  tellFrame, tellDecay, tellShouldTeach, tellDirection, tellDotPosition, tellDescription,
  TELL_DOT_RADIUS, TELL_DOT_INSET, TELL_NUDGE, TELL_REPLAY_DELAY_MS, TELL_TRAVEL_FRACTION,
} from './tell.js'
export type { ConveyTellGesture, TellFrame } from './tell.js'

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

// -- Slider (parity with convey's ConveySlider, see docs/SLIDER.md) --
export { ConveyWiggleRegistry, sharedWiggleRegistry, provideWiggleRegistry, nearestWiggleRegistry, conveyWiggleWaitMillis, CONVEY_WIGGLE_MIN_WAIT_MS, CONVEY_WIGGLE_MAX_WAIT_MS } from './wiggle.js'
export {
  ConveySliderElement, ConveySliderJobs,
  conveySliderNormalizeLocks, conveySliderSnap, conveySliderResolve, conveySliderFraction, conveySliderValueAt,
  conveySliderKeyDelta, conveySliderElasticPx, conveySliderIsFullyBlocked, conveySliderStateDescription,
  conveySliderTellPlays, conveySliderDecimals, conveySliderDefaultLabel, conveySliderSteps,
  conveySliderTitleAtMinEnd, conveySliderTitleEnd, conveySliderTitleStart, conveySliderHandleCentre, conveySliderTitleCentre, conveySliderAlong,
  CONVEY_SLIDER_TELL_LIMIT, CONVEY_SLIDER_ELASTIC_MAX_PX, CONVEY_SLIDER_TELL_TRAVEL_PX, CONVEY_SLIDER_WIGGLE_TRAVEL_PX,
  CONVEY_SLIDER_LOCK_BAND_PX, CONVEY_SLIDER_DEFAULT_LENGTH_PX, CONVEY_SLIDER_TELL_DELAY_MS, CONVEY_SLIDER_HELD_SCALE,
  CONVEY_SLIDER_TOUCH_SLOP_PX,
} from './components/slider.js'
export type {
  ConveySliderRange, ConveySliderResolution, ConveySliderPoint, ConveySliderOrientation, ConveySliderTitle,
  ConveySliderChangeDetail, ConveySliderLockedDetail, ConveySliderWiggleDetail,
} from './components/slider.js'
// -- Inputs: the field, stepper, choice and hold (see docs/INPUTS.md) --
export {
  ConveyFieldElement,
  conveyFieldLook,
  conveyFieldAcceptsInput,
  ConveyDefaultMaskCharacter,
  ConveyDefaultRevealLabels,
  conveyRevealLabels,
  conveyRevealDescription,
  conveyMaskAppendedOne,
  conveyMaskRevealStart,
  conveyMaskRevealMillis,
  conveyMaskText,
} from './field.js'
export type { ConveyFieldLook, ConveyRevealLabels } from './field.js'
export {
  ConveyStepperElement, ConveyStepRefusals,
  stepperResolve, stepperRollDirection, stepperMessage, stepperDescription, stepperRangeSteps,
} from './stepper.js'
export type { ConveyStepRefusal, ConveyStepRange, ConveyStepOutcome } from './stepper.js'
export {
  ConveyChoiceElement, ConveyChoiceOptionElement,
  conveyChoiceOptionBlocked, conveyChoiceOptionReason, conveyChoiceTap, conveyChoiceCoerceSelection, conveyChoiceRowMotion,
} from './choice.js'
export type { ConveyChoiceMode, ConveyChoiceOption, ConveyChoiceTap } from './choice.js'
export {
  ConveyHoldElement, ConveyHoldTimer,
  holdPressDecision, holdProgress, holdActionName, holdFaceLabel, holdUndoLabel, holdStatus,
} from './hold.js'
export type { ConveyHoldPress, ConveyHoldOutcome } from './hold.js'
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
// --- Tranche C1: the commitment elements (Ledger, Checkpoint, Staging, Seal, Receipt, Sweep) ---
export { ConveyLedgerElement, ConveyLedgerState, ConveyLedgerJobs, conveyLedgerSummary } from './ledger.js'
export type { ConveyLedgerEntry } from './ledger.js'
export {
  ConveyCheckpointElement,
  ConveyCheckpointState,
  ConveyCheckpointJobs,
  conveyCheckpointBadge,
  conveyCheckpointStateDescription,
  conveyCheckpointTone,
} from './checkpoint.js'
export type { ConveyCheckpointStage } from './checkpoint.js'
export {
  ConveyStagingElement,
  ConveyStagingState,
  ConveyStagingJobs,
  conveyStagingPartition,
  conveyStagingAnnouncement,
  conveyStagingHeldLabel,
} from './staging.js'
export type { ConveyStagingItem, ConveyStagingResolveDetail } from './staging.js'
export {
  ConveySealElement,
  ConveySealState,
  ConveySealJobs,
  conveySealDurationMillis,
  conveySealProgress,
  SEAL_STEP_MS,
} from './seal.js'
export type { ConveySealDetail, ConveySealInertia } from './seal.js'
export {
  ConveyReceiptElement,
  ConveyReceiptState,
  ConveyReceiptJobs,
  conveyReceiptDescription,
  conveyReceiptShowsUndo,
} from './receipt.js'
export type { ConveyReceiptPhase } from './receipt.js'
export { ConveySweepElement, ConveySweepState, ConveySweepJobs, conveySweepRowPadding, conveySweepFrontRadius } from './sweep.js'
export type { ConveyPosture, ConveySweepSeed, ConveySweepFrontPhase, ConveySweepChangeDetail } from './sweep.js'
// --- end Tranche C1 ---
// ── Tranche C2: the master-detail inventions (docs/INVENTIONS-C2.md) ────────────────────────────
export {
  ConveyPleatElement,
  ConveyPleatState,
  ConveyPleatJobs,
  conveyPleatNextDepth,
  isConveyPleatDepth,
  providePleatState,
  nearestPleatState,
} from './pleat.js'
export type { ConveyPleatDepth, ConveyPleatChangeDetail } from './pleat.js'
export {
  ConveyBenchElement,
  ConveyBenchState,
  ConveyBenchJobs,
  conveyBenchDescription,
  conveyBenchSlotDescription,
} from './bench.js'
export type { ConveyBenchItem, ConveyBenchChangeDetail, ConveyBenchReleaseDetail } from './bench.js'
export { ConveyReturnPinElement, ConveyReturnPinState, ConveyReturnPinJobs, conveyReturnPinDescription } from './return-pin.js'
export type { ConveyReturnPinEntry, ConveyReturnPinReturnDetail, ConveyReturnPinChangeDetail } from './return-pin.js'
export {
  ConveyBatonElement,
  ConveyBatonState,
  ConveyBatonJobs,
  conveyBatonInterpolatedRect,
  conveyBatonAnnouncement,
  isConveyBatonDocked,
} from './baton.js'
export type {
  ConveyBatonPhase,
  ConveyBatonItem,
  ConveyBatonRect,
  ConveyBatonItemDetail,
  ConveyBatonChangeDetail,
} from './baton.js'
export { ConveyThreadElement, ConveyThreadState, ConveyThreadJobs, conveyThreadScale } from './thread.js'
export type { ConveyThreadLink, ConveyThreadPosture, ConveyThreadChangeDetail } from './thread.js'
// ── end tranche C2 ──────────────────────────────────────────────────────────────────────────────
// ── Tranche C4: authoring elements (margin, fidelity, scope, graft, nucleation, burn) ──
export { ConveyMarginElement, ConveyMarginState, ConveyMarginJobs, marginTickText, marginTickLabel, marginNoteText, marginIsOpen } from './margin.js'
export type { ConveyMarginNote, ConveyMarginToggleDetail } from './margin.js'
export { ConveyFidelityElement, ConveyFidelityState, ConveyFidelityJobs, fidelityLabelText, fidelityDescription } from './fidelity.js'
export type { ConveyFidelityChangeDetail } from './fidelity.js'
export { ConveyScopeElement, ConveyScopeBlockElement, ConveyScopeState, ConveyScopeJobs, scopeBlockState } from './scope.js'
export type { ConveyScopeBlockState } from './scope.js'
export {
  ConveyGraftSeamElement, ConveyGraftElement, ConveyGraftState, ConveyGraftJobs, conveyGraftRelocate, graftSeamText, graftSeamDescription,
  ConveyGraftGhostElement, ConveyGraftBannerElement, graftGhostText, graftBannerText, graftBannerReturnText, graftBannerReturnDescription,
} from './graft.js'
export type { ConveyGraftPayload, ConveyGraftEventDetail, ConveyGraftReturnDetail } from './graft.js'
export {
  ConveyNucleationElement, ConveyNucleationState, ConveyNucleationJobs, conveyNucleationRadius, nucleationRingAlpha, nucleationTintAlpha,
  nucleationAnnouncement,
} from './nucleation.js'
export type { ConveyNucleationPhase, ConveyNucleationPoint, ConveyNucleationBounds } from './nucleation.js'
export {
  ConveyBurnElement, ConveyBurnState, ConveyBurnJobs, conveyBurnPartition, conveyBurnAnnouncement, conveyBurnStripText,
} from './burn.js'
export type { ConveyBurnItem, ConveyBurnEventDetail } from './burn.js'
// ── Parity tranche C, group C3: lens, shortlist, tradeoff, delta, horizon line, strata ──
export {
  ConveyLensElement, ConveyLensState, ConveyLensJobs, lensScale, LENS_HIGHLIGHT_SCALE, LENS_RECEDE_SCALE,
} from './lens.js'
export type { ConveyLensChangeDetail } from './lens.js'
export {
  ConveyShortlistElement, ConveyShortlistState, ConveyShortlistJobs, shortlistDescription, SHORTLIST_GHOST_WINDOW_MS,
} from './shortlist.js'
export type { ConveyShortlistItem, ConveyShortlistChangeDetail } from './shortlist.js'
export {
  ConveyTradeoffElement, ConveyTradeoffState, ConveyTradeoffJobs, conveyTradeoffRank, tradeoffNextWeight, TRADEOFF_MAX_WEIGHT,
} from './tradeoff.js'
export type { ConveyTradeoffAxis, ConveyTradeoffRanked, ConveyTradeoffChangeDetail } from './tradeoff.js'
export {
  ConveyDeltaElement, ConveyDeltaState, ConveyDeltaJobs, conveyDeltaText, conveyDeltaReading, conveyDeltaFavorable, DELTA_SAME_THRESHOLD,
} from './delta.js'
export {
  ConveyHorizonLineElement, ConveyHorizonLineState, ConveyHorizonLineJobs, conveyHorizonPartition, horizonLabel,
} from './horizon-line.js'
export type { ConveyHorizonExpandDetail } from './horizon-line.js'
export {
  ConveyStrataElement, ConveyStrataState, ConveyStrataJobs, strataScale, strataDescription, STRATA_FANNED_SCALE,
} from './strata.js'
export type { ConveyStratum, ConveyStrataChangeDetail } from './strata.js'
// ── end C3 ──
// ── Parity tranche B, group B4: tabs, rail, fab, morph control (see docs/NAVIGATION.md) ──
export {
  ConveyTabsElement, ConveyTabElement, TABS_INDICATOR_LEAN_DP, TABS_PANEL_LEAN_DP, TABS_PULL_MILLIS,
  conveyTabBlocked, tabPress, tabsClampSelected, tabsBlockedTarget, tabsLeanDirection, tabsIndicatorLeanDp, tabsPanelLeanDp,
  tabsWhy, tabsVisiblePanels,
} from './tabs.js'
export type { ConveyTabItem, ConveyTabPress } from './tabs.js'
export {
  ConveyRailElement, ConveyRailStepElement, ConveyRailRoles,
  railNodeRole, railClampCurrent, railSegmentFilled, railNodeState, railFirstBlocker, railPressDecision, railBlockedReason,
  railSummary, railNodeDescription,
} from './rail.js'
export type { ConveyRailStep, ConveyRailRole, ConveyRailPress } from './rail.js'
export { ConveyFabElement, ConveyFabActionElement, FAB_COLOR_SPRING, FAB_ACTIONS_IN } from './fab.js'
export type { ConveyFabAction } from './fab.js'
export { ConveyMorphControlElement } from './morph-control.js'
// ── end B4 ──
// -- B3 overlays: notice, sheet, menu, disclosure (see docs/OVERLAYS.md): begin --
export { focusShowsRing } from './state-motion.js'
export {
  ConveyNoticeElement, ConveyNoticeLooks,
  noticeLook, noticeText, noticeEscalationDelay, noticeMotionState, noticeAssertive, noticeStateDescription,
  noticeAction, noticeDotVisible, noticeDotDescription,
} from './notice.js'
export type { ConveyNoticeLook, ConveyNoticeAction } from './notice.js'
export {
  ConveySheetElement, SHEET_DEFAULT_ORIGIN, SHEET_ARRIVAL_SHARE,
  conveySheetDismissAction, conveySheetRevealRadius, conveySheetOriginPx, conveySheetStateDescription, parseSheetOrigin,
} from './sheet.js'
export type { ConveySheetDismissAction, ConveySheetPoint, ConveySheetBox } from './sheet.js'
export {
  ConveyMenuElement, ConveyMenuItemElement,
  conveyMenuCanOpen, conveyMenuTriggerAction, conveyMenuShouldToggle, conveyMenuItemAction, conveyMenuItemGlyph,
  conveyMenuItemReason, conveyMenuItemStateDescription, conveyMenuTriggerDescription, conveyMenuControlHeight,
  conveyMenuRiseDp, conveyMenuPopupOffset, conveyMenuPressAction, conveyMenuLevel, conveyMenuBack, conveyMenuIndentPx,
  conveyMenuRailLetter, conveyMenuRailPopupOffset,
} from './menu.js'
export type {
  ConveyMenuDirection, ConveyMenuItem, ConveyMenuTriggerAction, ConveyMenuItemAction, ConveyMenuGlyph, ConveyMenuRect, ConveyMenuNested, ConveyMenuUnfold,
} from './menu.js'
export {
  ConveyDisclosureElement,
  conveyDisclosurePhase, conveyDisclosurePress, conveyDisclosureCaption, conveyDisclosureStateDescription,
  conveyDisclosureHeaderHeight, conveyDisclosureToggle,
} from './disclosure.js'
export type { ConveyDisclosurePhase, ConveyDisclosureAction } from './disclosure.js'
export {
  conveyPressedMotionState, conveyStaggerProgress, conveyStaggerTerms, ConveyDensityHeights,
} from './overlay-support.js'
// -- B3 overlays: end --
