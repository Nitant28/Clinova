import type { HistorySchema } from '../schemas/types'
import type { DetectedSymptom } from './history-extraction'

/**
 * Prompt + grounding for structured history extraction.
 *
 * The model is given the exact symptom ids, detail fields and allowed option strings, because the
 * validator only accepts those strings (a free-text "left" or "3 days" was silently discarded before).
 * Every returned symptom must quote its evidence verbatim from the source text; anything the source
 * does not contain is dropped, so the model cannot add symptoms the patient did not report.
 */

export const EXTRACTION_SYSTEM_PROMPT = `You extract ENT history from a clinic consultation transcript or a patient's intake text.
The text may be Hindi written in Roman script mixed with English (e.g. "kaan" = ear, "naak" = nose, "gala" = throat, "dard" = pain, "teen din se" = for three days).

Rules:
- Report ONLY symptoms the patient explicitly states they have. Do not infer, do not add likely symptoms.
- A symptom that is denied ("discharge nahi hai", "no fever") is NOT detected. Never report negatives as findings.
- "evidence" must be copied verbatim from the text (a short exact quote, max 160 characters).
- For each detail field choose exactly one of the allowed option strings when the text clearly supports it; otherwise use null.
  Do not guess. Missing information stays null — it is not a negative finding.
- For multi_select fields return an array of allowed option strings, or null.
- Output JSON only: {"detected":[{"symptom_id":string,"evidence":string,"details":{<field_id>: string|string[]|null}}]}`

export function describeSchemaForPrompt(schema: HistorySchema): string {
  return schema.chief_complaints
    .map((symptom) => {
      const fields = symptom.details.length
        ? symptom.details
            .map((f) => `    - ${f.id} (${f.type}; ${f.label}): ${f.options.map((o) => JSON.stringify(o)).join(' | ')}`)
            .join('\n')
        : '    (no detail fields)'
      return `- ${symptom.id}: ${symptom.label}\n${fields}`
    })
    .join('\n')
}

export function buildExtractionUserPrompt(schema: HistorySchema, sourceLabel: string, text: string): string {
  return [
    `Anatomical region: ${schema.region}`,
    `Allowed symptoms and detail fields:`,
    describeSchemaForPrompt(schema),
    '',
    `${sourceLabel} (between the markers):`,
    '<<<',
    text,
    '>>>',
  ].join('\n')
}

// Built at runtime: the project targets ES2017, where TypeScript rejects Unicode property escapes in literals.
const NON_WORD = new RegExp('[^\\p{L}\\p{N}\\s]', 'gu')

/** Lowercase, drop punctuation, collapse whitespace — so quote matching survives STT punctuation noise. */
export function normalizeForGrounding(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(NON_WORD, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Keeps only symptoms whose evidence is actually present in the source text. */
export function groundDetected(
  detected: DetectedSymptom[],
  sourceText: string,
): { grounded: DetectedSymptom[]; dropped: number } {
  const haystack = normalizeForGrounding(sourceText)
  const seen = new Set<string>()
  const grounded: DetectedSymptom[] = []
  let dropped = 0
  for (const item of detected) {
    const quote = normalizeForGrounding(item.evidence || '')
    if (quote.length < 3 || !haystack.includes(quote) || seen.has(item.symptom_id)) {
      dropped += 1
      continue
    }
    seen.add(item.symptom_id)
    grounded.push({ ...item, evidence: item.evidence.trim().slice(0, 160) })
  }
  return { grounded, dropped }
}
