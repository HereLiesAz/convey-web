import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// The central hand-off workflow runs only `npm ci`, `npm run build`, `npm test`. The browser
// projects need a Chromium, so `npm test` must provision it itself (see scripts/ensure-chromium.mjs).
describe('npm test is self-sufficient', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }

  it('ensures a Chromium exists before the browser projects run', () => {
    expect(pkg.scripts.pretest).toContain('scripts/ensure-chromium.mjs')
  })

  it('runs every Vitest project, then the package check', () => {
    expect(pkg.scripts.test).toBe('vitest run && node scripts/verify-package.mjs')
  })
})
