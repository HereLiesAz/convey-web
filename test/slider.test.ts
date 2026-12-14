import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/slider.js'
import {
  CONVEY_SLIDER_TELL_LIMIT,
  ConveySliderJobs,
  conveySliderAlong,
  conveySliderDecimals,
  conveySliderDefaultLabel,
  conveySliderElasticPx,
  conveySliderFraction,
  conveySliderHandleCentre,
  conveySliderIsFullyBlocked,
  conveySliderKeyDelta,
  conveySliderNormalizeLocks,
  conveySliderResolve,
  conveySliderSnap,
  conveySliderStateDescription,
  conveySliderSteps,
  conveySliderTellPlays,
  conveySliderTitleAtMinEnd,
  conveySliderTitleEnd,
  conveySliderTitleStart,
  conveySliderTitleCentre,
  conveySliderValueAt,
  type ConveySliderElement,
  type ConveySliderRange,
} from '../src/components/slider.js'
import {
  CONVEY_WIGGLE_MAX_WAIT_MS,
  CONVEY_WIGGLE_MIN_WAIT_MS,
  ConveyWiggleRegistry,
  conveyWiggleWaitMillis,
  nearestWiggleRegistry,
  sharedWiggleRegistry,
} from '../src/wiggle.js'
import { ConveyEscortRegistry } from '../src/escort.js'
import { ConveyEmploymentRegistry } from '../src/employment.js'
import { ConveyPracticeRegistry } from '../src/practice.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveySystemElement } from '../src/system.js'

// Mirrors convey's ConveySliderTest, ConveySliderDefaultLabelTest and ConveyWiggleTest, then the element.

const range: ConveySliderRange = [0, 100]
const pro: ConveySliderRange[] = [[80, 100]]

const resolve = (raw: number, prev: number, locks: ConveySliderRange[] = pro, step = 0) =>
  conveySliderResolve(raw, prev, range, conveySliderNormalizeLocks(locks, range), step)

describe('locks', () => {
  it('normalize clips, sorts and merges', () => {
    expect(conveySliderNormalizeLocks([[60, 70], [-10, 5], [65, 90], [200, 300], [95, 150]], range)).toEqual([
      [0, 5],
      [60, 90],
      [95, 100],
    ])
  })
  it('normalize merges touching locks and drops out-of-range ones', () => {
    expect(conveySliderNormalizeLocks([[10, 20], [20, 40]], range)).toEqual([[10, 40]])
    expect(conveySliderNormalizeLocks([[150, 200], [-5, -1]], range)).toEqual([])
  })
  it('free movement is untouched', () => {
    const r = resolve(55, 40)
    expect(r.value).toBe(55)
    expect(r.locked).toBeNull()
    expect(r.overshoot).toBe(0)
  })
  it('reaching into a lock stops at its near edge and refuses', () => {
    const r = resolve(93, 70)
    expect(r.value).toBe(80)
    expect(r.locked).toEqual([80, 100])
    expect(r.overshoot).toBe(13)
  })
  it('jumping past a lock stops at it too', () => {
    const r = resolve(70, 10, [[40, 50]])
    expect(r.value).toBe(40)
    expect(r.locked).toEqual([40, 50])
  })
  it('coming from the other side stops at the far edge', () => {
    const r = resolve(20, 90, [[40, 50]])
    expect(r.value).toBe(50)
    expect(r.locked).toEqual([40, 50])
    expect(r.overshoot).toBe(-30)
  })
  it('the edge itself is reachable without refusing', () => {
    const r = resolve(80, 60)
    expect(r.value).toBe(80)
    expect(r.locked).toBeNull()
  })
  it('pushing from the edge refuses again', () => {
    const r = resolve(85, 80)
    expect(r.value).toBe(80)
    expect(r.locked).toEqual([80, 100])
  })
  it('moving away from a lock is free', () => {
    const r = resolve(70, 80)
    expect(r.value).toBe(70)
    expect(r.locked).toBeNull()
  })
  it('the first lock in the way wins', () => {
    const r = resolve(90, 10, [[30, 35], [60, 70]])
    expect(r.value).toBe(30)
    expect(r.locked).toEqual([30, 35])
  })
  it('a previous value inside a lock is moved to the nearer edge first', () => {
    const locks: ConveySliderRange[] = [[40, 50]]
    const up = resolve(60, 48, locks)
    expect(up.value).toBe(60)
    expect(up.locked).toBeNull()
    const down = resolve(20, 42, locks)
    expect(down.value).toBe(20)
    expect(down.locked).toBeNull()
  })
  it('no locks means no refusal', () => {
    const r = resolve(100, 0, [])
    expect(r.value).toBe(100)
    expect(r.locked).toBeNull()
  })
})

