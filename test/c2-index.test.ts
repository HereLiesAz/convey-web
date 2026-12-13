import { describe, expect, it } from 'vitest'
import * as api from '../src/index.js'

// Tranche C2's elements and vocabulary, through the package entry point.
describe('package entry point: master-detail inventions (pleat, bench, return-pin, baton, thread)', () => {
  it('registers every tag', () => {
    for (const tag of ['convey-pleat', 'convey-bench', 'convey-return-pin', 'convey-baton', 'convey-thread']) {
      expect(customElements.get(tag), tag).toBeDefined()
    }
    expect(customElements.get('convey-pleat')).toBe(api.ConveyPleatElement)
    expect(customElements.get('convey-bench')).toBe(api.ConveyBenchElement)
    expect(customElements.get('convey-return-pin')).toBe(api.ConveyReturnPinElement)
    expect(customElements.get('convey-baton')).toBe(api.ConveyBatonElement)
    expect(customElements.get('convey-thread')).toBe(api.ConveyThreadElement)
  })

  it('exports the runtime vocabulary', () => {
    const names = [
      'ConveyPleatState', 'ConveyPleatJobs', 'conveyPleatNextDepth', 'isConveyPleatDepth', 'providePleatState', 'nearestPleatState',
      'ConveyBenchState', 'ConveyBenchJobs', 'conveyBenchDescription', 'conveyBenchSlotDescription',
      'ConveyReturnPinState', 'ConveyReturnPinJobs', 'conveyReturnPinDescription',
      'ConveyBatonState', 'ConveyBatonJobs', 'conveyBatonInterpolatedRect', 'conveyBatonAnnouncement', 'isConveyBatonDocked',
      'ConveyThreadState', 'ConveyThreadJobs', 'conveyThreadScale',
    ]
    for (const name of names) expect(api, name).toHaveProperty(name)
  })
})
