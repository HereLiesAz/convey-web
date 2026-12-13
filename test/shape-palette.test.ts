import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/components/chip.js'
import '../src/components/card.js'
import '../src/components/switch.js'
import '../src/components/avatar.js'
import '../src/components/badge.js'
import '../src/components/list-item.js'
import '../src/components/navigation-bar.js'
import '../src/components/segmented-control.js'
import {
  ConveyShape,
  ConveyShapeSets,
  followShape,
  isPillSet,
  parseShape,
  parseShapeSet,
  resolveShape,
  shapeSet,
  shapeSetVariables,
  shapeVariables,
} from '../src/tokens/shape.js'
import { ConveyColor, ConveyColorVar, colorRoleOf, cssVariables, resolvePalette } from '../src/tokens/color.js'
import type { ConveySystemElement } from '../src/system.js'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('corner families (ConveyShapeSet)', () => {
  it('has convey\'s four presets with the same pairs', () => {
    expect(ConveyShapeSets.Pill).toEqual({ control: ConveyShape.Circle, surface: ConveyShape.ExtraLarge })
    expect(ConveyShapeSets.Soft).toEqual({ control: ConveyShape.Large, surface: ConveyShape.Large })
    expect(ConveyShapeSets.Organic).toEqual({ control: ConveyShape.Squircle, surface: ConveyShape.Squircle })
    expect(ConveyShapeSets.Rectangle).toEqual({ control: ConveyShape.None, surface: ConveyShape.None })
  })

  it('Pill publishes nothing, so every element keeps its own look', () => {
    expect(shapeSetVariables(ConveyShapeSets.Pill)).toEqual({})
    expect(isPillSet(ConveyShapeSets.Pill)).toBe(true)
    expect(isPillSet(ConveyShapeSets.Soft)).toBe(false)
  })

  it('publishes control and surface radii, and clip-paths, for any other family', () => {
    expect(shapeSetVariables(ConveyShapeSets.Soft)).toEqual({
      '--convey-shape-control': '16px',
      '--convey-shape-control-clip': 'none',
      '--convey-shape-surface': '16px',
      '--convey-shape-surface-clip': 'none',
    })
    expect(shapeSetVariables(ConveyShapeSets.Rectangle)['--convey-shape-control']).toBe('0px')
  })

  it('publishes a chamfer as a clip-path with no radius', () => {
    const vars = shapeSetVariables(shapeSet(ConveyShape.CutSmall, ConveyShape.None))
    expect(vars['--convey-shape-control']).toBe('0px')
    expect(vars['--convey-shape-control-clip']).toBe(ConveyShape.CutSmall.clipPath)
    expect(vars['--convey-shape-surface-clip']).toBe('none')
  })

  it('a Circle control in a custom family is published as a pill (999px), not an ellipse', () => {
    const vars = shapeSetVariables(shapeSet(ConveyShape.Circle, ConveyShape.None))
    expect(vars['--convey-shape-control']).toBe('999px')
  })

  it('parses presets, token names, radii and pairs; rejects the rest', () => {
    expect(parseShapeSet('soft')).toBe(ConveyShapeSets.Soft)
    expect(parseShapeSet(' Rectangle ')).toBe(ConveyShapeSets.Rectangle)
    expect(parseShapeSet('large, none')).toEqual(shapeSet(ConveyShape.Large, ConveyShape.None))
    expect(parseShapeSet('cut-small / 8px')).toEqual(shapeSet(ConveyShape.CutSmall, { name: '8px', borderRadius: '8px' }))
    expect(parseShapeSet('extra-large')).toEqual(shapeSet(ConveyShape.ExtraLarge, ConveyShape.ExtraLarge))
    expect(parseShape('35%')?.borderRadius).toBe('35%')
    expect(parseShapeSet('wobbly')).toBeUndefined()
    expect(parseShapeSet('a, b, c')).toBeUndefined()
    expect(parseShapeSet('url(x)')).toBeUndefined()
    expect(parseShapeSet('8px; color: red')).toBeUndefined()
  })

  it('followShape reads the variable and falls back to the element\'s own look', () => {
    expect(followShape('control', '999px')).toBe(
      'border-radius: var(--convey-shape-control, 999px); clip-path: var(--convey-shape-control-clip, none);',
    )
    expect(followShape('surface', '12px')).toContain('var(--convey-shape-surface, 12px)')
  })

  it('resolveShape: an explicit shape wins; the default follows the family unless it is Pill', () => {
    const pickSurface = (s: { surface: typeof ConveyShape.Medium }) => s.surface
    expect(resolveShape(ConveyShape.Small, ConveyShape.Medium, ConveyShapeSets.Soft, pickSurface)).toBe(ConveyShape.Small)
    expect(resolveShape(undefined, ConveyShape.Medium, ConveyShapeSets.Pill, pickSurface)).toBe(ConveyShape.Medium)
    expect(resolveShape(ConveyShape.Medium, ConveyShape.Medium, ConveyShapeSets.Soft, pickSurface)).toBe(ConveyShape.Large)
  })
})

