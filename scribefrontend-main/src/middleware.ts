import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getPublicEnv } from '@/lib/config/env'

const PUBLIC_PREFIXES = [
  '/login',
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
  '/_next',
  '/favicon.ico',
]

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

  let user = null
  let platformRole = 'none'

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
    const { data: authData } = await supabase.auth.getUser()
    user = authData?.user ?? null
    if (user) {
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