describe('clamp and snap', () => {
  it('snap clamps to the range', () => {
    expect(conveySliderSnap(-5, range, 0)).toBe(0)
    expect(conveySliderSnap(120, range, 0)).toBe(100)
    expect(conveySliderSnap(37.5, range, 0)).toBe(37.5)
  })
  it('snap rounds to the nearest step from the range start', () => {
    expect(conveySliderSnap(37, range, 10)).toBe(40)
    expect(conveySliderSnap(34, range, 10)).toBe(30)
    expect(conveySliderSnap(99, range, 10)).toBe(100)
    expect(conveySliderSnap(14, [5, 25], 5)).toBe(15)
  })
  it('snap treats NaN as the start', () => {
    expect(conveySliderSnap(Number.NaN, range, 0)).toBe(0)
  })
  it('resolve snaps before it checks locks', () => {
    const r = resolve(79.6, 50, pro, 10)
    expect(r.value).toBe(80)
    expect(r.locked).toBeNull()
    const pushed = resolve(86, 50, pro, 10)
    expect(pushed.value).toBe(80)
    expect(pushed.locked).toEqual([80, 100])
  })
})

describe('geometry', () => {
  it('fraction is position in range', () => {
    expect(conveySliderFraction(40, range)).toBe(0.4)
    expect(conveySliderFraction(-1, range)).toBe(0)
    expect(conveySliderFraction(101, range)).toBe(1)
    expect(conveySliderFraction(15, [10, 20])).toBe(0.5)
    expect(conveySliderFraction(5, [5, 5])).toBe(0)
  })
  it('valueAt maps the handle travel onto the range', () => {
    // 340 wide, handle radius 15: the centre travels 15..325
    expect(conveySliderValueAt(15, 340, 15, range)).toBe(0)
    expect(conveySliderValueAt(325, 340, 15, range)).toBe(100)
    expect(conveySliderValueAt(170, 340, 15, range)).toBe(50)
    expect(conveySliderValueAt(-20, 340, 15, range)).toBe(0)
    expect(conveySliderValueAt(999, 340, 15, range)).toBe(100)
  })
  it('valueAt on a track too narrow for a handle is the start', () => {
    expect(conveySliderValueAt(5, 20, 15, range)).toBe(0)
  })
  it('the title stays on the side the handle is not on', () => {
    expect(conveySliderTitleAtMinEnd(0)).toBe(false)
    expect(conveySliderTitleAtMinEnd(0.49)).toBe(false)
    expect(conveySliderTitleAtMinEnd(0.5)).toBe(true)
    expect(conveySliderTitleAtMinEnd(1)).toBe(true)
  })
  it('the title leaves an end that lies on a locked band for the other, if that is clear', () => {
    // 300 long, title 60 wide, handle at the minimum end (0-56), band over the maximum end
    expect(conveySliderTitleEnd(false, 60, 300, [[240, 300]], [100, 156])).toBe(true)
    expect(conveySliderTitleEnd(false, 60, 300, [], [100, 156])).toBe(false)
    // the other end is the handle's: stay
    expect(conveySliderTitleEnd(false, 60, 300, [[240, 300]], [0, 70])).toBe(false)
    // both ends banded: the preferred end stands
    expect(conveySliderTitleEnd(true, 60, 300, [[0, 20], [240, 300]], [100, 156])).toBe(true)
  })
  it('the title start is an end when one is clear, else the widest free gap, else the preferred end', () => {
    // a clear end is unchanged
    expect(conveySliderTitleStart(false, 60, 300, [], [0, 56])).toBe(240)
    expect(conveySliderTitleStart(false, 60, 300, [[240, 300]], [100, 156])).toBe(0)
    // both ends banded: the gap 100-200 (padded 104-196) is the only one that fits, title centred in it
    expect(conveySliderTitleStart(false, 40, 300, [[0, 100], [200, 300]], [0, 56])).toBe(130)
    // the widest of two gaps wins, and the handle blocks its own
    expect(conveySliderTitleStart(false, 40, 400, [[0, 60], [120, 140], [220, 400]], [300, 356])).toBe(160)
    expect(conveySliderTitleStart(true, 40, 300, [[0, 60], [240, 300]], [100, 200])).toBe(0)
    // no gap fits: the preferred end stands
    expect(conveySliderTitleStart(true, 95, 300, [[0, 100], [200, 300]], [0, 56])).toBe(0)
    expect(conveySliderTitleStart(false, 95, 300, [[0, 100], [200, 300]], [0, 56])).toBe(205)
  })
  it('the handle centre travels from half a diameter in to half a diameter short', () => {
    expect(conveySliderHandleCentre(0, 240, 56)).toBe(28)
    expect(conveySliderHandleCentre(1, 240, 56)).toBe(212)
    expect(conveySliderHandleCentre(0.5, 240, 56)).toBe(120)
    // An area shorter than the handle pins it at half a diameter.
    expect(conveySliderHandleCentre(1, 40, 56)).toBe(28)
  })
  it('the title centre slides between the ends', () => {
    expect(conveySliderTitleCentre(0, 20, 240)).toBe(230)
    expect(conveySliderTitleCentre(1, 20, 240)).toBe(10)
    expect(conveySliderTitleCentre(0.5, 20, 240)).toBe(120)
    expect(conveySliderTitleCentre(5, 20, 240)).toBe(10)
  })
  it('along is measured from the minimum end', () => {
    const at = { x: 30, y: 40 }
    expect(conveySliderAlong(at, 200, false, false)).toBe(30)
    expect(conveySliderAlong(at, 200, false, true)).toBe(170)
    expect(conveySliderAlong(at, 200, true, false)).toBe(160)
  })
  it('pressing on the handle centre asks for its own value', () => {
    const fraction = conveySliderFraction(25, range)
    const centre = conveySliderHandleCentre(fraction, 240, 56)
    expect(conveySliderValueAt(centre, 240, 28, range)).toBeCloseTo(25, 3)
  })
})

