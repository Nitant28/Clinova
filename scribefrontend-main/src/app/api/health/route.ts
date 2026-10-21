import { NextResponse } from 'next/server'
import { getPublicEnv } from '@/lib/config/env'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const pub = getPublicEnv()
  return NextResponse.json({
    ok: Boolean(pub),
    service: 'medikiosk',
    supabaseConfigured: Boolean(pub),
    serviceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    sttConfigured: Boolean(process.env.SARVAM_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()),
  })
}
