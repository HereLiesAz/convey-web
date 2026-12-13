import { afterEach, describe, expect, it } from 'vitest'
import '../src/system.js'
import '../src/components/chip.js'
import '../src/components/switch.js'
import '../src/components/card.js'
import '../src/components/badge.js'
import '../src/components/avatar.js'
import { ConveyState } from '../src/state.js'
import { evolvedGateText, evolvedStateLabel } from '../src/evolved.js'
import type { ConveyChipElement } from '../src/components/chip.js'
import type { ConveySwitchElement } from '../src/components/switch.js'
import type { ConveyCardElement } from '../src/components/card.js'
import type { ConveyBadgeElement } from '../src/components/badge.js'
import type { ConveyAvatarElement } from '../src/components/avatar.js'

// The five "evolved" elements take the nine states in place (convey's chip, switch, card, badge, avatar).

afterEach(() => {
  document.body.innerHTML = ''
})

const q = <T extends Element>(el: Element, sel: string): T => el.shadowRoot!.querySelector(sel) as T
const mount = <T extends HTMLElement>(html: string): T => {
  document.body.innerHTML = html
  return document.body.firstElementChild as T
}
const listen = (el: Element, name: string): unknown[] => {
  const seen: unknown[] = []
  el.addEventListener(name, (e) => seen.push((e as CustomEvent).detail))
  return seen
}

describe('evolvedStateLabel (convey: never falls back to rest)', () => {
  const labels = { rest: 'Rest', selected: 'Sel', blocked: 'Pro only', yielding: 'Saving', settled: 'Saved', residue: 'Undo it' }
  it('says blocked, refused (falling back to blocked), yielding, settled and residue; nothing else', () => {
    expect(evolvedStateLabel(ConveyState.Blocked, labels)).toBe('Pro only')
    expect(evolvedStateLabel(ConveyState.Refused, labels)).toBe('Pro only')
    expect(evolvedStateLabel(ConveyState.Refused, { ...labels, refused: 'No' })).toBe('No')
    expect(evolvedStateLabel(ConveyState.Yielding, labels)).toBe('Saving')
    expect(evolvedStateLabel(ConveyState.Settled, labels)).toBe('Saved')
    expect(evolvedStateLabel(ConveyState.Residue, labels)).toBe('Undo it')
    for (const s of [ConveyState.Rest, ConveyState.Pressed, ConveyState.Focused, ConveyState.Selected]) {
      expect(evolvedStateLabel(s, labels)).toBeNull()
    }
    expect(evolvedStateLabel(ConveyState.Blocked, { blocked: '  ' })).toBeNull()
  })
  it('the card line is only for blocked and refused', () => {
    expect(evolvedGateText(ConveyState.Blocked, { blocked: 'Why' })).toBe('Why')
    expect(evolvedGateText(ConveyState.Refused, { blocked: 'Why' })).toBe('Why')
    expect(evolvedGateText(ConveyState.Yielding, { yielding: 'Busy', blocked: 'Why' })).toBeNull()
  })
})

