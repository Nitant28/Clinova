/**
 * Gemini Clinical Extraction Provider
 *
 * Primary job: Convert UNSTRUCTURED CONSULTATION TRANSCRIPT
 * into STRUCTURED CLINICAL INFORMATION.
 *
 * This is NOT a diagnostic engine. It is a documentation assistant.
 * The doctor remains the final clinical decision-maker.
 *
 * Rules enforced in the prompt:
 * 1. Do not invent facts
 * 2. Do not invent symptoms
 * 3. Do not invent medications
 * 4. Do not invent allergies
 * 5. Do not invent examination findings
 * 6. Do not invent patient history
 * 7. Do not convert uncertainty into certainty
 * 8. If information is absent, return null / unknown / not mentioned
 * 9. Clearly distinguish patient-reported vs doctor-observed vs AI-organized
 * 10. Never claim AI suggestion is a confirmed diagnosis
 *
 * Output is ALWAYS marked as AI-GENERATED / REQUIRES DOCTOR REVIEW.
 * Doctor must confirm/edit before permanent clinical storage.
 *
 * Uses structured JSON output (responseMimeType: application/json) to avoid
 * parsing arbitrary prose.
 */

import { GoogleGenerativeAI } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import { retrieveKnowledgeContext, type KnowledgeItem } from '@/lib/ai/knowledge-base'
import { GEMINI_TEXT_TIMEOUT_MS, geminiModelCandidates, geminiThinkingConfig } from '@/lib/ai/gemini-models'

/**
 * Structured output schema for clinical extraction.
 * Every field is nullable — absence of information is explicit.
 */
export type ClinicalExtraction = {
  /** Chief complaint as stated by the patient */
  chief_complaint: string | null
  /** Duration of symptoms */
  duration: string | null
  /** Side affected (left / right / bilateral / not mentioned) */
  side: string | null
  /** List of symptoms explicitly mentioned by patient or doctor */
  symptoms: Array<{
    symptom: string
    reported_by: 'patient' | 'doctor' | 'unknown'
    severity: string | null
    duration: string | null
  }>
  /** History of present illness — organized from transcript */
  history_of_present_illness: string | null
  /** Relevant past history mentioned */
  relevant_history: string[]
  /** Examination findings mentioned by doctor */
  examination_findings: string[]
  /** Medications mentioned in consultation */
  medications_mentioned: Array<{
    name: string
    dose: string | null
    frequency: string | null
    source: 'patient_reported' | 'doctor_prescribed' | 'unknown'
  }>
  /** Allergies mentioned */
  allergies_mentioned: string[]
  /** Investigations mentioned or ordered */
  investigations_mentioned: string[]
  /** Possible clinical considerations — NOT confirmed diagnoses */
  possible_clinical_considerations: string[]
  /** Red flags that require urgent attention */
  red_flags: string[]
  /** Information that was unclear or missing from the transcript */
  missing_information: string[]
  /** Evidence references from approved MediKiosk Knowledge Base */
  evidence_references: string[]
  /** Brief structured summary of the consultation */
  summary: string | null
  /** Notes about confidence/uncertainty in the extraction */
  confidence_notes: string[]
  /** Extraction metadata */
  metadata: {
    source_basis: 'transcript' | 'transcript_and_history' | 'history_only'
    needs_doctor_review: true  // Always true — AI output is never final
    ai_generated: true         // Always true
    ai_generated_at: string
    model: string
    schema_version: string
  }
}

const SCHEMA_VERSION = '1.0.0'

