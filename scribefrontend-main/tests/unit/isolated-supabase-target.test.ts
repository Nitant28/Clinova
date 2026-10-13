import {
  assertLiveMediaTestsAllowed,
  resolveIsolatedSupabaseTarget,
} from '../security/live/assertIsolatedTarget'

const prodUrl = 'https://prod-project.supabase.co'
const testUrl = 'https://test-project.supabase.co'
const localUrl = 'http://127.0.0.1:54321'

describe('isolated Supabase target guard', () => {
  it('fails closed when TEST_SUPABASE_URL is missing', () => {
    const result = resolveIsolatedSupabaseTarget({ NEXT_PUBLIC_SUPABASE_URL: prodUrl })
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.reason).toMatch(/missing/)
  })

  it('rejects a test URL that matches the application URL', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_ISOLATED: 'true',
      TEST_SUPABASE_ANON_KEY: 'anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'service-test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-prod',
    })
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.reason).toMatch(/matches NEXT_PUBLIC/)
  })

  it('rejects hosted URL without TEST_SUPABASE_ISOLATED=true', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: testUrl,
      TEST_SUPABASE_ANON_KEY: 'anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'service-test',
    })
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.reason).toMatch(/TEST_SUPABASE_ISOLATED/)
  })

  it('rejects reusing the application service-role key', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: testUrl,
      TEST_SUPABASE_ISOLATED: 'true',
      TEST_SUPABASE_ANON_KEY: 'anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'same-key',
      SUPABASE_SERVICE_ROLE_KEY: 'same-key',
    })
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.reason).toMatch(/must not equal/)
  })

  it('rejects FORBIDDEN_SUPABASE_URLS entries', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: testUrl,
      TEST_SUPABASE_ISOLATED: 'true',
      TEST_SUPABASE_ANON_KEY: 'anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'service-test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-prod',
      FORBIDDEN_SUPABASE_URLS: testUrl,
    })
    expect(result.ok).toBe(false)
  })

  it('allows local loopback with test keys', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: localUrl,
      TEST_SUPABASE_ANON_KEY: 'local-anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'local-service',
    })
    expect(result).toEqual({ ok: true, kind: 'local' })
  })

  it('allows a distinct hosted project only with isolated flag and separate service key', () => {
    const result = resolveIsolatedSupabaseTarget({
      NEXT_PUBLIC_SUPABASE_URL: prodUrl,
      TEST_SUPABASE_URL: testUrl,
      TEST_SUPABASE_ISOLATED: 'true',
      TEST_SUPABASE_ANON_KEY: 'anon',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'service-test',
      SUPABASE_SERVICE_ROLE_KEY: 'service-prod',
    })
    expect(result).toEqual({ ok: true, kind: 'hosted-isolated' })
  })

  it('does not enable live probes unless LIVE_MEDIA_RLS=1', () => {
    const result = assertLiveMediaTestsAllowed({
      TEST_SUPABASE_URL: localUrl,
      TEST_SUPABASE_ANON_KEY: 'a',
      TEST_SUPABASE_SERVICE_ROLE_KEY: 'b',
    })
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.reason).toMatch(/LIVE_MEDIA_RLS/)
  })
})
