import { test, expect } from '@playwright/test'

function assertIsolatedTarget() {
  const url = process.env.E2E_BASE_URL?.trim() || 'http://127.0.0.1:3000'
  if (/supabase\.co|vercel\.app|medikiosk\.org/i.test(url) && process.env.E2E_ALLOW_REMOTE !== 'true') {
    throw new Error(`E2E refused remote/production-like target: ${url}`)
  }
  return url
}

test.beforeAll(() => {
  assertIsolatedTarget()
})

test('doctor login portal renders', async ({ page }) => {
  const started = Date.now()
  const res = await page.goto('/login', { waitUntil: 'domcontentloaded' })
  const ms = Date.now() - started
  expect(res?.ok() || res?.status() === 200).toBeTruthy()
  await expect(page.locator('input[type="email"], input[name="email"]').first()).toBeVisible()
  console.log(`PERF login_domcontentloaded_ms=${ms}`)
})

test('health endpoint does not expose secrets', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.ok()).toBeTruthy()
  const body = await res.json()
  expect(body.service).toBe('medikiosk')
  expect(JSON.stringify(body)).not.toMatch(/service_role|eyJ|sk-/)
})

test('admin login portal renders', async ({ page }) => {
  const started = Date.now()
  const res = await page.goto('/admin/login', { waitUntil: 'domcontentloaded' })
  const ms = Date.now() - started
  expect(res?.ok() || res?.status() === 200).toBeTruthy()
  await expect(page.locator('input[type="email"], input[name="email"]').first()).toBeVisible()
  console.log(`PERF admin_login_domcontentloaded_ms=${ms}`)
})

test('invalid invitation token shows fail-closed page', async ({ page }) => {
  await page.goto('/invite/not-a-real-token', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/invalid invitation/i)).toBeVisible()
})

test('invalid intake token shows fail-closed page', async ({ page }) => {
  await page.goto('/intake/not-a-real-token', { waitUntil: 'domcontentloaded' })
  await expect(page.getByText(/expired or invalid/i)).toBeVisible()
})

test('doctor dashboard without session redirects to login', async ({ page }) => {
  const res = await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })
  const url = page.url()
  expect(url).toMatch(/login/)
  expect(res?.status() ?? 0).toBeLessThan(500)
})

test('admin portal without session redirects to admin login', async ({ page }) => {
  await page.goto('/admin', { waitUntil: 'domcontentloaded' })
  expect(page.url()).toMatch(/admin\/login/)
})

test.describe('authenticated journeys', () => {
  test.skip(!process.env.E2E_DOCTOR_EMAIL || !process.env.E2E_DOCTOR_PASSWORD, 'Set E2E_DOCTOR_EMAIL and E2E_DOCTOR_PASSWORD for authenticated E2E')

  test('doctor login then dashboard', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' })
    await page.locator('input[type="email"], input[name="email"]').first().fill(process.env.E2E_DOCTOR_EMAIL!)
    await page.locator('input[type="password"], input[name="password"]').first().fill(process.env.E2E_DOCTOR_PASSWORD!)
    await page.locator('button[type="submit"]').first().click()
    await page.waitForURL(/dashboard|queue|consult/, { timeout: 20_000 })
    const started = Date.now()
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' })
    console.log(`PERF doctor_dashboard_ms=${Date.now() - started}`)
  })
})
