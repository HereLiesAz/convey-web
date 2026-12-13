import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/escort.js'
import '../src/offer.js'
import '../src/yield.js'
import '../src/affordance.js'
import { applyConveyAffordance, ConveyAffordance } from '../src/affordance.js'
import { ConveyGate } from '../src/escort.js'
import type { ConveyEscortedElement } from '../src/escort.js'
import type { ConveyOfferElement } from '../src/offer.js'
import { buildConveyGrammar, ConveyGrammar } from '../src/grammar.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

// Every timing that used to be written at the call site (the Refuse shake in escort and offer,
// the Yield loop, the Tell-timed affordance hints) now reads the grammar: these check that the
// default grammar reproduces the timing and that a custom grammar changes it.

interface Played {
  el: HTMLElement
  keyframes: Keyframe[]
  options: KeyframeAnimationOptions
}

let played: Played[] = []
let original: unknown
const proto = HTMLElement.prototype as unknown as { animate?: unknown }

beforeEach(() => {
  played = []
  original = proto.animate
  proto.animate = function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    played.push({ el: this, keyframes, options })
    return {
      addEventListener() {},
      cancel() {},
      commitStyles() {},
      finished: Promise.resolve(),
    }
  }
})
afterEach(() => {
  if (original === undefined) delete proto.animate
  else proto.animate = original
  ConveyMotionPolicy.clear('test')
  document.body.innerHTML = ''
})

const custom = ConveyGrammar.Default.extend(() => {})
const slow = buildConveyGrammar((g) => {
  g.meaning('morph', 'm', { kind: 'tween', durationMillis: 10, easing: 'linear' })
  g.meaning('refuse', 'r', { kind: 'tween', durationMillis: 777, easing: 'steps(3)' })
  g.meaning('yield', 'y', { kind: 'tween', durationMillis: 3000, easing: 'ease-in' })
  g.meaning('tell', 't', { kind: 'tween', durationMillis: 2800, easing: 'ease-in-out' })
})
/** A grammar from before refuse/yield/tell existed: the original eight only. */
const legacy = buildConveyGrammar((g) => {
  for (const m of ['navigate', 'reveal', 'confirm', 'dismiss', 'morph', 'load', 'error', 'delight']) {
    g.meaning(m, m, ConveyGrammar.Default.get(m))
  }
})

/** A `<convey-system>` carrying `grammar` before `html` connects inside it. */
function withSystem(html: string, grammar?: ConveyGrammar): HTMLElement {
  document.body.innerHTML = '<convey-system></convey-system>'
  const system = document.querySelector('convey-system') as HTMLElement & { grammar: ConveyGrammar }
  if (grammar) system.grammar = grammar
  system.innerHTML = html
  return system
}

const isShake = (p: Played) => JSON.stringify(p.keyframes).includes('-6px 0px')
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the Refuse shake reads the grammar', () => {
  async function refuseEscorted(grammar?: ConveyGrammar): Promise<Played> {
    withSystem('<convey-escorted><button>Go</button></convey-escorted>', grammar)
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => false)
    document.querySelector('button')!.click()
    await flush()
    const shake = played.find(isShake)
    expect(shake).toBeDefined()
    return shake!
  }

  async function refuseOffer(grammar?: ConveyGrammar): Promise<Played> {
    withSystem('<convey-offer phase="invite"><span slot="invite">Send</span></convey-offer>', grammar)
    const el = document.querySelector('convey-offer') as ConveyOfferElement
    el.gate = new ConveyGate('email', () => false)
    played = []
    ;(el.shadowRoot!.querySelector('.box') as HTMLElement).click()
    await flush()
    const shake = played.find(isShake)
    expect(shake).toBeDefined()
    return shake!
  }

  // The shake is the state engine's: the grammar sets the total time (split 20/30/25/25 into steps that
  // each ease on Compose's default tween curve), not an easing over the whole shake.
  it('<convey-escorted>: default refuse is 260 ms, added to any translate, stepping on the tween curve', async () => {
    const shake = await refuseEscorted()
    expect(shake.options).toMatchObject({ duration: 260, composite: 'add' })
    expect((shake.keyframes as Keyframe[]).map((k) => k.easing)).toEqual(Array(5).fill('cubic-bezier(0.4, 0, 0.2, 1)'))
    expect((shake.keyframes as Keyframe[]).map((k) => k.offset)).toEqual([0, 0.2, 0.5, 0.75, 1])
  })

  it('<convey-escorted>: a custom grammar changes it', async () => {
    expect((await refuseEscorted(slow)).options).toMatchObject({ duration: 777 })
  })

  it('<convey-offer>: default and custom', async () => {
    expect((await refuseOffer(custom)).options).toMatchObject({ duration: 260 })
    expect((await refuseOffer(slow)).options).toMatchObject({ duration: 777 })
  })

  it('a grammar without refuse keeps working on the default refuse', async () => {
    expect((await refuseEscorted(legacy)).options).toMatchObject({ duration: 260 })
    expect((await refuseOffer(legacy)).options).toMatchObject({ duration: 260 })
  })

  it('under rest nothing shakes and the escort still goes', async () => {
    ConveyMotionPolicy.set('test', 'rest')
    withSystem('<convey-gate-location identity="email"><input id="email" /></convey-gate-location><convey-escorted><button>Go</button></convey-escorted>')
    const el = document.querySelector('convey-escorted') as ConveyEscortedElement
    el.gate = new ConveyGate('email', () => false)
    document.querySelector('button')!.click()
    await flush()
    await flush()
    expect(played.filter(isShake)).toHaveLength(0)
    expect(document.activeElement?.id).toBe('email')
  })
})

