import { NextRequest, NextResponse } from 'next/server'
import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'
import { buildHistoryNote, VerifiedSymptom } from '@/features/summaries/services/note-generation'

export async function POST(req: NextRequest) {
  let body: { verified?: unknown; region?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { verified, region } = body

  if (typeof region !== 'string') {
    return NextResponse.json({ error: 'region is required' }, { status: 400 })
  }

  if (!HISTORY_SCHEMAS[region]) {
    return NextResponse.json({ error: `Unknown region: ${region}` }, { status: 400 })
  }

  if (!Array.isArray(verified)) {
    return NextResponse.json({ error: 'verified must be an array' }, { status: 400 })
  }

  const note = buildHistoryNote(region, verified as VerifiedSymptom[])
  return NextResponse.json({ note })
}
