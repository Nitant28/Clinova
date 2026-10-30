/**
 * Transcript-grounded follow-up questions for one consultation.
 *
 * GET  → stored questions/answers.
 * POST → (re)generate from the SERVER copy of the transcript + doctor-confirmed history + answers.
 *        Reuses the stored result when none of those inputs changed (input hash), so repeated
 *        clicks never re-bill the provider or reshuffle questions.
 * PUT  → record or clear the doctor's answer to one question.
 *
 * Questions are AI drafts; answers are doctor-recorded. Nothing here writes diagnoses or
 * finalizes the record.
 */

import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyConsultationAccess } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'
import { completeJsonDetailed, LlmError } from '@/lib/ai/json-llm'
import { analysisTextFromStoredTranscript } from '@/lib/transcript/document'
import { HISTORY_SCHEMAS, isAnatomicalRegion } from '@/features/questionnaire/schemas'
import {
  FOLLOW_UP_RESPONSE_SCHEMA,
  FOLLOW_UP_SYSTEM_PROMPT,
  MAX_ANSWER_CHARS,
  buildFollowUpUserPrompt,
  mergeFollowUps,
  parseStoredFollowUps,
  validateFollowUpGeneration,
  type FollowUpInput,
} from '@/features/followup/follow-up'
import { followUpInputHash } from '@/features/followup/follow-up-hash'
import type { Consultation, FollowUpItem, FollowUpMeta } from '@/types/database'

export const dynamic = 'force-dynamic'
export const maxDuration = 45

const MIN_TRANSCRIPT_CHARS = 20

function errorStatus(message: string) {
  if (message.startsWith('Unauthorized')) return 401
  if (message.startsWith('Forbidden') || message.includes('not found')) return 403
  return 500
}

function verifiedHistoryFrom(region: 'ear' | 'nose' | 'throat', raw: unknown): FollowUpInput['verifiedHistory'] {
  const schema = HISTORY_SCHEMAS[region]
  if (!Array.isArray(raw)) return []
  const out: FollowUpInput['verifiedHistory'] = []
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue
    const { symptom_id, details } = item as { symptom_id?: unknown; details?: unknown }
    const symptom = schema.chief_complaints.find((s) => s.id === symptom_id)
    if (!symptom) continue
    const clean: Record<string, string | null> = {}
    for (const field of symptom.details) {
      const value = details && typeof details === 'object' ? (details as Record<string, unknown>)[field.id] : null
      clean[field.label] = typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null
    }
    out.push({ label: symptom.label, details: clean })
  }
  return out
}

