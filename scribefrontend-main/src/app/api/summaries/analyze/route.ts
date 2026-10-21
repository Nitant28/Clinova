import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenerativeAI, Part } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import { buildContextText, ConsultationBody } from '@/features/summaries/services/consultation-analysis'
import { debugLog, debugUpdate } from '@/lib/logging/debug-logger'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'
import {
  GEMINI_MEDIA_TIMEOUT_MS,
  GEMINI_TEXT_TIMEOUT_MS,
  geminiModelCandidates,
  geminiThinkingConfig,
  withGeminiModels,
} from '@/lib/ai/gemini-models'

export const maxDuration = 60
export const dynamic = 'force-dynamic'

const SYSTEM_PROMPT = `You are an experienced ENT (Ear, Nose, Throat) clinical assistant. You are given a consultation transcript, verified symptom history, and optionally one or more clinical images.

Your task is to produce a concise, clinically accurate analysis. You MUST respond in **valid Markdown** only — use headings, bullet lists, and bold text as appropriate.

Use exactly this structure:

## Summary
2–3 sentences describing the overall clinical picture.

## Key Findings
- Bullet list of the most clinically significant symptoms and image observations (if images provided).

## Impression
Most likely diagnosis and any relevant differentials, with brief rationale.

## Suggested Next Steps
Investigations, referrals, or management points the clinician should consider.

Rules:
- Respond in Markdown only — no plain text, no code blocks wrapping the output.
- Write in formal clinical note style.
- Be precise and concise — no padding.
- If no images are provided, base your analysis on history and transcript only.
- Do not invent symptoms or findings not supported by the inputs.
- Information that is not mentioned is unknown, not absent. Say "not documented" rather than assuming a negative.`

async function callGemini(body: ConsultationBody): Promise<{ text: string; model: string }> {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('GEMINI_API_KEY not set')

  const genAI = new GoogleGenerativeAI(apiKey)
  const contextText = buildContextText(body)
  const imageCount = body.images?.length ?? 0
  const t0 = Date.now()
  // Debug log records sizes only — never transcript or history text.
  const logId = debugLog({
    type: 'llm-request',
    label: 'Gemini — analyze-consultation',
    data: { contextChars: contextText.length, imageCount },
  })

  const parts: Part[] = [{ text: SYSTEM_PROMPT }]
  for (const img of body.images ?? []) {
    parts.push({ inlineData: { data: img.base64, mimeType: img.mimeType } })
  }
  parts.push({ text: contextText })

  const candidates = geminiModelCandidates('GEMINI_ANALYZE_MODEL')
  const outcome = await withGeminiModels(
    process.env.NODE_ENV === 'test' ? candidates.slice(0, 1) : candidates,
    async (modelName, timeout) => {
      const model = genAI.getGenerativeModel(
        {
          model: modelName,
          generationConfig: { ...({ thinkingConfig: geminiThinkingConfig(modelName) } as Record<string, unknown>) },
        },
        { timeout },
      )
      const result = await model.generateContent({ contents: [{ role: 'user', parts }] })
      const text = result.response.text()
      return text?.trim() ? text : null
    },
    { deadlineMs: 50_000, perAttemptMs: imageCount ? GEMINI_MEDIA_TIMEOUT_MS : GEMINI_TEXT_TIMEOUT_MS },
  )
  debugUpdate(logId, {
    type: 'llm-response',
    durationMs: Date.now() - t0,
    status: outcome ? 200 : 503,
    data: { model: outcome?.model ?? null, responseChars: outcome?.value.length ?? 0 },
  })
  if (!outcome) throw new Error('All Gemini models failed or timed out')
  return { text: outcome.value, model: outcome.model }
}

export async function POST(req: NextRequest) {
  let body: ConsultationBody
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!body.transcript?.trim() && (!body.verifiedSymptoms || body.verifiedSymptoms.length === 0)) {
    return NextResponse.json({ error: 'transcript or verifiedSymptoms required' }, { status: 400 })
  }

  const { patientId, consultationId } = body as { patientId?: unknown; consultationId?: unknown }
  const guard = await guardAiConsent(patientId, 'cross_border_ai', { consultationId })
  if (guard.ok === false) return guard.response

  try {
    const { text, model } = await callGemini(body)
    await logAudit(guard.supabase, guard.userId, {
      action: 'ai_process',
      resourceType: 'consultation',
      resourceId: guard.consultation?.id ?? null,
      patientId: guard.patient.id,
      metadata: { route: 'analyze-consultation', provider: 'gemini', model, imageCount: body.images?.length ?? 0 },
    })
    return NextResponse.json({ analysis: text, provider: 'gemini', model, ai_generated: true })
  } catch (err) {
    console.error('[analyze-consultation] unavailable:', err instanceof Error ? err.message.slice(0, 120) : 'unknown')
    return NextResponse.json(
      {
        error: 'AI clinical analysis is unavailable right now. You can continue documenting manually and retry later.',
        code: 'llm_unavailable',
      },
      { status: 503 },
    )
  }
}
