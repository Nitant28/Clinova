import type { FollowUpItem } from '@/types/database'
import { normalizeForGrounding } from '@/features/questionnaire/services/extraction-prompt'

/**
 * Transcript-grounded follow-up questions.
 *
 * There is deliberately no list of questions in this module. The model receives the actual saved
 * transcript, the doctor-confirmed structured history and the doctor's earlier answers, identifies
 * which history domains are missing or ambiguous for THIS consultation, and drafts one question per gap.
 * The gap categories below are a vocabulary for labelling gaps, not questions.
 */

export const GAP_CATEGORIES = [
  'onset_duration',
  'laterality_site',
  'severity_progression',
  'character',
  'associated_symptoms',
  'aggravating_relieving',
  'prior_treatment',
  'current_medications',
  'allergies',
  'past_history',
  'red_flags',
  'other',
] as const

export type GapCategory = (typeof GAP_CATEGORIES)[number]

export const MAX_QUESTIONS = 6
const MAX_QUESTION_CHARS = 220
const MAX_RATIONALE_CHARS = 240
export const MAX_ANSWER_CHARS = 1_000

export type FollowUpInput = {
  /** Legacy consultations only; new consultations use the presenting complaint instead. */
  region?: 'ear' | 'nose' | 'throat' | null
  /** Flattened, server-side transcript text. */
  transcript: string
  /** Doctor-confirmed structured history (symptom id → label + details), may be empty. */
  verifiedHistory: Array<{ label: string; details: Record<string, string | null> }>
  /** What the patient wrote on the intake form (patient-reported, unverified). */
  intakeComplaint?: string | null
  /** Other intake answers (patient-reported, unverified), so questions confirm them instead of re-asking. */
  intakeDetails?: { allergies?: string | null; currentMedications?: string | null; priorTreatment?: string | null }
  /** Questions already answered by the doctor in this consultation. */
  answered: Array<{ question: string; answer: string }>
}

export type GeneratedQuestion = { text: string; gap: GapCategory; rationale: string }

export type FollowUpGeneration = {
  statedFacts: Array<{ fact: string; evidence: string }>
  gaps: Array<{ category: GapCategory; description: string }>
  questions: GeneratedQuestion[]
}

export const FOLLOW_UP_SYSTEM_PROMPT = `You assist an ENT doctor during a live consultation. You receive the consultation transcript (Hindi in Roman script mixed with English is common), the history the doctor has confirmed so far, what the patient wrote on the intake form, and questions the doctor has already answered.

Task:
1. List the clinically relevant facts that are explicitly stated, each with a short verbatim quote from the transcript as evidence.
2. Identify history that is MISSING or AMBIGUOUS for this specific complaint (e.g. duration not stated, side unclear, severity unknown, associated symptoms not asked, allergies not mentioned, red-flag symptoms not excluded).
3. Write one focused question for the doctor to ask the patient for each important gap (at most ${MAX_QUESTIONS}), most clinically important first.

Rules:
- Base everything on the supplied text only. Never invent symptoms, findings, duration, side, allergies, medications or diagnoses.
- Missing information is unknown, not negative. Do not state that a symptom is absent unless the text says so.
- Do not ask about anything already stated in the transcript, the confirmed history, or the answered questions.
- Intake answers (allergies, current medicines, treatment tried) are patient-reported and unverified: do not ask for them again from scratch; if one matters for this complaint, ask to confirm or clarify it (for example, what reaction a reported allergy caused).
- Do not suggest diagnoses or treatment. Questions only.
- Questions must be short, neutral and answerable by the patient; write them in English.
- gap_category must be one of: ${GAP_CATEGORIES.join(', ')}.
- If the transcript is too short or unclear to identify gaps, return an empty questions list.

Return JSON only.`

export const FOLLOW_UP_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    stated_facts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { fact: { type: 'string' }, evidence: { type: 'string' } },
        required: ['fact', 'evidence'],
      },
    },
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: [...GAP_CATEGORIES] },
          description: { type: 'string' },
        },
        required: ['category', 'description'],
      },
    },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          gap_category: { type: 'string', enum: [...GAP_CATEGORIES] },
          rationale: { type: 'string' },
        },
        required: ['text', 'gap_category', 'rationale'],
      },
    },
  },
  required: ['stated_facts', 'gaps', 'questions'],
}

export function buildFollowUpUserPrompt(input: FollowUpInput): string {
  const history = input.verifiedHistory.length
    ? input.verifiedHistory
        .map((h) => {
          const details = Object.entries(h.details)
            .filter(([, v]) => v)
            .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
            .join('; ')
          return `- ${h.label}${details ? ` (${details})` : ''}`
        })
        .join('\n')
    : '(none confirmed yet)'
  const answered = input.answered.length
    ? input.answered.map((a) => `Q: ${a.question}\nA (doctor-recorded): ${a.answer}`).join('\n')
    : '(none)'
  return [
    ...(input.region ? [`Anatomical region: ${input.region}`, ''] : []),
    'Doctor-confirmed history:',
    history,
    '',
    'Patient intake form (patient-reported, unverified):',
    `- Complaint: ${input.intakeComplaint?.trim() || '(not provided)'}`,
    `- Allergies: ${input.intakeDetails?.allergies?.trim() || '(not provided)'}`,
    `- Current medicines: ${input.intakeDetails?.currentMedications?.trim() || '(not provided)'}`,
    `- Treatment already tried: ${input.intakeDetails?.priorTreatment?.trim() || '(not provided)'}`,
    '',
    'Already answered follow-up questions:',
    answered,
    '',
    'Consultation transcript (between the markers):',
    '<<<',
    input.transcript,
    '>>>',
  ].join('\n')
}

