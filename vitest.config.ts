import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [svelte({ configFile: false })],
        test: {
          name: 'svelte',
          include: ['tests/**/*.svelte.spec.ts'],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({ launchOptions: { channel: 'chrome' } }),
            instances: [{ browser: 'chromium', name: 'svelte' }],
          },
        },
      },
      {
        test: {
          name: 'backend',
          include: ['tests/**/*.backend.spec.ts'],
          unstubEnvs: true,
          unstubGlobals: true,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.svelte', 'server/**/*.ts', 'convex/**/*.ts'],
      exclude: ['convex/_generated/**', 'convex/*.config.ts', 'server/start*.ts'],
      reporter: ['text', 'html', 'lcovonly', 'json-summary'],
      reportOnFailure: true,
      thresholds: {
        'src/**/*.svelte': { lines: 90, branches: 80 },
        'server/**/*.ts': { lines: 65, branches: 45 },
        'convex/**/*.ts': { lines: 90, branches: 80 },
      },
    },
  },
})