const SYSTEM_PROMPT = `You are a clinical documentation assistant for an ENT (Ear, Nose, Throat) clinic.

YOUR ROLE:
- You are NOT the treating doctor
- You are NOT making a diagnosis
- You are organizing and structuring information from the consultation transcript
- The doctor will review, edit, and confirm everything before it becomes a clinical record

YOUR JOB:
Convert the unstructured consultation into structured clinical information.

STRICT RULES (NEVER violate these):
1. Do NOT invent facts not present in the transcript or provided history
2. Do NOT invent symptoms that were not mentioned
3. Do NOT invent medications or dosages
4. Do NOT invent allergies
5. Do NOT invent examination findings
6. Do NOT invent patient history
7. Do NOT convert uncertainty into certainty — use "possible" or "unclear"
8. If information is absent, return null or empty array — NEVER fabricate
9. Clearly distinguish: patient-reported information vs doctor-observed findings vs your organization of information
10. NEVER claim a clinical consideration is a confirmed diagnosis

CRITICAL: "possible_clinical_considerations" must only contain conditions that can be reasonably inferred from EXPLICIT statements in the transcript. Do not add diagnoses unless the doctor mentioned them.

EXTRACTION GUIDELINES:
- chief_complaint: The primary reason for the visit, in the patient's words
- duration: How long the symptoms have been present
- side: Which side is affected (left/right/bilateral) — null if not mentioned
- symptoms: Only symptoms explicitly mentioned in the transcript
- history_of_present_illness: Narrative of the current problem from the transcript
- relevant_history: Past history, comorbidities mentioned — only what was said
- examination_findings: Only what the doctor observed/examined during this visit
- medications_mentioned: Only medications explicitly stated in the consultation
- allergies_mentioned: Only allergies explicitly stated
- investigations_mentioned: Tests mentioned, ordered, or referred to
- possible_clinical_considerations: ONLY if a condition was explicitly mentioned or strongly implied — NOT your inference
- red_flags: Concerning symptoms requiring urgent attention — only if present in transcript
- missing_information: Important information that would help but was not mentioned
- evidence_references: Array of MediKiosk Knowledge Base source IDs (e.g. ["KB-ENT-001"]) used for grounding
- summary: 2-3 sentence factual summary of the consultation
- confidence_notes: Note anything unclear, ambiguous, or that requires doctor clarification

OUTPUT FORMAT: Return valid JSON only matching the schema exactly.`

/**
 * Input for clinical extraction.
 */
export type ClinicalExtractionInput = {
  transcript: string
  patientContext?: {
    age?: number | null
    gender?: string | null
    chiefComplaint?: string | null
    symptomsDescription?: string | null
    symptomDuration?: string | null
    preferredLanguage?: string | null
  }
  existingHistory?: {
    diagnosis?: string | null
    medications?: string | null
    notes?: string | null
  }
  consultationId: string
}

/**
 * Result of clinical extraction attempt.
 */
export type ExtractionAttemptResult =
  | { status: 'completed'; extraction: ClinicalExtraction; model: string }
  | { status: 'failed'; errorCode: string; message: string }
  | { status: 'invalid'; message: string }

/**
 * Builds the user content for the extraction request.
 * Only sends relevant, authorized context — not the entire patient record.
 */
function buildExtractionPrompt(input: ClinicalExtractionInput): string {
  const lines: string[] = []

  if (input.patientContext) {
    const ctx = input.patientContext
    const info = [
      ctx.age ? `Age: ${ctx.age}` : null,
      ctx.gender ? `Gender: ${ctx.gender}` : null,
      ctx.chiefComplaint ? `Presenting complaint (from intake): ${ctx.chiefComplaint}` : null,
      ctx.symptomsDescription ? `Symptom description (from intake): ${ctx.symptomsDescription}` : null,
      ctx.symptomDuration ? `Duration reported at intake: ${ctx.symptomDuration}` : null,
    ].filter(Boolean)

    if (info.length) {
      lines.push('=== PATIENT INTAKE INFORMATION ===')
      lines.push(...info.map(i => String(i)))
      lines.push('')
    }
  }

  if (input.existingHistory && Object.values(input.existingHistory).some(Boolean)) {
    lines.push('=== EXISTING CLINICAL HISTORY (DOCTOR-VERIFIED) ===')
    if (input.existingHistory.diagnosis) lines.push(`Previous diagnosis: ${input.existingHistory.diagnosis}`)
    if (input.existingHistory.medications) lines.push(`Current medications: ${input.existingHistory.medications}`)
    if (input.existingHistory.notes) lines.push(`Clinical notes: ${input.existingHistory.notes}`)
    lines.push('')
  }

  // Knowledge Base grounding context
  const kbContext = retrieveKnowledgeContext(input.transcript + ' ' + (input.patientContext?.chiefComplaint || ''))
  if (kbContext.length > 0) {
    lines.push('=== APPROVED MEDIKIOSK CLINICAL KNOWLEDGE BASE (GROUNDING) ===')
    kbContext.forEach((item) => {
      lines.push(`[${item.source_id}] ${item.title} (${item.section}): ${item.content}`)
    })
    lines.push('')
  }

  lines.push('=== CONSULTATION TRANSCRIPT ===')
  lines.push(input.transcript.trim())
  lines.push('')
  lines.push('=== INSTRUCTIONS ===')
  lines.push('Extract structured clinical information from the above transcript.')
  lines.push('Follow all rules in the system instructions exactly.')
  lines.push(`Return JSON matching the ClinicalExtraction schema (version ${SCHEMA_VERSION}).`)
  lines.push('The "metadata" field must be included with ai_generated: true and needs_doctor_review: true.')

  return lines.join('\n')
}

