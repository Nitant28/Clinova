import { NextResponse } from 'next/server'
import { getLogs, clearLogs } from '@/lib/logging/debug-logger'

// Debug logs can contain PHI (LLM prompts/responses). Never expose in production.
const enabled = process.env.NODE_ENV !== 'production'

export async function GET() {
  if (!enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(getLogs())
}

export async function DELETE() {
  if (!enabled) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  clearLogs()
  return NextResponse.json({ ok: true })
}
