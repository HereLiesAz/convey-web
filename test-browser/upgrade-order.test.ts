import { expect, it } from 'vitest'

// The page's HTML is parsed BEFORE any module runs, which is how a plain <script type="module">
// page, a CDN include, or server-rendered markup behaves. Elements then upgrade in definition
// order, so a descendant is defined (and connected) before <convey-system>.
it('HTML-first markup registers into the system once it is defined, whatever the definition order', async () => {
  document.body.innerHTML = `
    <convey-system id="sys">
      <convey-weight id="first" weight="heroic"><button>Send</button></convey-weight>
      <convey-weight id="second" weight="heroic"><button>Send too</button></convey-weight>
      <convey-list-item id="row" weight="primary"><span slot="title">Row</span></convey-list-item>
      <convey-card id="card" weight="tertiary"></convey-card>
      <convey-employment id="job" jobs="invite,locate,progress,report"></convey-employment>
      <convey-gate-location id="gate" identity="email"><input id="email" /></convey-gate-location>
      <convey-origin id="origin" key="m1"><div style="width:120px;height:30px">row</div></convey-origin>
    </convey-system>`

  const errors: unknown[] = []
  window.addEventListener('error', (e) => {
    errors.push(e.error)
    e.preventDefault()
  })

  // Descendants first, the system last: the order that used to leave them with no registry.
  await import('../src/weight.js')
  await import('../src/components/list-item.js')
  await import('../src/components/card.js')
  await import('../src/employment.js')
  await import('../src/escort.js')
  await import('../src/enter.js')
  await import('../src/system.js')
  await customElements.whenDefined('convey-system')
  await new Promise((resolve) => setTimeout(resolve, 0))

  const sys = document.getElementById('sys') as HTMLElement & {
    weightRegistry: { declaredWeight(id: unknown): string | undefined; resolvedWeight(id: unknown): string | undefined }
    employmentRegistry: { underEmployedCount: number }
    escortRegistry: { escortTo(identity: string): Promise<void> }
    originRegistry: { boundsFor(key: string): { width: number; height: number } | undefined }
  }

  // Weight enforcement is live: the second heroic was reported and demoted one rung.
  expect(sys.weightRegistry.declaredWeight(document.getElementById('first'))).toBe('heroic')
  expect(sys.weightRegistry.declaredWeight(document.getElementById('second'))).toBe('heroic')
  expect(sys.weightRegistry.resolvedWeight(document.getElementById('second'))).not.toBe('heroic')
  // The standing conflict is reported (as an `error` event, the same channel a connectedCallback
  // throw uses) by the registration that created it and by each later one into the same outline.
  expect(errors.length).toBeGreaterThanOrEqual(1)
  for (const e of errors) expect(String((e as Error).message)).toContain('HeroOfTheHill')

  expect(sys.weightRegistry.declaredWeight(document.getElementById('row'))).toBe('primary')
  expect(sys.weightRegistry.declaredWeight(document.getElementById('card'))).toBe('tertiary')
  expect(sys.employmentRegistry.underEmployedCount).toBe(0)

  // The gate location found the system's escort registry: escorting focuses the field.
  await sys.escortRegistry.escortTo('email')
  expect(document.activeElement?.id).toBe('email')

  // The origin recorded its first child's real box, not the display:contents host's none.
  const bounds = sys.originRegistry.boundsFor('m1')
  expect(bounds?.width).toBe(120)
  expect(bounds?.height).toBe(30)
})
