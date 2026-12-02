import { NextResponse } from 'next/server'
import { getPublicEnv } from '@/lib/config/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function probeSupabaseReachable(supabaseUrl: string, anonKey: string): Promise<boolean> {
  try {
    const res = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: anonKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function GET(request?: Request) {
  const pub = getPublicEnv()
  const deep = request ? new URL(request.url).searchParams.get('deep') === '1' : false

  const payload: Record<string, unknown> = {
    ok: Boolean(pub),
    service: 'medikiosk',
    supabaseConfigured: Boolean(pub),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    sttConfigured: Boolean(process.env.SARVAM_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()),
  }

  if (deep) {
    const supabaseReachable = pub ? await probeSupabaseReachable(pub.supabaseUrl, pub.supabaseAnonKey) : false
    payload.supabaseReachable = supabaseReachable
    payload.ok = Boolean(pub) && supabaseReachable
    return NextResponse.json(payload, { status: payload.ok ? 200 : 503 })
  }

  return NextResponse.json(payload)
}
