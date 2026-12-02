import { NextResponse } from 'next/server'

type AuthErrorLike = {
  message?: string
  name?: string
  status?: number
} | null | undefined

const UPSTREAM_ERROR_RE = /fetch failed|enotfound|econnrefused|etimedout|eai_again|network/i

/**
 * Returns true when a Supabase Auth error represents a transport/DNS/upstream outage
 * rather than rejected user credentials.
 */
export function isSupabaseUpstreamError(err: AuthErrorLike): boolean {
  if (!err) return false
  if (typeof err.status === 'number' && (err.status === 0 || err.status >= 500)) return true
  if (err.name === 'AuthRetryableFetchError') return true
  return typeof err.message === 'string' && UPSTREAM_ERROR_RE.test(err.message)
}

/** Maps a failed sign-in attempt to 503 (upstream unreachable) or 401 (bad credentials). */
export function authFailureResponse(err: AuthErrorLike, fallbackMessage: string) {
  if (isSupabaseUpstreamError(err)) {
    return NextResponse.json(
      { error: 'Authentication service is temporarily unreachable. Please check Supabase configuration and try again.' },
      { status: 503 },
    )
  }
  return NextResponse.json(
    { error: err?.message || fallbackMessage },
    { status: 401 },
  )
}