describe('keys', () => {
  it('the key delta is the step or a hundredth of the range', () => {
    expect(conveySliderKeyDelta(5, range, false)).toBe(5)
    expect(conveySliderKeyDelta(5, range, true)).toBe(50)
    expect(conveySliderKeyDelta(0, range, false)).toBe(1)
    expect(conveySliderKeyDelta(0, range, true)).toBe(10)
    expect(conveySliderKeyDelta(0, [0, 10], false)).toBe(0.1)
  })
  it('arrowing into a lock refuses at the edge', () => {
    const locks = conveySliderNormalizeLocks(pro, range)
    const r = conveySliderResolve(81, 80, range, locks, 0)
    expect(r.value).toBe(80)
    expect(r.locked).toEqual([80, 100])
    const end = conveySliderResolve(100, 50, range, locks, 0)
    expect(end.value).toBe(80)
    expect(end.locked).toEqual([80, 100])
  })
})

describe('resistance', () => {
  it('elastic is a quarter of the ask, capped and signed', () => {
    // 20 value units of 100 over 310 px = 62 px, a quarter is 15.5, capped at 8
    expect(conveySliderElasticPx(20, range, 310, 8)).toBe(8)
    expect(conveySliderElasticPx(-20, range, 310, 8)).toBe(-8)
    // 2 units = 6.2 px, a quarter is 1.55
    expect(conveySliderElasticPx(2, range, 310, 8)).toBeCloseTo(1.55, 3)
  })
  it('no overshoot, no elastic', () => {
    expect(conveySliderElasticPx(0, range, 310, 8)).toBe(0)
    expect(conveySliderElasticPx(5, [3, 3], 310, 8)).toBe(0)
    expect(conveySliderElasticPx(5, range, 0, 8)).toBe(0)
  })
})

describe('states, words, tell', () => {
  it('a blocked slider with no locks is blocked as a whole', () => {
    expect(conveySliderIsFullyBlocked('blocked', [])).toBe(true)
    expect(conveySliderIsFullyBlocked('blocked', [[80, 100]])).toBe(false)
    expect(conveySliderIsFullyBlocked('rest', [])).toBe(false)
  })
  it('the state description is the value, then the reason', () => {
    const labels = { blocked: 'Above 80 needs Pro' }
    expect(conveySliderStateDescription('40 percent', 'rest', labels)).toBe('40 percent')
    expect(conveySliderStateDescription('80 percent', 'blocked', labels)).toBe('80 percent, Above 80 needs Pro')
    expect(conveySliderStateDescription('80 percent', 'refused', labels)).toBe('80 percent, Above 80 needs Pro')
    expect(conveySliderStateDescription('40', 'blocked', {})).toBe('40')
  })
  it('steps are the stops between the ends', () => {
    expect(conveySliderSteps(0, range)).toBe(0)
    expect(conveySliderSteps(10, range)).toBe(9)
    expect(conveySliderSteps(1, range)).toBe(99)
    expect(conveySliderSteps(200, range)).toBe(0)
  })
  it('the tell plays until practice has taught it', () => {
    expect(conveySliderTellPlays(true, 0)).toBe(true)
    expect(conveySliderTellPlays(true, CONVEY_SLIDER_TELL_LIMIT - 1)).toBe(true)
    expect(conveySliderTellPlays(true, CONVEY_SLIDER_TELL_LIMIT)).toBe(false)
    expect(conveySliderTellPlays(false, 0)).toBe(false)
    expect(CONVEY_SLIDER_TELL_LIMIT).toBe(3)
  })
})