describe('<convey-chip state>', () => {
  const blocked = `<convey-chip clickable removable state="blocked" labels='{"blocked":"Pro only"}'>Halftone</convey-chip>`

  it('is a stateful element that keeps its parts and is never disabled', () => {
    const el = mount<ConveyChipElement>(blocked)
    expect(el.state).toBe('blocked')
    expect(q(el, '.chip')).not.toBeNull()
    expect(q(el, '.target')).not.toBeNull()
    expect(el.hasAttribute('disabled')).toBe(false)
    expect(el.getAttribute('aria-disabled')).toBeNull()
    expect(q(el, '.chip').getAttribute('aria-description')).toBe('Pro only')
  })

  it('blocked: a press refuses (reason in the event) and neither convey-click nor convey-remove fires', () => {
    const presses: Array<(el: ConveyChipElement) => void> = [
      (el) => q<HTMLElement>(el, '.chip').click(),
      (el) => q<HTMLElement>(el, '.remove').click(),
      (el) => q(el, '.chip').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })),
    ]
    for (const press of presses) {
      const el = mount<ConveyChipElement>(blocked)
      const clicks = listen(el, 'convey-click')
      const removes = listen(el, 'convey-remove')
      const refusals = listen(el, 'convey-refuse')
      press(el)
      expect(clicks).toEqual([])
      expect(removes).toEqual([])
      expect(refusals).toEqual([{ reason: 'Pro only' }])
      expect(el.state).toBe('refused')
    }
  })

  it('yielding ignores presses; rest still acts', () => {
    const el = mount<ConveyChipElement>('<convey-chip clickable removable>Halftone</convey-chip>')
    const clicks = listen(el, 'convey-click')
    const removes = listen(el, 'convey-remove')
    q<HTMLElement>(el, '.chip').click()
    q<HTMLElement>(el, '.remove').click()
    expect(clicks).toHaveLength(1)
    expect(removes).toHaveLength(1)
    el.state = ConveyState.Yielding
    q<HTMLElement>(el, '.chip').click()
    q<HTMLElement>(el, '.remove').click()
    expect(clicks).toHaveLength(1)
    expect(removes).toHaveLength(1)
    expect(q(el, '.chip').getAttribute('aria-busy')).toBe('true')
  })

  it('the lock opens while blocked and closes after; the tick opens while selected', () => {
    const el = mount<ConveyChipElement>('<convey-chip clickable>Halftone</convey-chip>')
    const [check, lock] = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.glyph'))
    expect(check!.style.width).toBe('0px')
    expect(lock!.style.width).toBe('0px')
    el.state = ConveyState.Blocked
    expect(lock!.style.width).not.toBe('0px')
    expect(check!.style.width).toBe('0px')
    el.state = ConveyState.Selected
    expect(check!.style.width).not.toBe('0px')
    expect(lock!.style.width).toBe('0px')
    expect(q(el, '.chip').getAttribute('aria-pressed')).toBe('true')
    el.state = ConveyState.Rest
    expect(q(el, '.chip').getAttribute('aria-pressed')).toBe('false')
  })

  it('the selected state wears OnSurface; the selected attribute keeps its own look', () => {
    const flag = mount<ConveyChipElement>('<convey-chip selected>A</convey-chip>')
    const flagFill = q<HTMLElement>(flag, '.chip').style.backgroundColor
    const state = mount<ConveyChipElement>('<convey-chip state="selected">A</convey-chip>')
    expect(q<HTMLElement>(state, '.chip').style.backgroundColor).not.toBe(flagFill)
    expect(q<HTMLElement>(state, '.chip').style.backgroundColor).toContain('--convey-on-surface')
  })

  it('residue: the pill collapses and goes inert, Undo takes its place and fires convey-undo', () => {
    const el = mount<ConveyChipElement>(`<convey-chip clickable state="residue" labels='{"residue":"Undo Halftone"}'>Halftone</convey-chip>`)
    const undo = q<HTMLButtonElement>(el, '.undo')
    expect(undo.hidden).toBe(false)
    expect(undo.textContent).toBe('Undo Halftone')
    expect(q(el, '.collapse').hasAttribute('inert')).toBe(true)
    const undone = listen(el, 'convey-undo')
    const clicks = listen(el, 'convey-click')
    undo.click()
    expect(undone).toHaveLength(1)
    expect(clicks).toEqual([])
    el.state = ConveyState.Rest
    expect(undo.hidden).toBe(true)
    expect(q(el, '.collapse').hasAttribute('inert')).toBe(false)
  })

  it('residue without words says Undo', () => {
    const el = mount<ConveyChipElement>('<convey-chip state="residue">A</convey-chip>')
    expect(q(el, '.undo').textContent).toBe('Undo')
  })

  it('reports convey-state-change when the state changes after connecting', () => {
    const el = mount<ConveyChipElement>('<convey-chip>A</convey-chip>')
    const changes = listen(el, 'convey-state-change')
    el.state = ConveyState.Yielding
    expect(changes).toEqual([{ state: 'yielding', previous: 'rest' }])
  })
})

