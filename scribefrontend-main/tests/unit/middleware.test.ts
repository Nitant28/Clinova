/**
 * Middleware: which requests hit Supabase, and how unauthenticated requests are answered.
 */

const getUser = jest.fn()
const profileQuery = jest.fn()

jest.mock('@supabase/ssr', () => ({
  createServerClient: jest.fn(() => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: profileQuery }) }) }),
  })),
}))

jest.mock('@/lib/config/env', () => ({
  getPublicEnv: () => ({ supabaseUrl: 'http://supabase.test', supabaseAnonKey: 'anon' }),
}))

import { NextRequest } from 'next/server'
import { middleware } from '@/middleware'

function req(path: string, cookie?: string) {
  return new NextRequest(`http://localhost${path}`, cookie ? { headers: { cookie } } : undefined)
}

beforeEach(() => {
  getUser.mockReset()
  profileQuery.mockReset()
  getUser.mockResolvedValue({ data: { user: null }, error: null })
  profileQuery.mockResolvedValue({ data: { platform_role: 'none' } })
})

describe('middleware', () => {
  it.each(['/patient/start/abc', '/invite/abc', '/api/patient/intake', '/api/health', '/auth/callback'])(
    'skips the session lookup for public route %s',
    async (path) => {
      const res = await middleware(req(path))
      expect(getUser).not.toHaveBeenCalled()
      expect(res.headers.get('location')).toBeNull()
    },
  )

  it('redirects unauthenticated page requests to sign-in with the return path', async () => {
    const res = await middleware(req('/dashboard'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location')).toBe('http://localhost/login?next=%2Fdashboard')
  })

  it('answers unauthenticated API requests with JSON 401 instead of an HTML redirect', async () => {
    const res = await middleware(req('/api/patients'))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Unauthorized: Authentication required' })
  })

  it('does not load the platform role for doctor routes', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    const res = await middleware(req('/dashboard'))
    expect(res.headers.get('location')).toBeNull()
    expect(profileQuery).not.toHaveBeenCalled()
  })

  it('requires super_admin for /admin routes', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    profileQuery.mockResolvedValue({ data: { platform_role: 'none' } })
    const denied = await middleware(req('/admin/dashboard'))
    expect(denied.headers.get('location')).toBe('http://localhost/admin/login')

    profileQuery.mockResolvedValue({ data: { platform_role: 'super_admin' } })
    const allowed = await middleware(req('/admin/dashboard'))
    expect(allowed.headers.get('location')).toBeNull()
  })

  it('sends a signed-in super admin from /login to the admin portal', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null })
    profileQuery.mockResolvedValue({ data: { platform_role: 'super_admin' } })
    const res = await middleware(req('/login'))
    expect(res.headers.get('location')).toBe('http://localhost/admin/dashboard')
  })

  it('clears stale auth cookies when the refresh token is gone', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { code: 'refresh_token_not_found' } })
    const res = await middleware(req('/login', 'sb-proj-auth-token=stale; other=1'))
    const cleared = res.cookies.get('sb-proj-auth-token')
    expect(cleared?.value).toBe('')
    expect(res.cookies.get('other')).toBeUndefined()
  })
})
