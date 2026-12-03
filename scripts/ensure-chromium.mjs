// `npm test` drives a real Chromium (the `browser` and `browser-reduced-motion` Vitest projects).
// The central hand-off workflow (HereLiesAz/workflows, convey-web-build.yml) runs only
// `npm ci`, `npm run build` and `npm test`, so the test script has to make sure the browser exists
// rather than assume a workflow step installed it. This is a no-op when Playwright already has a
// Chromium for the pinned version (a developer machine, ci.yml, the preinstalled sandbox browser).
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { chromium } from 'playwright'

const present = (() => {
  try {
    return existsSync(chromium.executablePath())
  } catch {
    return false
  }
})()

if (present) process.exit(0)

console.log('ensure-chromium: no Playwright Chromium found, installing it (npx playwright install chromium)')
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const result = spawnSync(npx, ['playwright', 'install', 'chromium'], { stdio: 'inherit' })
if (result.status !== 0) {
  console.error('ensure-chromium: the install failed; the browser test projects cannot run without it.')
  process.exit(result.status ?? 1)
}
