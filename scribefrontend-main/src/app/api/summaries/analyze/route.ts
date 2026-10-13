import { NextRequest, NextResponse } from 'next/server'
import { GoogleGenerativeAI, Part } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import { buildContextText, ConsultationBody } from '@/features/summaries/services/consultation-analysis'
import { debugLog, debugUpdate } from '@/lib/logging/debug-logger'
import { guardAiConsent } from '@/lib/security/api-consent-guard'
import { logAudit } from '@/lib/security/audit'

const MODEL = process.env.GEMINI_ANALYZE_MODEL?.trim() || 'gemini-3.7-flash'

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
- Do not invent symptoms or findings not supported by the inputs.`

async function callGemini(body: ConsultationBody): Promise<string> {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('GEMINI_API_KEY not set')

  const genAI = new GoogleGenerativeAI(apiKey)
  const contextText = buildContextText(body)
  const t0 = Date.now()
  const logId = debugLog({
    type: 'llm-request',
    label: `Gemini — analyze-consultation (${MODEL})`,
    data: { model: MODEL, system: SYSTEM_PROMPT, user: contextText, imageCount: body.images?.length ?? 0 },
  })

  const parts: Part[] = [{ text: SYSTEM_PROMPT }]

  if (body.images && body.images.length > 0) {
    for (const img of body.images) {
      parts.push({ inlineData: { data: img.base64, mimeType: img.mimeType } })
    }
  }

  parts.push({ text: contextText })

  const candidateModels = process.env.NODE_ENV === 'test'
    ? [MODEL]
    : [MODEL, 'gemini-3.7-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash'].filter((m, i, arr) => arr.indexOf(m) === i)
  let lastErr: unknown
  for (const modelName of candidateModels) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName })
      const result = await model.generateContent({ contents: [{ role: 'user', parts }] })
      const text = result.response.text()
      debugUpdate(logId, { type: 'llm-response', durationMs: Date.now() - t0, status: 200, data: { model: modelName, response: text?.slice(0, 500) } })
      if (!text) throw new Error('Empty response from Gemini')
      return text
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr || new Error('All Gemini models failed')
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

  const patientId = (body as { patientId?: unknown }).patientId
  const guard = await guardAiConsent(patientId, 'cross_border_ai')
  if (guard.ok === false) return guard.response

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const analysis = await callGemini(body)
      await logAudit(guard.supabase, guard.userId, {
        action: 'ai_process', resourceType: 'consultation', patientId: patientId as string,
        metadata: { route: 'analyze-consultation', provider: 'gemini', imageCount: body.images?.length ?? 0 },
      })
      return NextResponse.json({ analysis })
    } catch (err) {
      if (attempt === 1) {
        console.error('[analyze-consultation] error:', err)
        return NextResponse.json({ error: 'analysis unavailable' }, { status: 500 })
      }
    }
  }

  return NextResponse.json({ error: 'analysis unavailable' }, { status: 500 })
}