describe('the default value label', () => {
  it('an integer range reads as it always did', () => {
    expect(conveySliderDefaultLabel(40, [0, 100], 0)).toBe('40')
    expect(conveySliderDefaultLabel(0.4, [0, 100], 0)).toBe('0')
    expect(conveySliderDefaultLabel(7, [0, 100], 1)).toBe('7')
  })
  it('a fractional range keeps its decimals', () => {
    expect(conveySliderDefaultLabel(0.4, [0, 1], 0)).toBe('0.40')
    expect(conveySliderDefaultLabel(0.05, [0, 1], 0)).toBe('0.05')
    expect(conveySliderDefaultLabel(1, [0, 1], 0)).toBe('1.00')
    expect(conveySliderDefaultLabel(2.5, [0, 10], 0)).toBe('2.5')
  })
  it('the step sets the decimals when there is one', () => {
    expect(conveySliderDecimals([0, 100], 0.5)).toBe(1)
    expect(conveySliderDecimals([0, 1], 0.05)).toBe(2)
    expect(conveySliderDecimals([0, 1], 1)).toBe(0)
    expect(conveySliderDecimals([0, 1], 0.0005)).toBe(3)
    expect(conveySliderDefaultLabel(12.5, [0, 100], 0.5)).toBe('12.5')
  })
  it('the continuous decimals follow the span: <=2 two, <=10 one, else none', () => {
    expect(conveySliderDecimals([0, 2], 0)).toBe(2)
    expect(conveySliderDecimals([0, 2.5], 0)).toBe(1)
    expect(conveySliderDecimals([0, 10], 0)).toBe(1)
    expect(conveySliderDecimals([0, 10.5], 0)).toBe(0)
  })
  it('a negative value keeps its sign', () => {
    expect(conveySliderDefaultLabel(-0.5, [-1, 1], 0)).toBe('-0.50')
    expect(conveySliderDefaultLabel(-0.001, [-1, 1], 0)).toBe('0.00')
    expect(conveySliderDefaultLabel(-40, [-100, 100], 0)).toBe('-40')
    expect(conveySliderDefaultLabel(-0.4, [-100, 100], 0)).toBe('0')
  })
})

describe('the wiggle registry', () => {
  it('only one element wiggles at a time', () => {
    let now = 0
    const registry = new ConveyWiggleRegistry(2000, () => now)
    expect(registry.tryBegin()).toBe(true)
    expect(registry.isWiggling).toBe(true)
    expect(registry.tryBegin()).toBe(false)
  })
  it('no one wiggles immediately after another', () => {
    let now = 0
    const registry = new ConveyWiggleRegistry(2000, () => now)
    expect(registry.tryBegin()).toBe(true)
    registry.end()
    expect(registry.tryBegin()).toBe(false)
    now += 1000
    expect(registry.tryBegin()).toBe(false)
    now += 1000
    expect(registry.tryBegin()).toBe(true)
  })
  it('ending without a turn changes nothing', () => {
    const registry = new ConveyWiggleRegistry(2000, () => 0)
    registry.end()
    expect(registry.tryBegin()).toBe(true)
  })
  it('the wait spans the configured range and clamps', () => {
    expect(conveyWiggleWaitMillis(0)).toBe(CONVEY_WIGGLE_MIN_WAIT_MS)
    expect(conveyWiggleWaitMillis(1)).toBe(CONVEY_WIGGLE_MAX_WAIT_MS)
    expect(conveyWiggleWaitMillis(-3)).toBe(CONVEY_WIGGLE_MIN_WAIT_MS)
    expect(conveyWiggleWaitMillis(9)).toBe(CONVEY_WIGGLE_MAX_WAIT_MS)
    expect(conveyWiggleWaitMillis(0.5)).toBe(11000)
    expect([CONVEY_WIGGLE_MIN_WAIT_MS, CONVEY_WIGGLE_MAX_WAIT_MS]).toEqual([7000, 15000])
  })
  it('refuses a negative quiet gap, and defaults to two seconds', () => {
    expect(() => new ConveyWiggleRegistry(-1)).toThrow(RangeError)
    expect(new ConveyWiggleRegistry().quiet).toBe(2000)
  })
  it('is one per page outside a provider, and one per <convey-system> inside', () => {
    document.body.innerHTML = '<convey-system id="a"><div id="in"></div></convey-system><div id="out"></div>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(nearestWiggleRegistry(document.getElementById('in')!)).toBe(system.wiggleRegistry)
    expect(nearestWiggleRegistry(document.getElementById('out')!)).toBeUndefined()
    expect(sharedWiggleRegistry()).toBe(sharedWiggleRegistry())
    expect(system.wiggleRegistry).not.toBe(sharedWiggleRegistry())
    document.body.innerHTML = ''
  })
})

