import { NextRequest, NextResponse } from 'next/server'
import { HISTORY_SCHEMAS, isAnatomicalRegion } from '@/features/questionnaire/schemas'
import { validate } from '@/features/questionnaire/services/history-extraction'
import {
  EXTRACTION_SYSTEM_PROMPT,
  buildExtractionUserPrompt,
  groundDetected,
} from '@/features/questionnaire/services/extraction-prompt'
import { completeJsonDetailed, LlmError } from '@/lib/ai/json-llm'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import type { HistorySchema } from '@/features/questionnaire/schemas/types'

export const maxDuration = 45
export const dynamic = 'force-dynamic'

const MAX_SOURCE_CHARS = 24_000

/** Provider-enforced shape. Details are an array because Gemini schemas cannot express dynamic keys. */
function responseSchemaFor(schema: HistorySchema) {
  return {
    type: 'object',
    properties: {
      detected: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            symptom_id: { type: 'string', enum: schema.chief_complaints.map((s) => s.id) },
            evidence: { type: 'string' },
            details: {
              type: 'array',
              items: {
                type: 'object',
                properties: { field_id: { type: 'string' }, value: { type: 'string' } },
                required: ['field_id', 'value'],
              },
            },
          },
          required: ['symptom_id', 'evidence'],
        },
      },
    },
    required: ['detected'],
  }
}

/** Accepts either the array form (schema-enforced) or a plain object map (Groq / older prompts). */
function normalizeDetails(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const r = raw as { detected?: unknown }
  if (!Array.isArray(r.detected)) return raw
  return {
    detected: r.detected.map((item) => {
      if (!item || typeof item !== 'object') return item
      const it = item as Record<string, unknown>
      if (!Array.isArray(it.details)) return it
      const map: Record<string, string | string[]> = {}
      for (const entry of it.details) {
        if (!entry || typeof entry !== 'object') continue
        const { field_id, value } = entry as { field_id?: unknown; value?: unknown }
        if (typeof field_id !== 'string' || typeof value !== 'string' || !value.trim() || value === 'null') continue
        const existing = map[field_id]
        map[field_id] = existing === undefined ? value : Array.isArray(existing) ? [...existing, value] : [existing, value]
      }
      return { ...it, details: map }
    }),
  }
}

export async function POST(req: NextRequest) {
  let body: { transcript?: unknown; region?: unknown; patientId?: unknown; consultationId?: unknown; source?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!isAnatomicalRegion(body.region)) {
    return NextResponse.json({ error: 'region must be ear, nose, or throat' }, { status: 400 })
  }
  const region = body.region
  const schema = HISTORY_SCHEMAS[region]
  const source = body.source === 'intake' ? 'intake' : 'transcript'

  const guard = await guardAiConsent(body.patientId, 'ai_processing', { consultationId: body.consultationId })
  if (guard.ok === false) return guard.response

  // Source text comes from the server copy whenever one exists — never a client-substituted string.
  let sourceText = ''
  if (source === 'intake') {
    sourceText = [guard.patient.chief_complaint, guard.patient.symptoms_description].filter(Boolean).join('\n')
  } else if (guard.consultation?.transcript_text) {
    sourceText = analysisTextFromStoredTranscript(guard.consultation.transcript_text)
  } else if (!guard.consultation && typeof body.transcript === 'string') {
    sourceText = body.transcript
  }
  sourceText = sourceText.trim()

  if (!sourceText) {
    return NextResponse.json(
      {
        error:
          source === 'intake'
            ? 'The patient did not provide intake symptoms to extract from.'
            : 'No transcript is saved for this consultation yet. Record and transcribe first, or enter history manually.',
        code: 'no_source_text',
      },
      { status: 422 },
    )
  }
  if (sourceText.length > MAX_SOURCE_CHARS) sourceText = sourceText.slice(0, MAX_SOURCE_CHARS)

  try {
    const completion = await completeJsonDetailed(
      EXTRACTION_SYSTEM_PROMPT,
      buildExtractionUserPrompt(schema, source === 'intake' ? 'Patient intake text' : 'Consultation transcript', sourceText),
      { responseSchema: responseSchemaFor(schema), deadlineMs: 30_000 },
    )
    const validated = validate(normalizeDetails(completion.data), schema)
    const { grounded, dropped } = groundDetected(validated, sourceText)

    await logAudit(guard.supabase, guard.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: guard.consultation?.id ?? null,
      patientId: guard.patient.id,
      metadata: {
        route: 'extract-history',
        source,
        region,
        provider: completion.provider,
        model: completion.model,
        ms: completion.ms,
        detected: grounded.length,
        dropped_ungrounded: dropped,
      },
    })

    return NextResponse.json({
      detected: grounded,
      source,
      region,
      provider: completion.provider,
      model: completion.model,
      dropped_ungrounded: dropped,
      ai_generated: true,
      needs_doctor_review: true,
    })
  } catch (err) {
    const code = err instanceof LlmError ? err.code : 'llm_unavailable'
    const message =
      code === 'llm_timeout'
        ? 'History extraction timed out. Retry, or fill in the history manually.'
        : code === 'llm_not_configured'
          ? 'AI extraction is not configured. Fill in the history manually.'
          : 'History extraction is unavailable right now. Retry, or fill in the history manually.'
    return NextResponse.json({ error: message, code }, { status: code === 'llm_timeout' ? 504 : 503 })
  }
}