function payload(consultation: Pick<Consultation, 'follow_up' | 'follow_up_meta' | 'status'>, extra: Record<string, unknown> = {}) {
  return {
    items: parseStoredFollowUps(consultation.follow_up),
    meta: consultation.follow_up_meta ?? null,
    locked: consultation.status === 'COMPLETED',
    ...extra,
  }
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
    return NextResponse.json(payload(consultation))
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load follow-up questions'
    return NextResponse.json({ error: message }, { status: errorStatus(message) })
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const body = await req.json().catch(() => ({}))

  let ctxConsultation: Consultation
  try {
    const ctx = await getAuthorizedClinicContext()
    ctxConsultation = await verifyConsultationAccess(ctx.clinicId, params.id)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message }, { status: errorStatus(message) })
  }

  const guard = await guardAiConsent(ctxConsultation.patient_id, 'ai_processing', { consultationId: params.id })
  if (guard.ok === false) return guard.response
  const consultation = guard.consultation!

  if (consultation.status === 'COMPLETED') {
    return NextResponse.json({ error: 'This consultation is finalized.', code: 'locked' }, { status: 409 })
  }

  // Region is optional (legacy consultations); questions are driven by the transcript and the presenting complaint.
  const region = isAnatomicalRegion(body.region) ? body.region : consultation.region ?? null

  const transcript = consultation.transcript_text ? analysisTextFromStoredTranscript(consultation.transcript_text).trim() : ''
  if (transcript.length < MIN_TRANSCRIPT_CHARS) {
    // No transcript → no transcript-specific questions. Never generate from placeholder text.
    return NextResponse.json(
      {
        error: 'No usable transcript is saved for this consultation. Record and transcribe, or document the history manually.',
        code: 'no_transcript',
        ...payload(consultation),
      },
      { status: 422 },
    )
  }

  const existing = parseStoredFollowUps(consultation.follow_up)
  const answered = existing.filter((i) => i.answer && i.answer.trim())
  const input: FollowUpInput = {
    region,
    transcript,
    verifiedHistory: region ? verifiedHistoryFrom(region, body.verified) : [],
    intakeComplaint: guard.patient.chief_complaint,
    intakeDetails: {
      allergies: guard.patient.known_allergies ?? null,
      currentMedications: guard.patient.reported_medications ?? null,
      priorTreatment: guard.patient.prior_treatment ?? null,
    },
    answered: answered.map((a) => ({ question: a.text, answer: a.answer! })),
  }
  const inputHash = followUpInputHash(input)

  if (consultation.follow_up_meta?.input_hash === inputHash && body.force !== true) {
    return NextResponse.json(payload(consultation, { cached: true }))
  }

  let generation
  let completion
  try {
    completion = await completeJsonDetailed(FOLLOW_UP_SYSTEM_PROMPT, buildFollowUpUserPrompt(input), {
      responseSchema: FOLLOW_UP_RESPONSE_SCHEMA,
      deadlineMs: 30_000,
      temperature: 0.2,
    })
    generation = validateFollowUpGeneration(completion.data, transcript, input.answered.map((a) => a.question))
  } catch (err) {
    const code = err instanceof LlmError ? err.code : 'llm_unavailable'
    return NextResponse.json(
      {
        error:
          code === 'llm_timeout'
            ? 'Generating follow-up questions timed out. Retry, or continue with your own questions.'
            : 'Follow-up questions are unavailable right now. Retry, or continue with your own questions.',
        code,
        ...payload(consultation),
      },
      { status: code === 'llm_timeout' ? 504 : 503 },
    )
  }

  const meta: FollowUpMeta = {
    input_hash: inputHash,
    provider: completion.provider,
    model: completion.model,
    generated_at: new Date().toISOString(),
    gaps: generation.gaps,
  }

  // Optimistic concurrency: merge onto the row we read; if a parallel answer landed, re-read and merge again.
  const supabase = await createClient()
  let base = consultation
  for (let attempt = 0; attempt < 2; attempt++) {
    const merged = mergeFollowUps(parseStoredFollowUps(base.follow_up), generation.questions)
    const { data, error } = await supabase
      .from('consultations')
      .update({ follow_up: merged, follow_up_meta: meta, ...(region ? { region } : {}) })
      .eq('id', consultation.id)
      .eq('clinic_id', guard.clinicId)
      .eq('updated_at', base.updated_at)
      .neq('status', 'COMPLETED')
      .select('*')
      .maybeSingle()
    if (error) {
      return NextResponse.json({ error: 'Could not save follow-up questions.' }, { status: 500 })
    }
    if (data) {
      await logAudit(guard.supabase, guard.userId, {
        action: 'ai_process',
        resourceType: 'consultation',
        resourceId: consultation.id,
        patientId: guard.patient.id,
        metadata: {
          route: 'follow-up',
          provider: completion.provider,
          model: completion.model,
          ms: completion.ms,
          questions: generation.questions.length,
          grounded_facts: generation.statedFacts.length,
        },
      })
      return NextResponse.json(
        payload(data as Consultation, { cached: false, statedFacts: generation.statedFacts, ms: completion.ms }),
      )
    }
    const { data: fresh } = await supabase.from('consultations').select('*').eq('id', consultation.id).maybeSingle()
    if (!fresh) break
    base = fresh as Consultation
  }
  return NextResponse.json({ error: 'The consultation changed while saving. Please retry.', code: 'conflict' }, { status: 409 })
}

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json().catch(() => ({}))
    const questionId = typeof body.questionId === 'string' ? body.questionId : ''
    const answer = typeof body.answer === 'string' ? body.answer.trim().slice(0, MAX_ANSWER_CHARS) : ''
    if (!questionId) return NextResponse.json({ error: 'questionId is required' }, { status: 400 })

    const supabase = await createClient()
    for (let attempt = 0; attempt < 3; attempt++) {
      const consultation = await verifyConsultationAccess(ctx.clinicId, params.id)
      if (consultation.status === 'COMPLETED') {
        return NextResponse.json({ error: 'This consultation is finalized.', code: 'locked' }, { status: 409 })
      }
      const items = parseStoredFollowUps(consultation.follow_up)
      const index = items.findIndex((i) => i.id === questionId)
      if (index < 0) return NextResponse.json({ error: 'Question not found' }, { status: 404 })

      const now = new Date().toISOString()
      const updated: FollowUpItem[] = items.map((item, i) =>
        i === index
          ? {
              ...item,
              answer: answer || null,
              answer_source: answer ? 'doctor' : null,
              answered_by: answer ? ctx.userId : null,
              answered_at: answer ? now : null,
            }
          : item,
      )
      const { data, error } = await supabase
        .from('consultations')
        .update({ follow_up: updated })
        .eq('id', consultation.id)
        .eq('clinic_id', ctx.clinicId)
        .eq('updated_at', consultation.updated_at)
        .neq('status', 'COMPLETED')
        .select('*')
        .maybeSingle()
      if (error) return NextResponse.json({ error: 'Could not save the answer.' }, { status: 500 })
      if (data) return NextResponse.json(payload(data as Consultation))
    }
    return NextResponse.json({ error: 'The consultation changed while saving. Please retry.', code: 'conflict' }, { status: 409 })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not save the answer'
    return NextResponse.json({ error: message }, { status: errorStatus(message) })
  }
}