// ── The element ──────────────────────────────────────────────────────────────────────────

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
  ConveyMotionPolicy.clear('test')
})

function make(attrs = '', inner = ''): ConveySliderElement {
  // tell off and wiggle off by default: the idle motion has its own tests below.
  document.body.innerHTML = `<convey-system><convey-slider label="Opacity" tell="false" wiggle="false" ${attrs}>${inner}</convey-slider></convey-system>`
  return document.querySelector('convey-slider') as ConveySliderElement
}

function key(el: Element, k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  return e
}

function record(el: Element, type: string): CustomEvent[] {
  const out: CustomEvent[] = []
  el.addEventListener(type, (e) => out.push(e as CustomEvent))
  return out
}

describe('<convey-slider> semantics', () => {
  it('is a slider with now/min/max/orientation, a name and the value words', () => {
    const el = make('value="40" min="0" max="100"')
    expect(el.getAttribute('role')).toBe('slider')
    expect(el.tabIndex).toBe(0)
    expect(el.getAttribute('aria-label')).toBe('Opacity')
    expect(el.getAttribute('aria-valuenow')).toBe('40')
    expect(el.getAttribute('aria-valuemin')).toBe('0')
    expect(el.getAttribute('aria-valuemax')).toBe('100')
    expect(el.getAttribute('aria-valuetext')).toBe('40')
    expect(el.getAttribute('aria-orientation')).toBe('horizontal')
    el.setAttribute('orientation', 'vertical')
    expect(el.getAttribute('aria-orientation')).toBe('vertical')
  })

  it('writes the decimals a narrow range needs, and an explicit valueLabel wins', () => {
    const el = make('value="0.4" min="0" max="1"')
    expect(el.getAttribute('aria-valuetext')).toBe('0.40')
    expect(el.shadowRoot!.querySelector('.value')!.textContent).toBe('0.40')
    el.valueLabel = (v) => `${Math.round(v * 100)} percent`
    expect(el.getAttribute('aria-valuetext')).toBe('40 percent')
    expect(el.shadowRoot!.querySelector('.value')!.textContent).toBe('40 percent')
    el.valueLabel = null
    el.setAttribute('step', '0.05')
    expect(el.getAttribute('aria-valuetext')).toBe('0.40')
    expect(el.steps).toBe(19)
  })

  it('clamps the value into the range', () => {
    const el = make('value="500" min="0" max="100"')
    expect(el.value).toBe(100)
    expect(el.getAttribute('aria-valuenow')).toBe('100')
  })

  it('says the reason after the value while blocked or refused, in the polite live region too', () => {
    const el = make(`value="80" locked-ranges="[[80,100]]" labels='{"blocked":"Above 80 needs Pro"}'`)
    expect(el.getAttribute('aria-valuetext')).toBe('80')
    el.state = 'blocked'
    expect(el.getAttribute('aria-valuetext')).toBe('80, Above 80 needs Pro')
    expect(el.shadowRoot!.querySelector('.reason')!.textContent).toBe('Above 80 needs Pro')
    const live = el.shadowRoot!.querySelector('[role="status"]') as HTMLElement
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent).toBe('Above 80 needs Pro')
    el.state = 'rest'
    expect(el.getAttribute('aria-valuetext')).toBe('80')
    expect(el.shadowRoot!.querySelector('.reason')!.textContent).toBe('')
  })

  it('is never disabled, and yielding is busy', () => {
    const el = make('value="10"')
    for (const s of ['rest', 'blocked', 'yielding', 'refused', 'settled']) {
      el.setAttribute('state', s)
      expect(el.hasAttribute('disabled'), s).toBe(false)
      expect(el.hasAttribute('aria-disabled'), s).toBe(false)
      expect(el.tabIndex, s).toBe(0)
    }
    el.setAttribute('state', 'yielding')
    expect(el.getAttribute('aria-busy')).toBe('true')
  })

  it('registers four jobs with the surface', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    const registry = system.employmentRegistry as ConveyEmploymentRegistry
    const registered: unknown[] = []
    const register = registry.register.bind(registry)
    registry.register = (id, jobs, ambient) => {
      registered.push([id, [...jobs].sort()])
      register(id, jobs, ambient)
    }
    const el = document.createElement('convey-slider')
    el.setAttribute('label', 'Volume')
    system.append(el)
    expect(registered).toEqual([[el, ['invite', 'locate', 'report', 'warn']]])
    expect(ConveySliderJobs.length).toBeGreaterThanOrEqual(4)
    expect(registry.underEmployedCount).toBe(0)
  })

  it('a blocked slider with no locks leans toward its gate (8px); with locks the host stays put', () => {
    const el = make('value="10"')
    el.state = 'blocked'
    expect(el.style.translate).toBe('8px 0px')
    el.setAttribute('locked-ranges', '[[80,100]]')
    expect(el.style.translate).toBe('')
    el.removeAttribute('locked-ranges')
    expect(el.style.translate).toBe('8px 0px')
  })

  it('draws a hatched band per normalised lock', () => {
    const el = make('value="10" locked-ranges="[[80,100],[90,120],[300,400]]"')
    expect(el.shadowRoot!.querySelectorAll('.lock')).toHaveLength(1)
    el.lockedRanges = [[10, 20], [30, 40]]
    expect(el.shadowRoot!.querySelectorAll('.lock')).toHaveLength(2)
  })
})

