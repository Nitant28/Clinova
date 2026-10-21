import { NextResponse } from 'next/server'
import { getLogs, clearLogs } from '@/lib/logging/debug-logger'
import { getAuthorizedClinicContext } from '@/lib/security/auth'

// Debug logs can contain PHI (LLM prompts/responses). Never expose in production.
const enabled = process.env.NODE_ENV !== 'production'

async function requireDoctorSession() {
  if (!enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  try {
    await getAuthorizedClinicContext()
    return null
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
}

export async function GET() {
  const denied = await requireDoctorSession()
  if (denied) return denied
  return NextResponse.json(getLogs())
}

export async function DELETE() {
  const denied = await requireDoctorSession()
  if (denied) return denied
  clearLogs()
  return NextResponse.json({ ok: true })
}