describe('<convey-system shape>', () => {
  const mount = (attrs = '') => {
    document.body.innerHTML = `<convey-system ${attrs}></convey-system>`
    return document.querySelector('convey-system') as ConveySystemElement
  }

  it('sets nothing by default', () => {
    const system = mount()
    expect(system.style.getPropertyValue(shapeVariables.control)).toBe('')
    expect(system.shape).toBe(ConveyShapeSets.Pill)
  })

  it('publishes the family from the attribute, live, and removes it again', () => {
    const system = mount('shape="rectangle"')
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('0px')
    system.setAttribute('shape', 'soft')
    expect(system.style.getPropertyValue('--convey-shape-surface')).toBe('16px')
    system.setAttribute('shape', 'pill')
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('')
    system.removeAttribute('shape')
    expect(system.style.getPropertyValue('--convey-shape-surface')).toBe('')
  })

  it('takes a ConveyShapeSet or a string as a property', () => {
    const system = mount()
    system.shape = ConveyShapeSets.Organic
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('35%')
    system.shape = 'large, none'
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('16px')
    expect(system.style.getPropertyValue('--convey-shape-surface')).toBe('0px')
    system.shape = undefined
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('')
  })

  it('warns and keeps Pill for text that is not a family', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const system = mount('shape="wobbly"')
    expect(system.shape).toBe(ConveyShapeSets.Pill)
    expect(warn).toHaveBeenCalled()
    expect(system.style.getPropertyValue('--convey-shape-control')).toBe('')
  })

  it('leaves other inline styles alone', () => {
    const system = mount('style="--mine: 1" shape="soft"')
    system.setAttribute('shape', 'pill')
    expect(system.style.getPropertyValue('--mine')).toBe('1')
  })
})

describe('components read the family, with their own look as the fallback', () => {
  const radiusRule = (tag: string, selector: string): string => {
    document.body.innerHTML = `<${tag}></${tag}>`
    const css = (document.querySelector(tag) as HTMLElement).shadowRoot!.querySelector('style')!.textContent!
    const block = css.split('}').find((b) => b.trim().startsWith(selector))
    expect(block, `${tag} ${selector}`).toBeDefined()
    return block!
  }

  it.each([
    ['convey-chip', '.chip {', 'control', '999px'],
    ['convey-chip', '.remove {', 'control', '50%'],
    ['convey-avatar', '.circle {', 'control', '50%'],
    ['convey-badge', '.badge {', 'control', '50%'],
    ['convey-switch', '.track {', 'control', '999px'],
    ['convey-switch', '.thumb {', 'control', '50%'],
    ['convey-segmented-control', '.track {', 'control', '999px'],
    ['convey-segmented-control', '.indicator {', 'control', '999px'],
    ['convey-navigation-bar', '.pill {', 'control', '999px'],
    ['convey-card', '.surface {', 'surface', '12px'],
    ['convey-list-item', '.row {', 'surface', '0'],
  ])('%s %s follows %s (default %s)', (tag, selector, kind, legacy) => {
    const block = radiusRule(tag, selector)
    expect(block).toContain(`var(--convey-shape-${kind}, ${legacy})`)
    expect(block).toContain(`var(--convey-shape-${kind}-clip, none)`)
  })
})