describe('<convey-slider> keys', () => {
  it('arrows move one step, Page Up/Down ten, Home/End go to the ends, and the page does not scroll', () => {
    const el = make('value="50" step="5" auto')
    const changes = record(el, 'convey-change')
    expect(key(el, 'ArrowRight').defaultPrevented).toBe(true)
    expect(el.value).toBe(55)
    key(el, 'ArrowUp')
    expect(el.value).toBe(60)
    key(el, 'ArrowLeft')
    key(el, 'ArrowDown')
    expect(el.value).toBe(50)
    key(el, 'PageUp')
    expect(el.value).toBe(100)
    key(el, 'PageDown')
    expect(el.value).toBe(50)
    key(el, 'Home')
    expect(el.value).toBe(0)
    key(el, 'End')
    expect(el.value).toBe(100)
    expect(changes.map((c) => c.detail.value)).toEqual([55, 60, 55, 50, 100, 50, 0, 100])
    expect(key(el, 'a').defaultPrevented).toBe(false)
  })

  it('without auto it only reports: the page sets the value', () => {
    const el = make('value="50" step="5"')
    const changes = record(el, 'convey-change')
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    expect(el.value).toBe(50)
    expect(changes.map((c) => c.detail.value)).toEqual([55, 55])
    el.addEventListener('convey-change', (e) => (el.value = (e as CustomEvent).detail.value))
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    expect(el.value).toBe(60)
  })

  it('a continuous slider moves a hundredth of the range', () => {
    const el = make('value="0.5" min="0" max="1" auto')
    key(el, 'ArrowRight')
    expect(el.value).toBeCloseTo(0.51, 6)
  })

  it('stops at a lock and reports it with its range, every press', () => {
    const el = make('value="78" step="1" auto locked-ranges="[[80,100]]"')
    const attempts = record(el, 'convey-locked-attempt')
    key(el, 'ArrowRight')
    key(el, 'ArrowRight')
    expect(el.value).toBe(80)
    expect(attempts).toHaveLength(0)
    key(el, 'ArrowRight')
    expect(el.value).toBe(80)
    expect(attempts.map((a) => a.detail.range)).toEqual([[80, 100]])
    key(el, 'End')
    expect(attempts).toHaveLength(2)
    expect(el.value).toBe(80)
  })

  it('a locked attempt while blocked refuses in place: the reason, convey-refuse and the refused state', () => {
    const el = make(`value="80" step="1" auto state="blocked" locked-ranges="[[80,100]]" labels='{"blocked":"Above 80 needs Pro"}'`)
    const refusals = record(el, 'convey-refuse')
    key(el, 'ArrowRight')
    expect(el.value).toBe(80)
    expect(refusals.map((r) => r.detail.reason)).toEqual(['Above 80 needs Pro'])
    expect(el.state).toBe('refused')
  })

  it('a slider blocked as a whole takes no movement and refuses every press, reporting the whole range', () => {
    const el = make(`value="30" auto state="blocked" labels='{"blocked":"Locked while exporting"}'`)
    const attempts = record(el, 'convey-locked-attempt')
    const changes = record(el, 'convey-change')
    key(el, 'ArrowRight')
    expect(el.state).toBe('refused') // for the refuse duration, then it is blocked again
    el.state = 'blocked'
    key(el, 'End')
    expect(el.value).toBe(30)
    expect(changes).toHaveLength(0)
    expect(attempts.map((a) => a.detail.range)).toEqual([[0, 100], [0, 100]])
  })

  it('a yielding slider takes no movement and reports nothing', () => {
    const el = make('value="30" auto state="yielding"')
    const attempts = record(el, 'convey-locked-attempt')
    key(el, 'ArrowRight')
    expect(el.value).toBe(30)
    expect(attempts).toHaveLength(0)
  })

  it('escorts to its gate when a key reaches a lock', () => {
    const el = make('value="80" auto gate="plan" locked-ranges="[[80,100]]"')
    const registry = new ConveyEscortRegistry()
    const travelled: string[] = []
    registry.register('plan', () => void travelled.push('plan'))
    el.escortRegistry = registry
    key(el, 'ArrowRight')
    expect(travelled).toEqual(['plan'])
    key(el, 'ArrowLeft')
    expect(travelled).toEqual(['plan'])
  })
})

