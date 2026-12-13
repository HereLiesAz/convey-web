import { ConveyElementBase } from './base.js'
import { ConveyStatefulElement } from './stateful.js'
import { grammarOf } from './context.js'
import { upgradeProperties } from './upgrade.js'
import { ConveyState, type ConveyLabels } from './state.js'
import { applyStateMotion, attachFocusRing, type ConveyStateMotionHandle } from './state-motion.js'
import { animateTogether, focusRingCss, meaningTiming } from './input-support.js'
import { ConveyColorVar } from './tokens/color.js'
import { followShape } from './tokens/shape.js'
import type { ConveyJob } from './employment.js'
import './input-message.js'

/**
 * One tab of a `<convey-tabs>` (convey's `ConveyTabItem`). `blockedReason`, if non-null, makes the
 * tab *Blocked*: not available yet, and this is why. It is what a screen reader hears and what the
 * bar says when the tab is pressed; the tab is never greyed out or removed from the focus order.
 */
export interface ConveyTabItem {
  readonly label: string
  /** A short count or marker drawn as a pip beside the label ("4"); part of the tab's accessible name. */
  readonly badge?: string | null
  readonly blockedReason?: string | null
}

/** Whether `item` is not available yet: it names a reason (convey's `ConveyTabItem.blocked`). */
export function conveyTabBlocked(item: ConveyTabItem): boolean {
  return item.blockedReason !== undefined && item.blockedReason !== null
}

/** How far the indicator leans toward a blocked tab, in CSS px (convey's `TABS_INDICATOR_LEAN_DP`). */
export const TABS_INDICATOR_LEAN_DP = 12

/** How far the view is pulled toward a blocked tab, in CSS px (convey's `TABS_PANEL_LEAN_DP`). */
export const TABS_PANEL_LEAN_DP = 14

/**
 * How long the pull (`blocked`) is held before the shake (`refused`) when an element with `auto`
 * handles a blocked press itself: the 400 ms of convey's own example for this sequence.
 */
export const TABS_PULL_MILLIS = 400

/** What pressing a tab does (convey's `TabPress`). */
export type ConveyTabPress =
  | { readonly kind: 'select'; readonly index: number }
  | { readonly kind: 'refuse'; readonly index: number }
  | { readonly kind: 'ignore' }

/**
 * What a press on tab `index` does (convey's `tabPress`): select an available tab that is not
 * selected yet, refuse a blocked one (it is never selected), and ignore the rest.
 */
export function tabPress(tabs: readonly ConveyTabItem[], index: number, selectedIndex: number): ConveyTabPress {
  if (!Number.isInteger(index) || index < 0 || index >= tabs.length) return { kind: 'ignore' }
  if (conveyTabBlocked(tabs[index]!)) return { kind: 'refuse', index }
  if (index === selectedIndex) return { kind: 'ignore' }
  return { kind: 'select', index }
}

/** `selectedIndex` forced into `0 until count` (0 when `count` is 0; convey's `tabsClampSelected`). */
export function tabsClampSelected(selectedIndex: number, count: number): number {
  if (count <= 0) return 0
  return Math.min(count - 1, Math.max(0, selectedIndex))
}

/**
 * The tab a Blocked/Refused bar leans toward (convey's `tabsBlockedTarget`): `blockedIndex` if given
 * and in range, otherwise the first blocked tab that is not the selected one, otherwise null.
 */
export function tabsBlockedTarget(
  tabs: readonly ConveyTabItem[],
  selectedIndex: number,
  blockedIndex: number | null | undefined,
): number | null {
  if (blockedIndex !== null && blockedIndex !== undefined && blockedIndex >= 0 && blockedIndex < tabs.length) return blockedIndex
  const found = tabs.findIndex((tab, i) => i !== selectedIndex && conveyTabBlocked(tab))
  return found < 0 ? null : found
}

/** -1, 0 or +1: which way (in index order) `target` lies from `selected`. 0 when there is no target (convey's `tabsLeanDirection`). */
export function tabsLeanDirection(selected: number, target: number | null | undefined): number {
  if (target === null || target === undefined) return 0
  return Math.min(1, Math.max(-1, target - selected))
}

/** The indicator's lean for a physical direction (+1 toward the right edge, -1 toward the left, 0 none; convey's `tabsIndicatorLeanDp`). */
export function tabsIndicatorLeanDp(physicalDirection: number): number {
  return TABS_INDICATOR_LEAN_DP * physicalDirection || 0
}