describe('<convey-switch state>', () => {
  it('blocked: a press does not toggle, fires no convey-change, refuses with the reason', () => {
    const el = mount<ConveySwitchElement>(`<convey-switch auto state="blocked" labels='{"blocked":"Owners only"}'></convey-switch>`)
    const changes = listen(el, 'convey-change')
    const refusals = listen(el, 'convey-refuse')
    el.click()
    expect(el.checked).toBe(false)
    expect(changes).toEqual([])
    expect(refusals).toEqual([{ reason: 'Owners only' }])
    const keyed = mount<ConveySwitchElement>(`<convey-switch auto state="blocked" labels='{"blocked":"Owners only"}'></convey-switch>`)
    const keyChanges = listen(keyed, 'convey-change')
    keyed.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    expect(keyChanges).toEqual([])
    expect(keyed.state).toBe('refused')
    expect(el.getAttribute('aria-disabled')).toBe('false')
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(el.getAttribute('aria-description')).toBe('Owners only')
  })

  it('yielding ignores a press and stretches the thumb by half its width', () => {
    const el = mount<ConveySwitchElement>('<convey-switch auto></convey-switch>')
    const changes = listen(el, 'convey-change')
    const thumb = q<HTMLElement>(el, '.thumb')
    expect(thumb.style.width).toBe('calc(24px)')
    el.state = ConveyState.Yielding
    expect(thumb.style.width).toBe('calc(36px)')
    el.click()
    expect(changes).toEqual([])
    expect(el.getAttribute('aria-busy')).toBe('true')
    el.state = ConveyState.Rest
    expect(thumb.style.width).toBe('calc(24px)')
  })

  it('draws the word for the state, else labels.selected while on and labels.rest while off', () => {
    const el = mount<ConveySwitchElement>(
      `<convey-switch labels='{"rest":"Off","selected":"On","yielding":"Saving","blocked":"Owners only"}'></convey-switch>`,
    )
    const word = q(el, '.word')
    expect(word.textContent).toBe('Off')
    el.checked = true
    expect(word.textContent).toBe('On')
    el.state = ConveyState.Yielding
    expect(word.textContent).toBe('Saving')
    el.state = ConveyState.Blocked
    expect(word.textContent).toBe('Owners only')
    el.state = ConveyState.Rest
    expect(word.textContent).toBe('On')
  })

  it('draws no word when there are no labels, and still toggles at rest', () => {
    const el = mount<ConveySwitchElement>('<convey-switch auto></convey-switch>')
    expect(q(el, '.word').textContent).toBe('')
    el.click()
    expect(el.checked).toBe(true)
  })

  it('disabled still disables, and is not what blocked does', () => {
    const el = mount<ConveySwitchElement>('<convey-switch auto disabled></convey-switch>')
    expect(el.getAttribute('aria-disabled')).toBe('true')
    const blocked = mount<ConveySwitchElement>('<convey-switch state="blocked"></convey-switch>')
    expect(blocked.getAttribute('aria-disabled')).toBe('false')
  })
})

describe('<convey-card state>', () => {
  const labels = `labels='{"blocked":"Needs Pro to archive","residue":"Archived"}'`

  it('blocked: opens the reason line, a press of a clickable card refuses instead of clicking', () => {
    const el = mount<ConveyCardElement>(`<convey-card clickable state="blocked" ${labels}><span>Studio notes</span></convey-card>`)
    expect(q(el, '.gate-text').textContent).toBe('Needs Pro to archive ›')
    expect(q(el, '.gate').hasAttribute('inert')).toBe(false)
    expect(q(el, '.surface').getAttribute('aria-description')).toBe('Needs Pro to archive')
    const clicks = listen(el, 'convey-click')
    const refusals = listen(el, 'convey-refuse')
    q<HTMLElement>(el, '.surface').click()
    expect(clicks).toEqual([])
    expect(refusals).toEqual([{ reason: 'Needs Pro to archive' }])
    expect(q(el, '.surface').getAttribute('role')).toBe('button')
  })

  it('the line closes with the state but keeps its words while it does', () => {
    const el = mount<ConveyCardElement>(`<convey-card state="blocked" ${labels}>x</convey-card>`)
    el.state = ConveyState.Rest
    expect(q(el, '.gate').hasAttribute('inert')).toBe(true)
    expect(q(el, '.gate-text').textContent).toBe('Needs Pro to archive ›')
  })

  it('yielding and the transient states ignore a press; rest clicks', () => {
    const el = mount<ConveyCardElement>('<convey-card clickable>x</convey-card>')
    const clicks = listen(el, 'convey-click')
    q<HTMLElement>(el, '.surface').click()
    el.state = ConveyState.Yielding
    q<HTMLElement>(el, '.surface').click()
    el.state = ConveyState.Settled
    q<HTMLElement>(el, '.surface').click()
    expect(clicks).toHaveLength(1)
  })

  it('residue: content is replaced by the trace and Undo; the card is not a button; Undo fires convey-undo', () => {
    const el = mount<ConveyCardElement>(`<convey-card clickable state="residue" undo-label="Restore" ${labels}><span>Studio notes</span></convey-card>`)
    expect(q(el, '.content').hasAttribute('inert')).toBe(true)
    expect(q(el, '.residue').hasAttribute('inert')).toBe(false)
    expect(q(el, '.trace').textContent).toBe('Archived')
    expect(q(el, '.undo').textContent).toBe('Restore')
    expect(q(el, '.surface').getAttribute('role')).toBeNull()
    expect(q<HTMLElement>(el, '.surface').style.boxShadow).toBe('none')
    const undone = listen(el, 'convey-undo')
    const clicks = listen(el, 'convey-click')
    q<HTMLElement>(el, '.undo').click()
    expect(undone).toHaveLength(1)
    expect(clicks).toEqual([])
  })

  it('selected wears OnSurface with Surface content; an explicit color still wins the fill', () => {
    const el = mount<ConveyCardElement>('<convey-card state="selected">x</convey-card>')
    expect(q<HTMLElement>(el, '.surface').style.backgroundColor).toContain('--convey-on-surface')
    expect(q<HTMLElement>(el, '.surface').style.color).toContain('--convey-surface')
    const own = mount<ConveyCardElement>('<convey-card state="selected" color="red">x</convey-card>')
    expect(q<HTMLElement>(own, '.surface').style.backgroundColor).toBe('red')
  })

  it('a static card keeps its look and publishes no role', () => {
    const el = mount<ConveyCardElement>('<convey-card>x</convey-card>')
    expect(q(el, '.surface').getAttribute('role')).toBeNull()
    expect(q(el, '.surface').getAttribute('aria-description')).toBeNull()
  })
})