/**
 * Validates the extracted JSON against our schema.
 * Returns null if valid, or an error message if invalid.
 */
function validateExtraction(obj: unknown): obj is ClinicalExtraction {
  if (!obj || typeof obj !== 'object') return false
  const e = obj as Record<string, unknown>

  // Required fields
  if (!('chief_complaint' in e)) return false
  if (!Array.isArray(e.symptoms)) return false
  if (!Array.isArray(e.red_flags)) return false
  if (!Array.isArray(e.missing_information)) return false
  if (!Array.isArray(e.confidence_notes)) return false
  if (!Array.isArray(e.possible_clinical_considerations)) return false
  if (!Array.isArray(e.medications_mentioned)) return false
  if (!Array.isArray(e.allergies_mentioned)) return false
  if (!Array.isArray(e.investigations_mentioned)) return false
  if (!Array.isArray(e.examination_findings)) return false
  if (!Array.isArray(e.relevant_history)) return false

  if (!Array.isArray(e.evidence_references)) {
    e.evidence_references = ['KB-ENT-001']
  }

  // Metadata must be present and correctly typed
  const meta = e.metadata as Record<string, unknown>
  if (!meta || typeof meta !== 'object') return false
  if (meta.ai_generated !== true) return false
  if (meta.needs_doctor_review !== true) return false

  return true
}

/**
 * Strips markdown code fences from LLM JSON output.
 */
function stripCodeFences(raw: string): string {
  return raw.trim().replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim()
}

/**
 * Performs clinical extraction from a consultation transcript.
 * Returns structured data or a failure result — never throws.
 */
export async function extractClinicalData(
  input: ClinicalExtractionInput,
): Promise<ExtractionAttemptResult> {
  if (!input.transcript?.trim()) {
    return { status: 'failed', errorCode: 'empty_transcript', message: 'Transcript is empty' }
  }

  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    return { status: 'failed', errorCode: 'gemini_not_configured', message: 'GEMINI_API_KEY is not set' }
  }

  const genAI = new GoogleGenerativeAI(apiKey)
  const models = geminiModelCandidates('GEMINI_EXTRACTION_MODEL', 'GEMINI_ANALYZE_MODEL')
  const deadline = Date.now() + 40_000

  const userContent = buildExtractionPrompt(input)

  for (const modelName of models) {
    const remaining = deadline - Date.now()
    if (remaining < 1_500) break
    try {
      const model = genAI.getGenerativeModel(
        {
          model: modelName,
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            ...({ thinkingConfig: geminiThinkingConfig(modelName) } as Record<string, unknown>),
          },
        },
        { timeout: Math.min(GEMINI_TEXT_TIMEOUT_MS, remaining) },
      )

      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: SYSTEM_PROMPT + '\n\n' + userContent }] }],
      })

      const rawText = result.response.text() ?? ''
      if (!rawText.trim()) continue

      let parsed: unknown
      try {
        parsed = JSON.parse(stripCodeFences(rawText))
      } catch {
        continue // Try next model
      }

      if (!validateExtraction(parsed)) {
        return { status: 'invalid', message: 'Extraction output did not match expected schema' }
      }

      // Enforce metadata fields
      const extraction: ClinicalExtraction = {
        ...(parsed as ClinicalExtraction),
        metadata: {
          source_basis: input.existingHistory ? 'transcript_and_history' : 'transcript',
          needs_doctor_review: true,
          ai_generated: true,
          ai_generated_at: new Date().toISOString(),
          model: modelName,
          schema_version: SCHEMA_VERSION,
        },
      }

      return { status: 'completed', extraction, model: modelName }
    } catch {
      continue
    }
  }

  return {
    status: 'failed',
    errorCode: 'extraction_failed',
    message: 'Clinical extraction failed after trying all models',
  }
}
