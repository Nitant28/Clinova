import { GoogleGenerativeAI } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import type { ClinicalSummaryInput, ClinicalSummaryProvider, ClinicalSummaryResult } from '@/lib/ai/contracts'
import { buildStructuredVisitSummary } from '@/lib/ai/structured-summary'

const MODEL = process.env.GEMINI_SUMMARY_MODEL?.trim() || process.env.GEMINI_ANALYZE_MODEL?.trim() || 'gemini-3.7-flash'

const SYSTEM = `You are an ENT consultant writing after a completed clinic visit.
Return valid JSON only with keys:
- visitReport: a professional overall clinical summary for the chart. 2 short paragraphs plus bullets if needed. No speaker labels. Suitable for a revisit screen.
- professionalBrief: doctor-only reference, 6–10 short lines. Include: salient history, exam correlation, working diagnosis rationale, what was started, red flags not evident, what to recheck on revisit. English. Do not invent findings.

Rules:
- Use only the supplied transcript, verified history, diagnosis, exam, and medications.
- Do not diagnose beyond the working diagnosis already chosen unless the transcript clearly supports a caution.
- Never mention that you are an AI.`

function packInput(input: ClinicalSummaryInput) {
  return JSON.stringify({
    patientName: input.patientName ?? null,
    region: input.region ?? null,
    diagnosis: input.diagnosis ?? null,
    examination: input.examination ?? null,
    medications: input.medications ?? null,
    verified: input.verified ?? [],
    transcript: input.transcript ?? '',
    note: input.note ?? '',
  })
}

function parseJson(raw: string): { visitReport?: string; professionalBrief?: string } {
  const trimmed = raw.trim().replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim()
  return JSON.parse(trimmed) as { visitReport?: string; professionalBrief?: string }
}

export const geminiClinicalSummary: ClinicalSummaryProvider = {
  id: 'gemini',
  async summarize(input: ClinicalSummaryInput): Promise<ClinicalSummaryResult> {
    const fallback = buildStructuredVisitSummary(input)
    const apiKey = getGeminiApiKey()
    if (!apiKey) return fallback

    const genAI = new GoogleGenerativeAI(apiKey)
    const models = [MODEL, 'gemini-3.7-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.8-flash'].filter((m, i, arr) => arr.indexOf(m) === i)

    for (const modelName of models) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        })
        const result = await model.generateContent(`${SYSTEM}\n\nSOURCE:\n${packInput(input)}`)
        const parsed = parseJson(result.response.text() ?? '')
        const visitReport = parsed.visitReport?.trim()
        const professionalBrief = parsed.professionalBrief?.trim()
        if (!visitReport || !professionalBrief) continue
        return { visitReport, professionalBrief, provider: 'gemini', model: modelName }
      } catch {
        continue
      }
    }

    return fallback
  },
}
