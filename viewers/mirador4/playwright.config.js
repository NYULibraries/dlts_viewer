import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.PORT) || 1235

// Tests load the manifest/images from the `data-endpoint` in index.html,
// so network access to that endpoint is required.
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `parcel serve index.html --dist-dir .test-dist --cache-dir .parcel-cache-test --port ${PORT} --no-hmr`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
