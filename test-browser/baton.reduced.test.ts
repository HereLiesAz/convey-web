import { afterEach, expect, it } from 'vitest'
import '../src/system.js'
import '../src/enter.js'
import '../src/baton.js'
import { ConveyMotionPolicy } from '../src/tokens/motion.js'
import type { ConveyBatonElement } from '../src/baton.js'

// With `prefers-reduced-motion: reduce` there is no flight and no shake: a handed-off item docks at once.

afterEach(() => {
  document.body.innerHTML = ''
})

it('under rest a handed-off item docks at once, with no capsule and no animation', () => {
  expect(ConveyMotionPolicy.current).toBe('rest')
  document.body.innerHTML = `
    <convey-system>
      <convey-baton handoff-after-ms="none" style="width:480px">
        <convey-origin key="export.btn"><button style="width:120px;height:40px">Export</button></convey-origin>
      </convey-baton>
    </convey-system>`
  const baton = document.querySelector('convey-baton') as ConveyBatonElement
  baton.state.start('a', 'Export PDF', 'export.btn')
  baton.state.handoff('a')
  expect(baton.state.item('a')!.phase).toBe('running')
  expect(baton.shadowRoot!.querySelector('.capsule')).toBeNull()
  expect(baton.shadowRoot!.querySelectorAll('.pill')).toHaveLength(1)

  baton.state.fail('a', 'Server unreachable')
  const yieldEl = baton.shadowRoot!.querySelector('convey-yield') as HTMLElement
  expect(yieldEl.getAnimations()).toHaveLength(0)
  expect(baton.shadowRoot!.querySelector('[role=status]')!.textContent).toBe('Export PDF failed: Server unreachable. Press to retry')
})