describe('<convey-slider> practice and the first-use Tell', () => {
  it('teaches until practice has, or the person has used it, or tell is false', () => {
    document.body.innerHTML = `<convey-system><convey-slider label="A" value="10"></convey-slider><convey-slider label="B" value="10" tell="false"></convey-slider></convey-system>`
    const [a, b] = Array.from(document.querySelectorAll('convey-slider')) as ConveySliderElement[]
    expect(a!.telling).toBe(true)
    expect(b!.telling).toBe(false)
    a!.practiceRegistry.seed('ConveySlider', 3)
    // Sliders share one count by default: B (practice 3) would not play either.
    expect(a!.practiceRegistry).toBe(b!.practiceRegistry)
    expect(a!.telling).toBe(false)
    a!.practiceRegistry.seed('ConveySlider', 0)
    expect(a!.telling).toBe(true)
    key(a!, 'ArrowRight')
    expect(a!.telling).toBe(false)
  })

  it('does not play while blocked as a whole or yielding', () => {
    document.body.innerHTML = `<convey-system><convey-slider label="A" value="10" state="blocked"></convey-slider></convey-system>`
    const a = document.querySelector('convey-slider') as ConveySliderElement
    expect(a.telling).toBe(false)
    a.setAttribute('locked-ranges', '[[50,60]]')
    expect(a.telling).toBe(true)
    a.state = 'yielding'
    expect(a.telling).toBe(false)
  })

  it('counts under the practice key and a registry of its own', () => {
    const el = make('value="10" practice-key="opacity"')
    const registry = new ConveyPracticeRegistry()
    el.practiceRegistry = registry
    expect(el.practiceKey).toBe('opacity')
    expect(registry.operationCount('opacity')).toBe(0)
  })
})

// ── The idle wiggle, on a fake clock ─────────────────────────────────────────────────────

