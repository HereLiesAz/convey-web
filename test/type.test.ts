import { describe, expect, it } from 'vitest'
import { ConveyType, ConveyTypeAxes, ConveyTypePreset, fontVariationSettings, toFontFaceCss } from '../src/tokens/type.js'

describe('ConveyType', () => {
  it('names the font family', () => {
    expect(ConveyType.FontFamily).toBe('Azrienoch')
  })
})

describe('ConveyTypeAxes', () => {
  it('matches Azrienoch\'s published axis ranges', () => {
    expect(ConveyTypeAxes.Weight).toEqual({ tag: 'wght', min: 100, max: 900, default: 400 })
    expect(ConveyTypeAxes.Width).toEqual({ tag: 'wdth', min: 0, max: 100, default: 100 })
    expect(ConveyTypeAxes.Serif).toEqual({ tag: 'SERF', min: 0, max: 100, default: 0 })
    expect(ConveyTypeAxes.Grade).toEqual({ tag: 'GRAD', min: -50, max: 50, default: 0 })
  })
})

describe('ConveyTypePreset', () => {
  it('covers every weight 100-900 in steps of 100 and both serif settings', () => {
    const w = ['Thin', 'ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black'] as const
    expect(w.map((n) => ConveyTypePreset[n].Weight)).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900])
    expect(ConveyTypePreset.Sans.Serif).toBe(0)
    expect(ConveyTypePreset.Slab.Serif).toBe(100)
    expect(ConveyTypePreset.Mono.Width).toBe(0)
  })

  it('stays inside the axes', () => {
    for (const v of Object.values(ConveyTypePreset)) {
      for (const [k, x] of Object.entries(v)) {
        const a = ConveyTypeAxes[k as keyof typeof ConveyTypeAxes]
        expect(x).toBeGreaterThanOrEqual(a.min)
        expect(x).toBeLessThanOrEqual(a.max)
      }
    }
  })
})

describe('fontVariationSettings', () => {
  it('uses every axis default with no arguments', () => {
    expect(fontVariationSettings()).toBe('"wght" 400, "wdth" 100, "SERF" 0, "GRAD" 0')
  })

  it('overrides only the given axes', () => {
    expect(fontVariationSettings({ Weight: 700, Serif: 100 })).toBe('"wght" 700, "wdth" 100, "SERF" 100, "GRAD" 0')
  })

  it('lets wdth reach 0 (Mono) and clamps below it', () => {
    expect(fontVariationSettings({ Width: 0 })).toBe('"wght" 400, "wdth" 0, "SERF" 0, "GRAD" 0')
    expect(fontVariationSettings({ Width: -5 })).toBe('"wght" 400, "wdth" 0, "SERF" 0, "GRAD" 0')
  })

  it('clamps out-of-range values into the axis', () => {
    expect(fontVariationSettings({ Weight: 10000 })).toBe('"wght" 900, "wdth" 100, "SERF" 0, "GRAD" 0')
    expect(fontVariationSettings({ Grade: -999 })).toBe('"wght" 400, "wdth" 100, "SERF" 0, "GRAD" -50')
  })

  it('matches ConveyTypePreset.Bold', () => {
    expect(fontVariationSettings(ConveyTypePreset.Bold)).toBe('"wght" 700, "wdth" 100, "SERF" 0, "GRAD" 0')
  })
})

describe('toFontFaceCss', () => {
  it('embeds the given URL and the weight/width axis ranges', () => {
    const css = toFontFaceCss('/fonts/Azrienoch-VF.woff2')
    expect(css).toContain("font-family: 'Azrienoch'")
    expect(css).toContain("url('/fonts/Azrienoch-VF.woff2') format('woff2')")
    expect(css).toContain('font-weight: 100 900')
    expect(css).toContain('font-stretch: 0% 100%')
  })
})
