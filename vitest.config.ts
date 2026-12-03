import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'

// Three projects. `unit` runs everything that does not need a layout engine in jsdom. The two
// browser projects run, in headless Chromium, the regression tests only a real engine can
// answer: upgrade order, WAAPI fill/commit behaviour, display:contents boxes, focus and
// keyboard. `browser-reduced-motion` is the same engine with the person's
// `prefers-reduced-motion: reduce` setting on, for the tests named `*.reduced.test.ts`.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['test/**/*.test.ts'],
        },
      },
      {
        // Pre-bundled up front so Vite does not discover it mid-run and reload a test.
        optimizeDeps: { include: ['material-shapes-ts'] },
        test: {
          name: 'browser',
          include: ['test-browser/**/*.test.ts'],
          exclude: ['test-browser/**/*.reduced.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
      {
        optimizeDeps: { include: ['material-shapes-ts'] },
        test: {
          name: 'browser-reduced-motion',
          include: ['test-browser/**/*.reduced.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ contextOptions: { reducedMotion: 'reduce' } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
})
