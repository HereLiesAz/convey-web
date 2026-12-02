import { afterEach, describe, expect, it } from 'vitest'
import '../src/components/expressive-badge.js'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  document.body.innerHTML = ''
})

// Rendering is async, so a bad weight arrives as an unhandled rejection. A silently-accepted
// typo (the old behaviour rendered a default colour) is what these pin shut.
function rejections(): { messages: string[]; stop: () => void } {
  const messages: string[] = []
  const onRejection = (e: PromiseRejectionEvent) => {
    e.preventDefault()
    messages.push(String((e.reason as Error)?.message ?? e.reason))
  }
  window.addEventListener('unhandledrejection', onRejection)
  return { messages, stop: () => window.removeEventListener('unhandledrejection', onRejection) }
}

describe('expressive badges reject an unknown weight', () => {
  for (const tag of ['convey-expressive-badge', 'convey-expressive-compound-badge', 'convey-expressive-tile']) {
    it(`${tag}`, async () => {
      const seen = rejections()
      document.body.innerHTML = `<${tag} label="x" shape="circle" weight="heroik"></${tag}>`
      await sleep(150)
      seen.stop()
      expect(seen.messages.length).toBeGreaterThanOrEqual(1)
      expect(seen.messages[0]).toContain('heroik')
    })
  }

  it('a valid weight renders with no rejection', async () => {
    const seen = rejections()
    document.body.innerHTML = '<convey-expressive-badge label="x" shape="circle" weight="primary"></convey-expressive-badge>'
    await sleep(150)
    seen.stop()
    expect(seen.messages).toEqual([])
  })
})
