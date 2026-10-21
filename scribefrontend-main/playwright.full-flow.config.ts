/**
 * Full clinical flow against a LOCAL Supabase only (supabase start). Real Sarvam/Gemini keys come from .env.local.
 *   npx supabase start && npx supabase db reset
 *   npm run test:e2e:full
 */
import { defineConfig } from '@playwright/test'
import { assertLocalTarget, FULL_FLOW_PORT, loadFullFlowEnv, MEDIA } from './tests/e2e/full-flow/env'

const env = loadFullFlowEnv()
assertLocalTarget(env)

export default defineConfig({
  testDir: './tests/e2e/full-flow',
  globalSetup: './tests/e2e/full-flow/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://127.0.0.1:${FULL_FLOW_PORT}`,
    channel: 'chrome',
    // Fail a stuck step quickly instead of waiting for the whole-test timeout.
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    permissions: ['microphone', 'camera'],
    launchOptions: {
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${MEDIA.audio}%noloop`],
    },
  },
  webServer: {
    // Its own build dir and port; the app is pointed at local Supabase, never the hosted project.
    // E2E_SKIP_BUILD=1 reuses an existing .next-e2e build (faster reruns).
    command: `${process.env.E2E_SKIP_BUILD === '1' ? '' : 'npx next build && '}npx next start -H 127.0.0.1 -p ${FULL_FLOW_PORT}`,
    url: `http://127.0.0.1:${FULL_FLOW_PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 10 * 60_000,
    env: {
      NEXT_DIST_DIR: '.next-e2e',
      // Every recording takes the background-job path (upload → Sarvam job → polling), as 15–30 min visits do.
      NEXT_PUBLIC_STT_SYNC_MAX_BYTES: '0',
      NEXT_PUBLIC_SUPABASE_URL: env.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: env.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: env.serviceKey,
    },
  },
})