/** The view's lean: opposite sign to the indicator's, because the content slides toward the tab (convey's `tabsPanelLeanDp`). */
export function tabsPanelLeanDp(physicalDirection: number): number {
  return -TABS_PANEL_LEAN_DP * physicalDirection || 0
}

/**
 * Why the bar is blocked or refused, for `state`; null for every other state (convey's `tabsWhy`).
 * The target tab's own reason wins; otherwise the labels' `blocked` (and for `refused`, `refused`
 * first).
 */
export function tabsWhy(
  tabs: readonly ConveyTabItem[],
  target: number | null | undefined,
  labels: ConveyLabels,
  state: ConveyState,
): string | null {
  const own = target === null || target === undefined ? null : (tabs[target]?.blockedReason ?? null)
  switch (state) {
    case ConveyState.Blocked:
      return own ?? labels.blocked ?? null
    case ConveyState.Refused:
      return own ?? labels.refused ?? labels.blocked ?? null
    default:
      return null
  }
}

/**
 * Which panels to lay out while the view sits at fractional `position` (convey's
 * `tabsVisiblePanels`): every index within one panel-width of it, plus `peek` (a blocked target
 * leaned toward) when it is in range. Ascending.
 */
export function tabsVisiblePanels(position: number, count: number, peek: number | null | undefined): number[] {
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    if (Math.abs(i - position) < 1 || i === peek) out.push(i)
  }
  return out
}

/**
 * One tab's panel, written in markup inside a `<convey-tabs>`:
 *
 * ```html
 * <convey-tab label="Walls" badge="4">Four permits pending.</convey-tab>
 * <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open">Needs a Pro studio.</convey-tab>
 * ```
 *
 * Its content is the panel; its attributes are the tab: `label` (required), `badge`,
 * `blocked-reason`. The tabs element gives it `role="tabpanel"`, names it after its tab and
 * slots it into the view.
 */
export class ConveyTabElement extends ConveyElementBase {
  get label(): string {
    return this.getAttribute('label') ?? ''
  }

  get badge(): string | null {
    const badge = this.getAttribute('badge')
    return badge !== null && badge !== '' ? badge : null
  }

  get blockedReason(): string | null {
    return this.getAttribute('blocked-reason')
  }
}

/**
 * The tab a `<convey-tab>` describes, read from its attributes (not its properties: a child is upgraded
 * after its parent, so its getters may not exist yet).
 */
function tabOf(el: Element): ConveyTabItem {
  const badge = el.getAttribute('badge')
  return { label: el.getAttribute('label') ?? '', badge: badge !== null && badge !== '' ? badge : null, blockedReason: el.getAttribute('blocked-reason') }
}

const RTL = (el: Element): boolean => typeof getComputedStyle === 'function' && getComputedStyle(el).direction === 'rtl'

