import { authFailureResponse, isSupabaseUpstreamError } from '@/lib/db/supabase/auth-errors'
import { GET as getHealth } from '@/app/api/health/route'

describe('auth error classification', () => {
  it('treats DNS, network, and 5xx errors as upstream 503', async () => {
    expect(isSupabaseUpstreamError({ message: 'fetch failed' })).toBe(true)
    expect(isSupabaseUpstreamError({ name: 'AuthRetryableFetchError', message: 'Request failed', status: 0 })).toBe(true)
    expect(isSupabaseUpstreamError({ message: 'Gateway error', status: 502 })).toBe(true)

    const res = authFailureResponse({ message: 'fetch failed' }, 'Invalid credentials')
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.error).toMatch(/unreachable/i)
  })

  it('returns 401 for credential errors', async () => {
    expect(isSupabaseUpstreamError({ message: 'Invalid login credentials', status: 400 })).toBe(false)

    const res = authFailureResponse({ message: 'Invalid login credentials', status: 400 }, 'Invalid credentials')
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Invalid login credentials' })
  })
})

describe('/api/health', () => {
  const originalEnv = process.env
  const originalFetch = global.fetch

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://example-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key',
    }
  })

  afterEach(() => {
    process.env = originalEnv
    global.fetch = originalFetch
  })

  it('returns fast config booleans by default without probing upstream', async () => {
    const fetchSpy = jest.fn()
    global.fetch = fetchSpy as unknown as typeof fetch

    const res = await getHealth(new Request('http://localhost/api/health'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, service: 'medikiosk', supabaseConfigured: true })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('returns 503 when ?deep=1 cannot reach Supabase', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch

    const res = await getHealth(new Request('http://localhost/api/health?deep=1'))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toMatchObject({ ok: false, supabaseConfigured: true, supabaseReachable: false })
  })

  it('returns 200 when ?deep=1 reaches Supabase health endpoint', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch

    const res = await getHealth(new Request('http://localhost/api/health?deep=1'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, supabaseConfigured: true, supabaseReachable: true })
  })
})
