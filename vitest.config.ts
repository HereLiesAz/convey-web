import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'

// Two projects. `unit` runs everything that does not need a layout engine in jsdom;
// `browser` runs the regression tests that only a real engine can answer (upgrade order,
// WAAPI fill/commit behaviour, display:contents boxes, reduced motion, focus and keyboard).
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
        test: {
          name: 'browser',
          include: ['test-browser/**/*.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
})