/**
 * Tabs: the web port of convey's `ConveyTabs`. One indicator and one view, so direction is never in
 * doubt. This replaces a tab strip whose unavailable tabs are greyed out and dead, and a panel swap
 * that cuts instead of travelling.
 *
 * ```html
 * <convey-tabs label="Studio" selected="0" auto>
 *   <convey-tab label="Sketches">Eleven drafts, two in progress.</convey-tab>
 *   <convey-tab label="Walls" badge="4">Four permits pending, one approved.</convey-tab>
 *   <convey-tab label="Archive" blocked-reason="Needs a Pro studio to open">Needs a Pro studio to open.</convey-tab>
 * </convey-tabs>
 * ```
 *
 * - The selected indicator is one persistent element. It morphs from tab to tab (`morph`), rather than a
 *   highlight appearing on the new tab and vanishing from the old one.
 * - The panels sit side by side and slide with it (`navigate`), so the person always sees which way the
 *   view went. Only the panels near the indicator are laid out (the selected one, the one it is travelling
 *   from, and a blocked target while the view leans toward it); the others are `display: none`.
 * - A tab that is not available yet (`blocked-reason`) is *Blocked*, not disabled. While `state="blocked"`
 *   the indicator and the view lean toward that tab (the pull: 12px and 14px the other way); `state="refused"`
 *   shakes the view once (`refuse`) and the bar says why, in place, in a polite live region.
 *
 * Like every Convey element it renders the state it is handed; it does not own it. The element is
 * controlled like `<convey-stepper>`: a press on an available tab fires `convey-select`
 * (`detail: { index, previous }`) and the page sets `selected`; a press on a blocked tab fires
 * `convey-blocked-press` (`detail: { index, reason }`) and the page drives `state`. With `auto` the element
 * does both itself: it selects, and for a blocked press it sets `blocked-index`, holds `blocked` for
 * `TABS_PULL_MILLIS` (400 ms), then `refuse()`s back to `rest`: convey's example sequence.
 *
 * Attributes: `selected` (the index, default 0, clamped), `blocked-index` (which tab the person was reaching
 * for; default the first blocked tab other than the selected one), `label` (the tab list's accessible name),
 * `auto`, plus the base's `state`, `labels` (`blocked` and `refused` are the fallback reason when the target
 * tab has none of its own) and `lean` (unused: nothing leans as a whole). Properties: `selectedIndex`,
 * `blockedIndex`, `tabs` (read-only, from the children).
 *
 * Semantics: the bar is a `tablist`, each tab a `<button role="tab">` with `aria-selected`, its badge in its
 * accessible name ("Walls 4"), roving `tabindex` and the keyboard of the ARIA pattern: ArrowRight/ArrowLeft
 * (swapped in right-to-left pages), Home and End move focus (and wrap); Enter and Space press. A blocked tab
 * stays a live control: its reason is its `aria-description`, and pressing it refuses. The panel is the
 * `<convey-tab>` itself, `role="tabpanel"` named after its tab, `inert` while it is not the selected one. While
 * blocked or refused the tab list's `aria-description` is the reason, and the reason is spoken by a polite live
 * region without moving focus. Each tab is at least 48px tall (the control height, 52px; `--convey-control-height`
 * changes it). Corners: the focus ring and the badge follow the page's `control` shape, the view the `surface`
 * shape. The palette comes from `ConveyColorVar`, the font is inherited, reduced motion lands every change at once.
 */
export class ConveyTabsElement extends ConveyStatefulElement {
  static get observedAttributes(): string[] {
    return [...ConveyStatefulElement.observedAttributes, 'selected', 'blocked-index', 'label']
  }

  static get bodyTemplate(): string {
    return `
      <div class="bar" part="bar" role="tablist" aria-orientation="horizontal">
        <span class="track" aria-hidden="true"></span>
        <span class="indicator" part="indicator" aria-hidden="true"></span>
      </div>
      <convey-input-message class="caption" part="caption" aria-hidden="true"></convey-input-message>
      <div class="view" part="view"><div class="panels"></div></div>`
  }

  static get stylesheet(): string {
    return `
      :host {
        display: block; color: ${ConveyColorVar.OnSurface};
        /* The whole element never moves: only the indicator, the view and (for a refusal) the view shake. */
        translate: none !important; scale: none !important;
      }
      :host([hidden]) { display: none; }
      .fillbox { display: none; }
      .bar[hidden], .view[hidden] { display: none; }
      .bar {
        position: relative; display: flex; width: 100%; box-sizing: border-box;
        height: max(var(--convey-control-height, 52px), 48px);
      }
      .track, .indicator {
        position: absolute; bottom: 0; height: 4px; border-radius: 2px; pointer-events: none;
      }
      .track { inset-inline: 0; background: ${ConveyColorVar.SurfaceContainerHigh}; }
      .indicator {
        inset-inline-start: 0; width: calc(100% / var(--cv-tabs-count, 1)); background: ${ConveyColorVar.Primary};
      }
      .tab {
        position: relative; flex: 1 1 0; min-width: 0; box-sizing: border-box; margin: 0; padding: 0 8px; border: 0;
        min-height: max(var(--convey-control-height, 52px), 48px);
        display: flex; align-items: center; justify-content: center; gap: 8px;
        ${followShape('control', '999px')}
        background: transparent; color: ${ConveyColorVar.OnSurfaceVariant}; cursor: pointer;
        font: inherit; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0.1px;
        -webkit-tap-highlight-color: transparent;
      }
      .tab[aria-selected="true"] { color: ${ConveyColorVar.OnSurface}; }
      .tab:focus { outline: none; }
      .pip {
        box-sizing: border-box; min-width: 20px; min-height: 20px; padding: 0 8px; display: inline-flex;
        align-items: center; justify-content: center;
        ${followShape('control', '999px')}
        background: ${ConveyColorVar.Error}; color: ${ConveyColorVar.OnError}; font-size: 11px; line-height: 16px; font-weight: 500;
      }
      .pip[hidden] { display: none; }
      .caption { margin: 0; }
      .view {
        position: relative; margin-top: 8px; box-sizing: border-box; min-height: 4rem; overflow: hidden;
        ${followShape('surface', '28px')}
        background: ${ConveyColorVar.SurfaceContainerHigh};
      }
      .panels { display: grid; width: 100%; }
      .panel { grid-area: 1 / 1; min-width: 0; box-sizing: border-box; padding: 1.5rem; }
      ::slotted(convey-tab) { display: block; }
      ${focusRingCss(ConveyColorVar.OnSurface)}
    `
  }