function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.replace(/\s+/g, ' ').trim()
  if (!trimmed) return null
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

function isGap(value: unknown): value is GapCategory {
  return typeof value === 'string' && (GAP_CATEGORIES as readonly string[]).includes(value)
}

function tokens(text: string): Set<string> {
  return new Set(normalizeForGrounding(text).split(' ').filter((t) => t.length > 2))
}

/** Jaccard overlap of content words — catches re-asked questions with trivial rewording. */
export function questionSimilarity(a: string, b: string): number {
  const ta = tokens(a)
  const tb = tokens(b)
  if (!ta.size || !tb.size) return 0
  let shared = 0
  ta.forEach((t) => {
    if (tb.has(t)) shared += 1
  })
  return shared / (ta.size + tb.size - shared)
}

const DUPLICATE_THRESHOLD = 0.6

/**
 * Runtime validation of the model output. Ungrounded facts, malformed or duplicate questions, and
 * questions that repeat an already-answered one are removed.
 */
export function validateFollowUpGeneration(
  raw: unknown,
  transcript: string,
  answeredQuestions: string[],
): FollowUpGeneration {
  const empty: FollowUpGeneration = { statedFacts: [], gaps: [], questions: [] }
  if (!raw || typeof raw !== 'object') return empty
  const r = raw as Record<string, unknown>
  const haystack = normalizeForGrounding(transcript)

  const statedFacts: FollowUpGeneration['statedFacts'] = []
  for (const item of Array.isArray(r.stated_facts) ? r.stated_facts : []) {
    const fact = str((item as Record<string, unknown>)?.fact, 200)
    const evidence = str((item as Record<string, unknown>)?.evidence, 200)
    if (!fact || !evidence) continue
    const quote = normalizeForGrounding(evidence)
    if (quote.length < 3 || !haystack.includes(quote)) continue
    statedFacts.push({ fact, evidence })
  }

  const gaps: FollowUpGeneration['gaps'] = []
  for (const item of Array.isArray(r.gaps) ? r.gaps : []) {
    const category = (item as Record<string, unknown>)?.category
    const description = str((item as Record<string, unknown>)?.description, 240)
    if (!isGap(category) || !description) continue
    gaps.push({ category, description })
  }

  const questions: GeneratedQuestion[] = []
  for (const item of Array.isArray(r.questions) ? r.questions : []) {
    const rec = item as Record<string, unknown>
    let text = str(rec?.text, MAX_QUESTION_CHARS)
    const gap = rec?.gap_category
    const rationale = str(rec?.rationale, MAX_RATIONALE_CHARS)
    if (!text || !isGap(gap) || !rationale) continue
    if (text.length < 8) continue
    if (!text.endsWith('?')) text = `${text.replace(/[.!]+$/, '')}?`
    const repeatsAnswered = answeredQuestions.some((q) => questionSimilarity(q, text!) >= DUPLICATE_THRESHOLD)
    const repeatsBatch = questions.some((q) => questionSimilarity(q.text, text!) >= DUPLICATE_THRESHOLD)
    if (repeatsAnswered || repeatsBatch) continue
    questions.push({ text, gap, rationale })
    if (questions.length >= MAX_QUESTIONS) break
  }

  return { statedFacts, gaps, questions }
}

/**
 * Answered items are permanent record of the doctor's questioning and are always kept.
 * Unanswered items from a previous generation are replaced by the new generation.
 */
export function mergeFollowUps(
  existing: FollowUpItem[],
  generated: GeneratedQuestion[],
  now = new Date(),
  newId: () => string = () => globalThis.crypto.randomUUID(),
): FollowUpItem[] {
  const answered = existing.filter((item) => item.answer && item.answer.trim())
  const fresh: FollowUpItem[] = generated
    .filter((q) => !answered.some((a) => questionSimilarity(a.text, q.text) >= DUPLICATE_THRESHOLD))
    .map((q) => ({
      id: newId(),
      text: q.text,
      gap: q.gap,
      rationale: q.rationale,
      source: 'ai' as const,
      generated_at: now.toISOString(),
      answer: null,
      answer_source: null,
      answered_by: null,
      answered_at: null,
    }))
  return [...answered, ...fresh]
}

/** Defensive parse of the stored jsonb column. */
export function parseStoredFollowUps(value: unknown): FollowUpItem[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is FollowUpItem =>
      !!item && typeof item === 'object' && typeof (item as FollowUpItem).id === 'string' && typeof (item as FollowUpItem).text === 'string',
  )
}

/** Doctor-recorded answers, formatted for the clinical note with explicit provenance. */
export function formatFollowUpsForNote(items: FollowUpItem[]): string | null {
  const answered = items.filter((i) => i.answer && i.answer.trim())
  if (!answered.length) return null
  return [
    'FOLLOW-UP HISTORY (questions suggested by AI from the transcript; answers recorded by the doctor)',
    ...answered.map((i) => `- ${i.text}\n  ${i.answer!.trim()}`),
  ].join('\n')
}