describe('palette', () => {
  it('has a CSS variable and a var() with the reference fallback for every role', () => {
    for (const role of Object.keys(ConveyColor) as (keyof typeof ConveyColor)[]) {
      expect(ConveyColorVar[role]).toBe(`var(${cssVariables[role]}, ${ConveyColor[role]})`)
    }
    expect(ConveyColorVar.OnSurfaceVariant).toBe('var(--convey-on-surface-variant, #CAC4D0)')
  })

  it('has every role convey\'s ConveyPalette has', () => {
    const roles = [
      'Primary', 'OnPrimary', 'PrimaryContainer', 'OnPrimaryContainer', 'PrimaryFixed', 'PrimaryFixedDim',
      'Secondary', 'OnSecondary', 'SecondaryContainer', 'OnSecondaryContainer',
      'Tertiary', 'OnTertiary', 'TertiaryContainer', 'OnTertiaryContainer',
      'Error', 'OnError', 'ErrorContainer', 'OnErrorContainer',
      'Warning', 'OnWarning', 'WarningContainer', 'OnWarningContainer',
      'Success', 'OnSuccess', 'SuccessContainer', 'OnSuccessContainer',
      'Surface', 'SurfaceDim', 'SurfaceBright', 'OnSurface', 'SurfaceVariant', 'OnSurfaceVariant',
      'SurfaceContainerLowest', 'SurfaceContainerLow', 'SurfaceContainer', 'SurfaceContainerHigh', 'SurfaceContainerHighest',
      'Outline', 'OutlineVariant', 'InverseSurface', 'InverseOnSurface', 'InversePrimary', 'Scrim', 'Shadow',
    ]
    expect(Object.keys(ConveyColor).sort()).toEqual([...roles].sort())
  })

  it('resolves overrides by role in any case, ignoring unknown roles and empty values', () => {
    const unknown: string[] = []
    const p = resolvePalette({ surface: '#000', 'on-surface': '#fff', InverseSurface: ' #111 ', nope: 'red', primary: '' }, (k) =>
      unknown.push(k),
    )
    expect(p.Surface).toBe('#000')
    expect(p.OnSurface).toBe('#fff')
    expect(p.InverseSurface).toBe('#111')
    expect(p.Primary).toBe(ConveyColor.Primary)
    expect(unknown).toEqual(['nope'])
    expect(colorRoleOf('surface_container_high')).toBe('SurfaceContainerHigh')
  })

  it('is published on <convey-system> as custom properties, only for roles that differ', () => {
    document.body.innerHTML = '<convey-system palette=\'{"surface":"#000","onSurface":"#fff","primary":"#D0BCFF"}\'></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.style.getPropertyValue('--convey-surface')).toBe('#000')
    expect(system.style.getPropertyValue('--convey-on-surface')).toBe('#fff')
    expect(system.style.getPropertyValue('--convey-primary')).toBe('')
    expect(system.palette.Surface).toBe('#000')
    expect(system.palette.Primary).toBe(ConveyColor.Primary)
  })

  it('changes live from the property and back to the attribute', () => {
    document.body.innerHTML = '<convey-system palette=\'{"surface":"#000"}\'></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    system.palette = { Outline: '#abc' }
    expect(system.style.getPropertyValue('--convey-outline')).toBe('#abc')
    expect(system.style.getPropertyValue('--convey-surface')).toBe('')
    system.palette = undefined
    expect(system.style.getPropertyValue('--convey-surface')).toBe('#000')
    expect(system.style.getPropertyValue('--convey-outline')).toBe('')
  })

  it('warns and keeps the reference palette for a palette that is not a JSON object', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    document.body.innerHTML = '<convey-system palette="blue"></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.palette.Surface).toBe(ConveyColor.Surface)
    expect(warn).toHaveBeenCalled()
  })

  it('components paint with var() so the override reaches them', () => {
    document.body.innerHTML = '<convey-badge count="3"><span>x</span></convey-badge><convey-chip selected>a</convey-chip>'
    const badge = document.querySelector('convey-badge')!.shadowRoot!.querySelector('.badge') as HTMLElement
    expect(badge.style.backgroundColor).toBe('var(--convey-error, #F2B8B5)')
    const chip = document.querySelector('convey-chip')!.shadowRoot!.querySelector('.chip') as HTMLElement
    expect(chip.style.backgroundColor).toBe('var(--convey-secondary-container, #4A4458)')
  })
})