  #bar: HTMLElement
  #indicator: HTMLElement
  #panelsBox: HTMLElement
  #view: HTMLElement
  #message: HTMLElement & { text: string | null }
  #viewMotion: ConveyStateMotionHandle | undefined
  #buttons: HTMLButtonElement[] = []
  #rings: Array<() => void> = []
  #wrappers: HTMLElement[] = []
  #extra = new Set<number>()
  #shown: number | undefined
  #leanShown = 0
  #started = false
  #observer: MutationObserver | undefined
  #token = 0
  #pullTimer: ReturnType<typeof setTimeout> | undefined

  constructor() {
    super()
    const root = this.shadowRoot!
    this.#bar = root.querySelector('.bar')!
    this.#indicator = root.querySelector('.indicator')!
    this.#panelsBox = root.querySelector('.panels')!
    this.#view = root.querySelector('.view')!
    this.#message = root.querySelector('.caption')!
    this.#bar.addEventListener('keydown', (e) => this.#onKey(e))
  }

  // -- Public surface -----------------------------------------------------------------------------

  /** The tabs, read from the `<convey-tab>` children. */
  get tabs(): readonly ConveyTabItem[] {
    return this.#panels().map(tabOf)
  }

  /** The selected tab: the `selected` attribute, clamped into range (0 when there are no tabs). */
  get selectedIndex(): number {
    const n = Number.parseInt(this.getAttribute('selected') ?? '', 10)
    return tabsClampSelected(Number.isFinite(n) ? n : 0, this.#panels().length)
  }

  set selectedIndex(next: number) {
    this.setAttribute('selected', String(Math.trunc(next)))
  }

  /** Which tab the person was reaching for, so the lean points at it; null when none was named. */
  get blockedIndex(): number | null {
    const raw = this.getAttribute('blocked-index')
    if (raw === null || raw.trim() === '') return null
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) ? n : null
  }

  set blockedIndex(next: number | null) {
    if (next === null) this.removeAttribute('blocked-index')
    else this.setAttribute('blocked-index', String(Math.trunc(next)))
  }

  /** The tab the bar leans toward or refuses on (`tabsBlockedTarget`). */
  get blockedTarget(): number | null {
    return tabsBlockedTarget(this.tabs, this.selectedIndex, this.blockedIndex)
  }

  /** The reason the bar gives while blocked or refused (`tabsWhy`): the target tab's own, else the labels'. */
  override get reason(): string | null {
    return tabsWhy(this.tabs, this.blockedTarget, this.labels, this.state)
  }

  protected get semanticsTarget(): HTMLElement {
    return this.#bar
  }

  protected get jobs(): readonly ConveyJob[] {
    // convey declares navigate, group and report and derives locate and invite; this port declares all five.
    return ['navigate', 'group', 'report', 'locate', 'invite']
  }

  /** A press squeezes nothing as a whole: the tabs have no press look, as in convey. */
  protected override setPressing(_on: boolean): void {}

  protected override describe(): string | null {
    return this.reason
  }

