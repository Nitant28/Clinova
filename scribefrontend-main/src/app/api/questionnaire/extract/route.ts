import { NextRequest, NextResponse } from 'next/server'
import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'
import { validate } from '@/features/questionnaire/services/history-extraction'
import { completeJson } from '@/lib/ai/json-llm'

export async function POST(req: NextRequest) {
  let body: { transcript?: unknown; region?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : ''
  const region = typeof body.region === 'string' ? body.region : ''

  if (!transcript) {
    return NextResponse.json({ error: 'transcript is required' }, { status: 400 })
  }
  if (!region) {
    return NextResponse.json({ error: 'region is required' }, { status: 400 })
  }
  const schema = HISTORY_SCHEMAS[region]
  if (!schema) {
    return NextResponse.json({ error: `Unknown region: ${region}` }, { status: 400 })
  }

  try {
    const raw = await completeJson(
      'Extract ENT symptoms as JSON with key "detected". Each item has symptom_id, evidence, and details.',
      `Region: ${region}\nTranscript:\n${transcript}\nAllowed symptoms: ${schema.chief_complaints.map((s) => s.id).join(', ')}`,
    )
    return NextResponse.json({ detected: validate(raw, schema) })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'History extraction failed'
    return NextResponse.json({ error: message }, { status: 503 })
  }
}
