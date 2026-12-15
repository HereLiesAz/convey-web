import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/field.js'
import {
  ConveyDefaultMaskCharacter,
  ConveyDefaultRevealLabels,
  conveyMaskAppendedOne,
  conveyMaskRevealMillis,
  conveyMaskRevealStart,
  conveyMaskText,
  conveyRevealDescription,
  conveyRevealLabels,
  type ConveyFieldElement,
} from '../src/field.js'
import { ConveyGrammar, buildConveyGrammar } from '../src/grammar.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'

afterEach(() => {
  document.body.innerHTML = ''
  ConveyMotionPolicy.clear('test')
})

// Mirrors convey's ConveyFieldMaskTest, then the element's attributes and properties. The sample text is
// obviously fake.

describe('mask text (convey: conveyMaskText)', () => {
  it('masks every character, or all but the clear tail', () => {
    expect(conveyMaskText('abc', '*', -1)).toBe('***')
    expect(conveyMaskText('abc', '*', 2)).toBe('**c')
    expect(conveyMaskText('', '*', 0)).toBe('')
    expect(conveyMaskText('abc', '*', 9)).toBe('***')
    expect(conveyMaskText('a\u{1F600}', '*', -1)).toBe('**')
  })

  it('keeps the default glyph a bullet', () => {
    expect(ConveyDefaultMaskCharacter).toBe('•')
  })
})

describe('last-character reveal rules (convey: conveyMaskAppendedOne, conveyMaskRevealStart)', () => {
  it('is exactly one code point appended at the end', () => {
    expect(conveyMaskAppendedOne('ab', 'abc')).toBe(true)
    expect(conveyMaskAppendedOne('', 'a')).toBe(true)
    expect(conveyMaskAppendedOne('ab', 'ab\u{1F600}')).toBe(true)
  })

  it('is not a delete, a replace, a mid-insert, a paste of several or a lone surrogate', () => {
    expect(conveyMaskAppendedOne('abc', 'ab')).toBe(false)
    expect(conveyMaskAppendedOne('abc', 'abd')).toBe(false)
    expect(conveyMaskAppendedOne('abc', 'aXbc')).toBe(false)
    expect(conveyMaskAppendedOne('ab', 'abcd')).toBe(false)
    expect(conveyMaskAppendedOne('ab', 'ab\u{1F600}\u{1F600}')).toBe(false)
    expect(conveyMaskAppendedOne('ab', 'ab\ud83d')).toBe(false)
    expect(conveyMaskAppendedOne('ab', 'ab')).toBe(false)
  })

  it('starts the clear tail at the old length, or nowhere', () => {
    expect(conveyMaskRevealStart('ab', 'abc', true)).toBe(2)
    expect(conveyMaskRevealStart('ab', 'abc', false)).toBe(-1)
    expect(conveyMaskRevealStart('abc', 'ab', true)).toBe(-1)
  })
})

describe('reveal time (convey: conveyMaskRevealMillis)', () => {
  it('is the grammar yield period, an override replaces it, 0 is off', () => {
    const grammar = ConveyGrammar.Default
    expect(conveyMaskRevealMillis(grammar, null)).toBe(1100)
    expect(conveyMaskRevealMillis(grammar, 300)).toBe(300)
    expect(conveyMaskRevealMillis(grammar, 0)).toBe(0)
    expect(conveyMaskRevealMillis(grammar, -5)).toBe(0)
    expect(conveyMaskRevealMillis(grammar, Number.NaN)).toBe(0)
  })

  it('follows a tuned grammar', () => {
    const grammar = buildConveyGrammar((g) => g.meaning('yield', 'working in place', { kind: 'tween', durationMillis: 640, easing: 'linear' }))
    expect(conveyMaskRevealMillis(grammar, null)).toBe(640)
  })

  it('is 0 under reduced motion and under a snapped yield, whatever the override says', () => {
    ConveyMotionPolicy.set('test', 'rest')
    expect(conveyMaskRevealMillis(ConveyGrammar.Default, null)).toBe(0)
    expect(conveyMaskRevealMillis(ConveyGrammar.Default, 900)).toBe(0)
    ConveyMotionPolicy.clear('test')
    expect(conveyMaskRevealMillis(buildConveyGrammar((g) => g.meaning('yield', 'working in place', { kind: 'snap' })), 900)).toBe(0)
  })
})

describe('reveal words (convey: ConveyRevealLabels, conveyRevealDescription)', () => {
  it('defaults to Show text, Hide text, shown and hidden', () => {
    expect(ConveyDefaultRevealLabels).toEqual({ show: 'Show text', hide: 'Hide text', shown: 'shown', hidden: 'hidden' })
    expect(conveyRevealLabels()).toEqual(ConveyDefaultRevealLabels)
    expect(conveyRevealLabels({ show: 'Zeigen', hide: '', shown: 3 })).toEqual({ ...ConveyDefaultRevealLabels, show: 'Zeigen' })
  })

  it('names the action it takes and describes the state it is in', () => {
    expect(conveyRevealDescription(ConveyDefaultRevealLabels, false)).toEqual(['Show text', 'hidden'])
    expect(conveyRevealDescription(ConveyDefaultRevealLabels, true)).toEqual(['Hide text', 'shown'])
  })
})