  protected override stateChanged(): void {
    if (!this.#started) return
    this.#viewMotion?.update(this.state === ConveyState.Refused ? ConveyState.Refused : ConveyState.Rest)
    this.#render(true)
  }

  protected override labelsChanged(): void {
    if (this.#started) this.#render(true)
  }

  // -- Lifecycle ----------------------------------------------------------------------------------

  override connectedCallback(): void {
    upgradeProperties(this, ['selectedIndex', 'blockedIndex'])
    if (!this.hasAttribute('lean')) this.setAttribute('lean', '0')
    super.connectedCallback()
    this.#viewMotion = applyStateMotion(this.#view, ConveyState.Rest, { lean: 0, grammar: () => grammarOf(this) })
    this.#started = true
    this.#viewMotion.update(this.state === ConveyState.Refused ? ConveyState.Refused : ConveyState.Rest)
    this.#shown = undefined
    this.#render(false)
    this.#observer = new MutationObserver((records) => {
      if (this.#started && records.some((r) => r.type === 'attributes' || r.target === this)) this.#render(true)
    })
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['label', 'badge', 'blocked-reason'],
    })
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    this.#observer?.disconnect()
    this.#observer = undefined
    this.#viewMotion?.destroy()
    this.#viewMotion = undefined
    for (const off of this.#rings) off()
    this.#rings = []
    clearTimeout(this.#pullTimer)
    this.#pullTimer = undefined
    this.#started = false
  }

  override attributeChangedCallback(name: string): void {
    super.attributeChangedCallback(name)
    if (!this.#started) return
    if (name === 'selected' || name === 'blocked-index' || name === 'label') this.#render(true)
  }

  /** Re-reads the tabs and what they say (the children or their attributes changed). */
  refresh(): void {
    if (this.#started) this.#render(true)
  }

  // -- Internals ----------------------------------------------------------------------------------

  #panels(): HTMLElement[] {
    return Array.from(this.children).filter((c): c is HTMLElement => c.localName === 'convey-tab')
  }

  /** Makes exactly `count` tab buttons and panel wrappers. */
  #ensure(count: number): void {
    while (this.#buttons.length < count) {
      const i = this.#buttons.length
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'tab'
      button.setAttribute('part', 'tab')
      button.setAttribute('role', 'tab')
      button.innerHTML =
        '<span class="text" part="label"></span><span class="pip" part="badge" hidden></span><span class="focusring" part="ring" aria-hidden="true"></span>'
      button.addEventListener('click', () => this.#press(i))
      this.#bar.insertBefore(button, this.#bar.querySelector('.track'))
      this.#rings.push(attachFocusRing(button, button.querySelector('.focusring')!, () => grammarOf(this)))
      this.#buttons.push(button)

      const wrapper = document.createElement('div')
      wrapper.className = 'panel'
      wrapper.setAttribute('part', 'panel')
      wrapper.innerHTML = `<slot name="p${i}"></slot>`
      this.#panelsBox.appendChild(wrapper)
      this.#wrappers.push(wrapper)
    }
    while (this.#buttons.length > count) {
      this.#rings.pop()?.()
      this.#buttons.pop()!.remove()
      this.#wrappers.pop()!.remove()
    }
  }

  /** Brings the bar, the indicator, the view and the caption in line with the tabs, the selection and the state. */
  #render(animate: boolean): void {
    const panels = this.#panels()
    const items = panels.map(tabOf)
    const count = items.length
    const selected = tabsClampSelected(Number.parseInt(this.getAttribute('selected') ?? '', 10) || 0, count)
    const target = tabsBlockedTarget(items, selected, this.blockedIndex)
    const ltr = RTL(this) ? -1 : 1
    const leanDir = this.state === ConveyState.Blocked ? tabsLeanDirection(selected, target) * ltr : 0
    const why = tabsWhy(items, target, this.labels, this.state)
    const indicatorLean = tabsIndicatorLeanDp(leanDir)
    const panelLean = tabsPanelLeanDp(leanDir)
    const peek = leanDir !== 0 ? target : null

    this.#ensure(count)
    this.style.setProperty('--cv-tabs-count', String(Math.max(1, count)))
    this.#bar.hidden = count === 0
    this.#view.hidden = count === 0
    const name = this.getAttribute('label')
    if (name !== null) this.#bar.setAttribute('aria-label', name)
    else this.#bar.removeAttribute('aria-label')

    items.forEach((item, i) => {
      const button = this.#buttons[i]!
      const panel = panels[i]!
      button.querySelector('.text')!.textContent = item.label
      const pip = button.querySelector<HTMLElement>('.pip')!
      pip.hidden = item.badge === null || item.badge === undefined
      pip.textContent = item.badge ?? ''
      button.setAttribute('aria-label', item.badge ? `${item.label} ${item.badge}` : item.label)
      button.setAttribute('aria-selected', String(i === selected))
      button.tabIndex = i === selected ? 0 : -1
      if (conveyTabBlocked(item)) button.setAttribute('aria-description', item.blockedReason!)
      else button.removeAttribute('aria-description')
      // A blocked tab is never disabled: it stays focusable and operable and refuses when pressed.
      panel.slot = `p${i}`
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-label', item.label)
      panel.toggleAttribute('inert', i !== selected)
    })

    const previous = this.#shown
    const moved = animate && previous !== undefined && previous !== selected
    const leanMoved = animate && previous !== undefined && indicatorLean !== this.#leanShown
    const playing = animate && (moved || leanMoved)
    if (!playing) this.#extra.clear()
    else if (moved && previous! < count) this.#extra.add(previous!)

    // The panels near the indicator, plus the one it is travelling from while it travels.
    const visible = new Set<number>(tabsVisiblePanels(selected, count, peek))
    for (const i of this.#extra) visible.add(i)

    const mutate = (): void => {
      this.#indicator.style.translate = `calc(${ltr * selected * 100}% + ${indicatorLean}px) 0px`
      this.#wrappers.forEach((wrapper, i) => {
        wrapper.style.translate = `calc(${(i - selected) * 100 * ltr}% + ${panelLean}px) 0px`
        wrapper.style.display = visible.has(i) ? '' : 'none'
      })
    }

    const morph = meaningTiming(this, 'morph')
    const navigate = meaningTiming(this, 'navigate')
    const slide = moved ? navigate : morph
    animateTogether(
      [
        [this.#indicator, ['translate'], morph] as const,
        ...this.#wrappers.filter((_, i) => visible.has(i)).map((w) => [w, ['translate'], slide] as const),
      ],
      mutate,
      { ...morph, animate: playing },
    )

    this.#shown = selected
    this.#leanShown = indicatorLean

    if (playing) {
      const token = ++this.#token
      const running = [this.#indicator, ...this.#wrappers].flatMap((el) =>
        typeof el.getAnimations === 'function' ? el.getAnimations() : [],
      )
      void Promise.allSettled(running.map((a) => a.finished)).then(() => {
        if (token !== this.#token || !this.#started) return
        this.#extra.clear()
        const settledVisible = new Set(tabsVisiblePanels(this.#shown ?? 0, this.#wrappers.length, peek))
        this.#wrappers.forEach((w, i) => (w.style.display = settledVisible.has(i) ? '' : 'none'))
      })
    }

    // The caption: the words say in place why, in the error colour once refused.
    if (why !== null) this.#message.setAttribute('color', this.state === ConveyState.Refused ? ConveyColorVar.Error : ConveyColorVar.OnSurfaceVariant)
    this.#message.text = why
    this.publishSemantics()
  }

  #press(index: number): void {
    const items = this.tabs
    const selected = this.selectedIndex
    const decision = tabPress(items, index, selected)
    if (decision.kind === 'select') {
      this.dispatchEvent(
        new CustomEvent('convey-select', { detail: { index, previous: selected }, bubbles: true, composed: true }),
      )
      if (this.hasAttribute('auto')) this.selectedIndex = index
    } else if (decision.kind === 'refuse') {
      this.dispatchEvent(
        new CustomEvent('convey-blocked-press', {
          detail: { index, reason: items[index]!.blockedReason ?? null },
          bubbles: true,
          composed: true,
        }),
      )
      if (this.hasAttribute('auto')) this.#pull(index)
    }
  }

  /** `auto`'s handling of a blocked press: lean toward the tab, then shake once, then back to rest. */
  #pull(index: number): void {
    clearTimeout(this.#pullTimer)
    this.blockedIndex = index
    this.state = ConveyState.Blocked
    this.#pullTimer = setTimeout(() => {
      this.#pullTimer = undefined
      void this.refuse(ConveyState.Rest)
    }, TABS_PULL_MILLIS)
  }

  #onKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const at = this.#buttons.findIndex((b) => b === e.target || b.contains(e.target as Node))
    if (at < 0) return
    const count = this.#buttons.length
    const forward = RTL(this) ? 'ArrowLeft' : 'ArrowRight'
    const backward = RTL(this) ? 'ArrowRight' : 'ArrowLeft'
    let next: number
    switch (e.key) {
      case forward:
        next = (at + 1) % count
        break
      case backward:
        next = (at - 1 + count) % count
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = count - 1
        break
      default:
        return
    }
    e.preventDefault()
    this.#buttons[next]!.focus()
  }
}

if (typeof customElements !== 'undefined') {
  if (!customElements.get('convey-tab')) customElements.define('convey-tab', ConveyTabElement)
  if (!customElements.get('convey-tabs')) customElements.define('convey-tabs', ConveyTabsElement)
}