describe('<convey-badge state>', () => {
  it('renders the state handed to it and keeps its count and bounce', () => {
    const el = mount<ConveyBadgeElement>('<convey-badge count="3" state="yielding"><button>bell</button></convey-badge>')
    expect(el.state).toBe('yielding')
    expect(q(el, '.label').textContent).toBe('3')
    expect(q(el, '.status').textContent).toBe('3 notifications')
  })

  it('labels.rest is the noun; the label attribute wins; blocked words go on the status', () => {
    const el = mount<ConveyBadgeElement>(`<convey-badge count="3" state="blocked" labels='{"rest":"unread","blocked":"Offline"}'><button>b</button></convey-badge>`)
    expect(q(el, '.status').textContent).toBe('3 unread')
    expect(q(el, '.status').getAttribute('aria-description')).toBe('Offline')
    el.setAttribute('label', 'messages')
    expect(q(el, '.status').textContent).toBe('3 messages')
  })

  it('is never disabled', () => {
    const el = mount<ConveyBadgeElement>('<convey-badge count="3"><button>b</button></convey-badge>')
    expect(el.getAttribute('aria-disabled')).toBeNull()
    expect(el.hasAttribute('disabled')).toBe(false)
  })
})

describe('<convey-avatar state>', () => {
  it('selected inverts to OnSurface with Surface initials; an explicit colour wins', () => {
    const el = mount<ConveyAvatarElement>('<convey-avatar name="Ada Lovelace" state="selected"></convey-avatar>')
    expect(q<HTMLElement>(el, '.circle').style.backgroundColor).toContain('--convey-on-surface')
    expect(q<HTMLElement>(el, '.initials').style.color).toContain('--convey-surface')
    el.state = ConveyState.Rest
    expect(q<HTMLElement>(el, '.circle').style.backgroundColor).toContain('--convey-secondary-container')
    const own = mount<ConveyAvatarElement>('<convey-avatar name="A" state="selected" background-color="red"></convey-avatar>')
    expect(q<HTMLElement>(own, '.circle').style.backgroundColor).toBe('red')
  })

  it('keeps aria-label as the name and publishes the reason as aria-description', () => {
    const el = mount<ConveyAvatarElement>(`<convey-avatar name="Ada" state="blocked" labels='{"blocked":"Offline"}'></convey-avatar>`)
    expect(el.getAttribute('role')).toBe('img')
    expect(el.getAttribute('aria-label')).toBe('Ada')
    expect(el.getAttribute('aria-description')).toBe('Offline')
  })
})
