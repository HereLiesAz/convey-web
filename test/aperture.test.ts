import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/system.js'
import '../src/escort.js'
import '../src/aperture.js'
import {
  APERTURE_ANGLES,
  APERTURE_PIN,
  ConveyApertureJobs,
  apertureLabel,
  apertureOpening,
  apertureReason,
  isPermissionDenial,
  type ConveyApertureElement,
  type ConveyApertureRefuseDetail,
} from '../src/aperture.js'
import type { ConveySystemElement } from '../src/system.js'

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const denied = () => new DOMException('no', 'NotAllowedError')

function mount(attrs = 'permission="camera"', extra = ''): ConveyApertureElement {
  document.body.innerHTML = `
    <convey-system>
      <convey-aperture ${attrs}><video></video></convey-aperture>
      ${extra}
    </convey-system>`
  return document.querySelector('convey-aperture') as ConveyApertureElement
}

const statusOf = (el: ConveyApertureElement) => el.shadowRoot!.querySelector('.status')!.lastElementChild?.textContent ?? ''
const labelOf = (el: ConveyApertureElement) => el.shadowRoot!.querySelector('.label')!.textContent
const contentOf = (el: ConveyApertureElement) => el.shadowRoot!.querySelector('.content') as HTMLElement
const bladesOf = (el: ConveyApertureElement) => [...el.shadowRoot!.querySelectorAll('rect')] as SVGRectElement[]

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('geometry and words', () => {
  it('opens a hexagon whose inradius is pin * sin(angle), and nothing while closed', () => {
    expect(apertureOpening(APERTURE_ANGLES.closed)).toBe(0)
    expect(apertureOpening(0)).toBe(0)
    expect(apertureOpening(30)).toBeCloseTo(APERTURE_PIN / 2, 6)
    // Open clears the whole box: the opening is wider than the half-diagonal of the view (sqrt 2).
    expect(apertureOpening(APERTURE_ANGLES.open)).toBeGreaterThan(Math.SQRT2)
    // Asking is a small opening, the tell smaller still.
    expect(apertureOpening(APERTURE_ANGLES.tell)).toBeLessThan(apertureOpening(APERTURE_ANGLES.asking))
    expect(apertureOpening(APERTURE_ANGLES.asking)).toBeLessThan(0.3)
  })

  it('tells a refusal from an absence', () => {
    expect(isPermissionDenial(denied())).toBe(true)
    expect(isPermissionDenial({ code: 1, PERMISSION_DENIED: 1 })).toBe(true)
    expect(isPermissionDenial(new DOMException('none', 'NotFoundError'))).toBe(false)
    expect(isPermissionDenial('no')).toBe(false)
    expect(apertureReason('Camera', denied())).toBe("Camera blocked. Allow it in this site's settings")
    expect(apertureReason('Camera', new DOMException('none', 'NotFoundError'))).toBe('No camera found')
    expect(apertureReason('Camera', new Error('?'))).toBe('Camera unavailable')
    expect(apertureLabel('geolocation')).toBe('Location')
    expect(apertureLabel(null)).toBe('Access')
  })
})

