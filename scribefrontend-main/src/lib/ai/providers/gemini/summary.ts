import { GoogleGenerativeAI } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import type { ClinicalSummaryInput, ClinicalSummaryProvider, ClinicalSummaryResult } from '@/lib/ai/contracts'
import { buildStructuredVisitSummary } from '@/lib/ai/structured-summary'
import { GEMINI_TEXT_TIMEOUT_MS, geminiModelCandidates, geminiThinkingConfig, withGeminiModels } from '@/lib/ai/gemini-models'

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
    const outcome = await withGeminiModels(
      geminiModelCandidates('GEMINI_SUMMARY_MODEL', 'GEMINI_ANALYZE_MODEL'),
      async (modelName, timeout) => {
        const model = genAI.getGenerativeModel(
          {
            model: modelName,
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
              ...({ thinkingConfig: geminiThinkingConfig(modelName) } as Record<string, unknown>),
            },
          },
          { timeout },
        )
        const result = await model.generateContent(`${SYSTEM}\n\nSOURCE:\n${packInput(input)}`)
        const parsed = parseJson(result.response.text() ?? '')
        const visitReport = parsed.visitReport?.trim()
        const professionalBrief = parsed.professionalBrief?.trim()
        return visitReport && professionalBrief ? { visitReport, professionalBrief } : null
      },
      { deadlineMs: 35_000, perAttemptMs: GEMINI_TEXT_TIMEOUT_MS },
    )

    // The structured fallback is labelled provider 'structured', never presented as AI output.
    if (!outcome) return fallback
    return { ...outcome.value, provider: 'gemini', model: outcome.model }
  },
}