describe('fontFamily', () => {
  it('is unset by default', () => {
    document.body.innerHTML = '<convey-system></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.fontFamily).toBeNull()
    expect(system.style.fontFamily).toBe('')
    expect(system.style.getPropertyValue('--convey-font-family')).toBe('')
  })

  it('applies from the attribute and the property, and clears', () => {
    document.body.innerHTML = '<convey-system font-family="Georgia, serif"></convey-system>'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(system.style.fontFamily).toBe('Georgia, serif')
    expect(system.style.getPropertyValue('--convey-font-family')).toBe('Georgia, serif')
    system.fontFamily = 'Menlo'
    expect(system.style.fontFamily).toBe('Menlo')
    system.fontFamily = null
    expect(system.style.fontFamily).toBe('')
    expect(system.style.getPropertyValue('--convey-font-family')).toBe('')
    system.fontFamily = undefined
    expect(system.fontFamily).toBe('Georgia, serif')
    system.removeAttribute('font-family')
    expect(system.style.fontFamily).toBe('')
  })
})

describe('chip outline and touch target', () => {
  const mount = (attrs: string) => {
    document.body.innerHTML = `<convey-chip ${attrs}>Draft</convey-chip>`
    const el = document.querySelector('convey-chip') as HTMLElement
    const root = el.shadowRoot!
    return { el, chip: root.querySelector('.chip') as HTMLElement, target: root.querySelector('.target') as HTMLElement }
  }

  it('puts the outline on the visible chip, not the touch-target box', () => {
    const { el, chip, target } = mount('clickable outline-color="red" outline-width="2px"')
    expect(chip.style.getPropertyValue('--convey-chip-outline-color')).toBe('red')
    expect(chip.style.getPropertyValue('--convey-chip-outline-width')).toBe('2px')
    expect(target.style.getPropertyValue('--convey-chip-outline-color')).toBe('')
    expect(el.style.getPropertyValue('--convey-chip-outline-color')).toBe('')
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toMatch(/\.chip \{[^}]*box-shadow: inset 0 0 0 var\(--convey-chip-outline-width, 1px\) var\(--convey-chip-outline-color, transparent\)/)
  })

  it('draws no outline unless one is asked for, and follows the attributes live', () => {
    const { el, chip } = mount('')
    expect(chip.style.getPropertyValue('--convey-chip-outline-color')).toBe('')
    el.setAttribute('outline-color', 'blue')
    expect(chip.style.getPropertyValue('--convey-chip-outline-color')).toBe('blue')
    el.removeAttribute('outline-color')
    expect(chip.style.getPropertyValue('--convey-chip-outline-color')).toBe('')
  })

  it('min-touch-target overrides the 48dp default, and none opts out', () => {
    const { el, target } = mount('clickable min-touch-target="4rem"')
    expect(target.style.getPropertyValue('--convey-chip-min-touch-target')).toBe('4rem')
    el.setAttribute('min-touch-target', 'none')
    expect(target.style.getPropertyValue('--convey-chip-min-touch-target')).toBe('0px')
    el.removeAttribute('min-touch-target')
    expect(target.style.getPropertyValue('--convey-chip-min-touch-target')).toBe('')
  })

  it('a click on the touch-target box (not the chip) activates a clickable chip', () => {
    const { el, target } = mount('clickable')
    let clicks = 0
    el.addEventListener('convey-click', () => clicks++)
    target.click()
    expect(clicks).toBe(1)
  })
})