describe('the Yield loop reads the grammar', () => {
  function loopOf(html: string, grammar?: ConveyGrammar): KeyframeAnimationOptions {
    withSystem(html, grammar)
    const loop = played.find((p) => p.options.iterations === Infinity)
    expect(loop).toBeDefined()
    return loop!.options
  }

  it('default yield: a 1100 ms period (550 ms per half) on the standard curve', () => {
    expect(loopOf('<convey-yield state="indeterminate"></convey-yield>')).toMatchObject({
      duration: 550,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    })
  })

  it('a custom grammar changes the period and easing', () => {
    expect(loopOf('<convey-yield state="indeterminate"></convey-yield>', slow)).toMatchObject({ duration: 1500, easing: 'ease-in' })
  })

  it('an explicit period attribute still wins over the grammar, keeping its easing', () => {
    expect(loopOf('<convey-yield state="indeterminate" period="800"></convey-yield>', slow)).toMatchObject({
      duration: 400,
      easing: 'ease-in',
    })
  })

  it('a grammar without yield uses the default; a snap yield keeps the 1100 ms loop', () => {
    expect(loopOf('<convey-yield state="indeterminate"></convey-yield>', legacy)).toMatchObject({ duration: 550 })
    played = []
    const snapYield = buildConveyGrammar((g) => g.meaning('yield', 'y', { kind: 'snap' }))
    expect(loopOf('<convey-yield state="indeterminate"></convey-yield>', snapYield)).toMatchObject({
      duration: 550,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    })
  })
})

describe('Tell-timed affordance hints read the grammar', () => {
  async function hint(kind: Parameters<typeof applyConveyAffordance>[1], grammar?: ConveyGrammar): Promise<KeyframeAnimationOptions | undefined> {
    const el = document.createElement('div')
    document.body.appendChild(el)
    applyConveyAffordance(el, kind, grammar)
    await new Promise((resolve) => setTimeout(resolve, 5))
    return played.find((p) => p.el === el)?.options
  }

  it('drag-hint: one cycle is one tell (1400 ms, standard curve), and a custom tell changes it', async () => {
    expect(await hint(ConveyAffordance.DragHint())).toMatchObject({ duration: 1400, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })
    played = []
    expect(await hint(ConveyAffordance.DragHint(), slow)).toMatchObject({ duration: 2800, easing: 'ease-in-out' })
  })

  it('swipe-hint and expand-hint: 500 ms at the default tell, scaled by a custom one', async () => {
    expect(await hint(ConveyAffordance.SwipeHint({ delay: 0 }))).toMatchObject({ duration: 500 })
    expect(await hint(ConveyAffordance.ExpandHint({ delay: 0 }))).toMatchObject({ duration: 500 })
    expect(await hint(ConveyAffordance.SwipeHint({ delay: 0 }), slow)).toMatchObject({ duration: 1000 })
    expect(await hint(ConveyAffordance.ExpandHint({ delay: 0 }), slow)).toMatchObject({ duration: 1000 })
  })

  it('a grammar without tell uses the default; a snap tell teaches nothing through these hints', async () => {
    expect(await hint(ConveyAffordance.DragHint(), legacy)).toMatchObject({ duration: 1400 })
    played = []
    const snapTell = buildConveyGrammar((g) => g.meaning('tell', 't', { kind: 'snap' }))
    expect(await hint(ConveyAffordance.DragHint(), snapTell)).toBeUndefined()
    expect(await hint(ConveyAffordance.SwipeHint({ delay: 0 }), snapTell)).toBeUndefined()
    expect(await hint(ConveyAffordance.ExpandHint({ delay: 0 }), snapTell)).toBeUndefined()
  })

  it("<convey-affordance> uses its <convey-system>'s grammar", async () => {
    withSystem('<convey-affordance kind="drag-hint"><button>Drag</button></convey-affordance>', slow)
    const button = document.querySelector('button')!
    const opts = played.filter((p) => p.el === button).at(-1)?.options
    expect(opts).toMatchObject({ duration: 2800, easing: 'ease-in-out' })
  })
})
