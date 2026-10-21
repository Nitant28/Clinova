import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getPublicEnv } from '@/lib/config/env'
import { DESIGN_PREVIEW_PATH, isDesignPreviewEnabled } from '@/lib/dev/design-preview'

const PUBLIC_PREFIXES = [
  '/login',
  '/forgot-password',
  '/admin/login',
  '/activate',
  '/auth',
  '/patient',
  '/intake',
  '/invite',
  '/api/auth',
  '/api/admin/auth',
  '/api/patient',
  '/api/invite',
  '/api/health',
  '/_next',
  '/favicon.ico',
]

// Public pages that still read the session, to send already signed-in users to their portal.
const AUTH_ENTRY_PATHS = new Set(['/login', '/admin/login'])

// Refresh-token failures that can never succeed: the stale cookies are cleared so every later
// request does not repeat the failing refresh (and its log noise).
const DEAD_SESSION_CODES = new Set(['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired'])

function isPublicPath(pathname: string) {
  if (pathname === '/') return true
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

export async function middleware(request: NextRequest) {
  try {
    return await runMiddleware(request)
  } catch {
    return NextResponse.next({ request: { headers: request.headers } })
  }
}

async function runMiddleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  let response = NextResponse.next({ request: { headers: request.headers } })

  // Local design review with fixture data only (next dev + DESIGN_PREVIEW=1). Never reachable in production.
  if (pathname.startsWith(DESIGN_PREVIEW_PATH) && isDesignPreviewEnabled()) return response

  const env = getPublicEnv()
  if (!env) {
    // If environment variables are completely missing and path is not public/login, route to login with clear state
    if (!isPublicPath(pathname)) {
      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = pathname.startsWith('/admin') ? '/admin/login' : '/login'
      return NextResponse.redirect(loginUrl)
    }
    return response
  }

  // Public routes never act on the session: skip the Supabase round-trip entirely
  // (patient check-in, invitations, auth callbacks and their APIs stay fast).
  if (isPublicPath(pathname) && !AUTH_ENTRY_PATHS.has(pathname)) return response

  let user = null
  let platformRole = 'none'
  // The platform role is only consulted for /admin routes and the sign-in pages.
  const needsRole = pathname.startsWith('/admin') || AUTH_ENTRY_PATHS.has(pathname)

  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request: { headers: request.headers } })
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  try {
    const { data: authData, error: authError } = await supabase.auth.getUser()
    user = authData?.user ?? null
    if (authError?.code && DEAD_SESSION_CODES.has(authError.code)) {
      for (const cookie of request.cookies.getAll()) {
        if (cookie.name.startsWith('sb-')) response.cookies.set(cookie.name, '', { path: '/', maxAge: 0 })
      }
    }
    if (user && needsRole) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('platform_role')
        .eq('id', user.id)
        .maybeSingle()
      platformRole = profile?.platform_role ?? 'none'
    }
  } catch {
    user = null
  }

  const isAuthed = Boolean(user)

  // 1. Super Admin Portal Route Protection
  if (pathname.startsWith('/admin')) {
    if (pathname === '/admin/login') {
      if (isAuthed && platformRole === 'super_admin') {
        const dashUrl = request.nextUrl.clone()
        dashUrl.pathname = '/admin/dashboard'
        return NextResponse.redirect(dashUrl)
      }
      return response
    }

    if (!isAuthed || platformRole !== 'super_admin') {
      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = '/admin/login'
      return NextResponse.redirect(loginUrl)
    }

    return response
  }

  // 2. Doctor Portal Route Protection
  if (!isAuthed && !isPublicPath(pathname)) {
    // API callers get JSON they can handle, not a redirect to an HTML sign-in page.
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 401 })
    }
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // 3. Redirect authenticated doctor from /login to /dashboard
  if (isAuthed && pathname === '/login') {
    const dashUrl = request.nextUrl.clone()
    dashUrl.pathname = platformRole === 'super_admin' ? '/admin/dashboard' : '/dashboard'
    return NextResponse.redirect(dashUrl)
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)',
  ],
}