describe('<convey-slider> idle wiggle', () => {
  const realAnimate = (Element.prototype as { animate?: unknown }).animate

  beforeEach(() => {
    vi.useFakeTimers()
    // A stand-in for Web Animations that finishes on the fake clock, so a wiggle takes time.
    ;(Element.prototype as unknown as { animate: unknown }).animate = function (_frames: unknown, options: { duration: number }) {
      let rejectFinished: (e: unknown) => void = () => {}
      const finished = new Promise<void>((resolve, reject) => {
        rejectFinished = reject
        setTimeout(resolve, options.duration)
      })
      finished.catch(() => undefined)
      return {
        finished,
        cancel: () => rejectFinished(new DOMException('cancelled', 'AbortError')),
        addEventListener: () => {},
        commitStyles: () => {},
        effect: { getTiming: () => ({ duration: options.duration }) },
      }
    }
  })

  afterEach(() => {
    if (realAnimate === undefined) delete (Element.prototype as { animate?: unknown }).animate
    else (Element.prototype as unknown as { animate: unknown }).animate = realAnimate
  })

  function three(attrs = ''): { sliders: ConveySliderElement[]; registry: ConveyWiggleRegistry; log: Array<[number, string, number]> } {
    const registry = new ConveyWiggleRegistry(2000, () => Date.now())
    const log: Array<[number, string, number]> = []
    document.body.innerHTML = `<convey-system>${[0, 1, 2]
      .map((i) => `<convey-slider label="S${i}" value="${10 * i}" tell="false" ${attrs}></convey-slider>`)
      .join('')}</convey-system>`
    const sliders = Array.from(document.querySelectorAll('convey-slider')) as ConveySliderElement[]
    sliders.forEach((s, i) => {
      s.random = () => 0 // every wait is 7 s
      s.wiggleRegistry = registry
      s.addEventListener('convey-wiggle', (e) => log.push([Date.now(), (e as CustomEvent).detail.phase, i]))
    })
    return { sliders, registry, log }
  }

  it('waits 7 to 15 seconds, then wiggles four legs along the axis', async () => {
    const { sliders, log } = three()
    await vi.advanceTimersByTimeAsync(6900)
    expect(log).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(200)
    expect(log.filter(([, p]) => p === 'begin')).toHaveLength(1)
    expect(sliders.some((s) => s.wiggling)).toBe(true)
  })

  it('takes turns across three sliders: never two at once, and a quiet gap after each', async () => {
    const { registry, log } = three()
    await vi.advanceTimersByTimeAsync(120_000)
    const begins = log.filter(([, p]) => p === 'begin')
    expect(begins.length).toBeGreaterThanOrEqual(4)
    // Replay the log: at most one wiggling at a time, and the gap from an end to the next begin >= 2 s.
    let active = -1
    let lastEnd = -Infinity
    for (const [time, phase, who] of log) {
      if (phase === 'begin') {
        expect(active, `slider ${who} began while ${active} was wiggling`).toBe(-1)
        expect(time - lastEnd, 'quiet gap').toBeGreaterThanOrEqual(2000)
        active = who
      } else {
        expect(active).toBe(who)
        active = -1
        lastEnd = time
      }
    }
    // All three get a turn over time.
    expect(new Set(begins.map(([, , who]) => who)).size).toBe(3)
    expect(registry.isWiggling === (active !== -1)).toBe(true)
  })

  it('shares the system registry by default, and wiggle="false" opts a slider out', async () => {
    document.body.innerHTML = `<convey-system><convey-slider label="A" tell="false"></convey-slider><convey-slider label="B" tell="false" wiggle="false"></convey-slider></convey-system>`
    const system = document.querySelector('convey-system') as ConveySystemElement
    const [a, b] = Array.from(document.querySelectorAll('convey-slider')) as ConveySliderElement[]
    expect(a!.wiggleRegistry).toBe(system.wiggleRegistry)
    expect(b!.wiggleRegistry).toBe(system.wiggleRegistry)
    let began = 0
    b!.addEventListener('convey-wiggle', () => began++)
    a!.random = () => 0
    b!.random = () => 0
    await vi.advanceTimersByTimeAsync(30_000)
    expect(began).toBe(0)
  })

  it('does not wiggle while the first-use Tell plays, blocked, refused, yielding, focused or held', async () => {
    for (const attrs of ['state="blocked"', 'state="refused"', 'state="yielding"', 'state="blocked" locked-ranges="[[50,60]]"']) {
      const { log } = three(attrs)
      await vi.advanceTimersByTimeAsync(40_000)
      expect(log, attrs).toHaveLength(0)
      document.body.innerHTML = ''
    }
    // The Tell is still due (tell is not false here): no wiggle.
    document.body.innerHTML = `<convey-system><convey-slider label="T" value="1"></convey-slider></convey-system>`
    const t = document.querySelector('convey-slider') as ConveySliderElement
    t.random = () => 0
    const log: string[] = []
    t.addEventListener('convey-wiggle', () => log.push('w'))
    expect(t.telling).toBe(true)
    await vi.advanceTimersByTimeAsync(40_000)
    expect(log).toHaveLength(0)
    // Focus stops a wiggle, blur lets it start again.
    document.body.innerHTML = ''
    const { sliders, log: focusLog } = three()
    sliders[0]!.dispatchEvent(new FocusEvent('focus'))
    await vi.advanceTimersByTimeAsync(7_100)
    expect(focusLog.filter(([, p, who]) => p === 'begin' && who === 0)).toHaveLength(0)
    sliders[0]!.dispatchEvent(new FocusEvent('blur'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(focusLog.some(([, p, who]) => p === 'begin' && who === 0)).toBe(true)
  })

  it('stops, and gives its turn back, when it becomes busy mid-wiggle', async () => {
    const { sliders, registry } = three()
    await vi.advanceTimersByTimeAsync(7_100)
    const mover = sliders.find((s) => s.wiggling)!
    expect(registry.isWiggling).toBe(true)
    mover.state = 'yielding'
    await vi.advanceTimersByTimeAsync(0)
    expect(mover.wiggling).toBe(false)
    expect(registry.isWiggling).toBe(false)
  })

  it('does not wiggle under reduced motion, and starts again when the policy lifts', async () => {
    ConveyMotionPolicy.set('test', 'rest')
    const { log } = three()
    await vi.advanceTimersByTimeAsync(40_000)
    expect(log).toHaveLength(0)
    ConveyMotionPolicy.clear('test')
    await vi.advanceTimersByTimeAsync(40_000)
    expect(log.some(([, p]) => p === 'begin')).toBe(true)
  })
})