describe('<convey-field masked>', () => {
  const mount = (attrs: string): ConveyFieldElement => {
    document.body.innerHTML = `<convey-system><convey-field label="Phrase" ${attrs}></convey-field></convey-system>`
    return document.querySelector('convey-field') as ConveyFieldElement
  }
  const input = (el: ConveyFieldElement): HTMLInputElement => el.shadowRoot!.querySelector('input')!
  const eye = (el: ConveyFieldElement): HTMLButtonElement => el.shadowRoot!.querySelector('.eye')!

  it('defaults to unmasked with the documented property defaults, and changes nothing about an unmasked field', () => {
    const el = mount('type="email" autocomplete="email"')
    expect(el.masked).toBe(false)
    expect(el.maskCharacter).toBe('•')
    expect(el.revealable).toBe(true)
    expect(el.lastCharacterMillis).toBeNull()
    expect(el.shown).toBe(false)
    expect(el.revealLabels).toEqual(ConveyDefaultRevealLabels)
    expect(input(el).type).toBe('email')
    expect(input(el).getAttribute('autocomplete')).toBe('email')
    expect(input(el).hasAttribute('autocapitalize')).toBe(false)
    expect(input(el).hasAttribute('spellcheck')).toBe(false)
    expect(eye(el).hidden).toBe(true)
  })

  it('masks with a native password input and the hygiene attributes', () => {
    const el = mount('masked')
    expect(input(el).type).toBe('password')
    expect(input(el).getAttribute('autocapitalize')).toBe('off')
    expect(input(el).getAttribute('autocorrect')).toBe('off')
    expect(input(el).getAttribute('spellcheck')).toBe('false')
    expect(input(el).getAttribute('autocomplete')).toBe('off')
    expect(eye(el).hidden).toBe(false)
  })

  it('keeps a page-chosen autocomplete and reflects the properties to attributes', () => {
    const el = mount('masked autocomplete="current-password"')
    expect(input(el).getAttribute('autocomplete')).toBe('current-password')
    el.maskCharacter = '*'
    el.revealable = false
    el.lastCharacterMillis = 250
    expect(el.getAttribute('mask-character')).toBe('*')
    expect(el.getAttribute('revealable')).toBe('false')
    expect(el.getAttribute('last-character-millis')).toBe('250')
    expect(eye(el).hidden).toBe(true)
    el.lastCharacterMillis = null
    expect(el.hasAttribute('last-character-millis')).toBe(false)
    el.masked = false
    expect(input(el).type).toBe('text')
  })

  it('toggles shown with the control, the property and a fresh start when masked changes', () => {
    const el = mount('masked')
    el.value = 'sample-text'
    eye(el).click()
    expect(el.shown).toBe(true)
    expect(input(el).type).toBe('text')
    el.masked = false
    el.masked = true
    expect(el.shown).toBe(false)
    expect(input(el).type).toBe('password')
    expect(el.value).toBe('sample-text')
  })

  it('takes custom words from the attribute and the property, and ignores a bad attribute', () => {
    const el = mount(`masked reveal-labels='{"show":"Zeigen","hidden":"verborgen"}'`)
    expect([eye(el).getAttribute('aria-label'), eye(el).getAttribute('aria-description')]).toEqual(['Zeigen', 'verborgen'])
    el.setAttribute('reveal-labels', 'not json')
    expect(eye(el).getAttribute('aria-label')).toBe('Show text')
    el.revealLabels = { hide: 'B' }
    el.shown = true
    expect(eye(el).getAttribute('aria-label')).toBe('B')
  })

  it('withholds copy and cut while masked and keeps the value out of every attribute it sets', () => {
    const el = mount('masked')
    el.value = 'sample-text'
    const copy = new Event('copy', { cancelable: true, bubbles: true })
    input(el).dispatchEvent(copy)
    expect(copy.defaultPrevented).toBe(true)
    for (const node of el.shadowRoot!.querySelectorAll('*')) {
      for (const attr of Array.from(node.attributes)) expect(attr.value).not.toContain('sample-text')
    }
    el.masked = false
    const free = new Event('copy', { cancelable: true, bubbles: true })
    input(el).dispatchEvent(free)
    expect(free.defaultPrevented).toBe(false)
  })

  it('does not write to the console', () => {
    const logged: unknown[][] = []
    const original = { log: console.log, warn: console.warn, error: console.error, info: console.info, debug: console.debug }
    for (const name of Object.keys(original) as (keyof typeof original)[]) console[name] = (...args: unknown[]) => void logged.push(args)
    try {
      const el = mount('masked')
      el.value = 'sample-text'
      eye(el).click()
      el.state = 'refused'
    } finally {
      Object.assign(console, original)
    }
    expect(logged).toEqual([])
  })
})