describe('<convey-aperture>', () => {
  it('starts closed, asks nothing on load, and is a button that says what it opens', () => {
    const request = vi.fn(async () => 'stream')
    const el = mount()
    el.request = request
    expect(el.state).toBe('closed')
    expect(el.getAttribute('state')).toBe('closed')
    expect(request).not.toHaveBeenCalled()
    expect(el.getAttribute('role')).toBe('button')
    expect(el.tabIndex).toBe(0)
    expect(el.getAttribute('aria-label')).toBe('Camera. Press to open')
    expect(labelOf(el)).toBe('Camera')
    expect(contentOf(el).hasAttribute('inert')).toBe(true)
    expect(bladesOf(el)).toHaveLength(6)
    expect(bladesOf(el)[0]!.style.transform).toBe(`rotate(${APERTURE_ANGLES.closed}deg)`)
  })

  it('asks when pressed and opens on a grant, handing over what was granted', async () => {
    const el = mount()
    let grant!: (v: string) => void
    el.request = () => new Promise<string>((resolve) => (grant = resolve))
    const opened: unknown[] = []
    el.addEventListener('convey-aperture-open', (e) => opened.push((e as CustomEvent).detail.value))
    el.click()
    expect(el.state).toBe('asking')
    expect(el.getAttribute('aria-busy')).toBe('true')
    expect(statusOf(el)).toBe('Asking for camera')
    expect(bladesOf(el)[0]!.style.transform).toBe(`rotate(${APERTURE_ANGLES.asking}deg)`)
    el.click() // A second press while asking asks nothing more.
    grant('stream')
    await flush()
    expect(el.state).toBe('open')
    expect(el.value).toBe('stream')
    expect(opened).toEqual(['stream'])
    expect(contentOf(el).hasAttribute('inert')).toBe(false)
    expect(el.hasAttribute('role')).toBe(false)
    expect(el.tabIndex).toBe(-1)
    expect(statusOf(el)).toBe('Camera open')
    expect(bladesOf(el).every((b) => b.style.transform === `rotate(${APERTURE_ANGLES.open}deg)`)).toBe(true)
  })

  it('opens at once when there is nothing to ask', async () => {
    const el = mount('label="Map"')
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(el.state).toBe('open')
    expect(statusOf(el)).toBe('Map open')
  })

  it('refused, it closes, says why, and becomes an escort to where the permission lives', async () => {
    const el = mount('permission="camera" gate="camera-help"', '<convey-gate-location identity="camera-help"><button id="help">How</button></convey-gate-location>')
    el.request = async () => {
      throw denied()
    }
    const refusals: ConveyApertureRefuseDetail[] = []
    el.addEventListener('convey-aperture-refuse', (e) => refusals.push((e as CustomEvent<ConveyApertureRefuseDetail>).detail))
    el.engage()
    await flush()
    expect(el.state).toBe('refused')
    expect(refusals.map((r) => r.reason)).toEqual(["Camera blocked. Allow it in this site's settings"])
    expect(labelOf(el)).toBe("Camera blocked. Allow it in this site's settings")
    expect(el.getAttribute('aria-label')).toBe("Camera blocked. Allow it in this site's settings. Press for where to allow it")
    expect(bladesOf(el)[0]!.style.transform).toBe(`rotate(${APERTURE_ANGLES.closed}deg)`)

    const escorts: unknown[] = []
    el.addEventListener('convey-aperture-escort', (e) => escorts.push((e as CustomEvent).detail))
    el.click()
    await flush()
    expect(escorts).toEqual([{ reason: "Camera blocked. Allow it in this site's settings", gate: 'camera-help' }])
    expect(document.activeElement?.id).toBe('help')
    expect(el.state).toBe('refused')
  })

  it('a cancelled escort event keeps focus where it is', async () => {
    const el = mount('permission="camera" gate="camera-help" reason="Turn the camera on in Settings"', '<convey-gate-location identity="camera-help"><button id="help">How</button></convey-gate-location>')
    el.request = async () => {
      throw denied()
    }
    el.engage()
    await flush()
    expect(labelOf(el)).toBe('Turn the camera on in Settings')
    el.addEventListener('convey-aperture-escort', (e) => e.preventDefault())
    el.engage()
    await flush()
    expect(document.activeElement?.id).not.toBe('help')
  })

  it('close() closes it again, and a grant arriving after close is let go', async () => {
    const el = mount()
    const stop = vi.fn()
    let grant!: (v: unknown) => void
    el.request = () => new Promise((resolve) => (grant = resolve))
    const closed = vi.fn()
    el.addEventListener('convey-aperture-close', closed)
    el.engage()
    el.close()
    expect(el.state).toBe('closed')
    grant({ getTracks: () => [{ stop }] })
    await flush()
    expect(el.state).toBe('closed')
    expect(stop).toHaveBeenCalledTimes(1)
    expect(closed).toHaveBeenCalledTimes(1)
    expect(statusOf(el)).toBe('Camera closed')
  })

  it('is a gate other acts can require, living at the aperture', async () => {
    const el = mount()
    el.request = async () => 'stream'
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(el.gate.livesAt).toBe('camera')
    expect(el.gate.satisfied).toBe(false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await system.escortRegistry.escortTo('camera')
    expect(document.activeElement).toBe(el)
    el.engage()
    await flush()
    expect(el.gate.satisfied).toBe(true)
  })

  it('reads an earlier refusal from the Permissions API without asking, and opens when it is allowed', async () => {
    const status = new EventTarget() as EventTarget & { state: string }
    status.state = 'denied'
    vi.stubGlobal('navigator', { ...navigator, permissions: { query: async () => status } })
    const request = vi.fn(async () => 'stream')
    document.body.innerHTML = '<convey-aperture permission="camera"></convey-aperture>'
    const el = document.querySelector('convey-aperture') as ConveyApertureElement
    el.request = request
    await flush()
    expect(el.state).toBe('refused')
    expect(request).not.toHaveBeenCalled()

    status.state = 'granted'
    status.dispatchEvent(new Event('change'))
    await flush()
    expect(request).toHaveBeenCalledTimes(1)
    expect(el.state).toBe('open')
  })

  it('registers its five jobs', () => {
    mount()
    const system = document.querySelector('convey-system') as ConveySystemElement
    expect(ConveyApertureJobs).toEqual(['invite', 'locate', 'warn', 'report', 'receive'])
    expect(system.employmentRegistry.underEmployedCount).toBe(0)
  })
})
