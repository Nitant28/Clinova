/**
 * Drafts the SOP report from the consultation transcript. The model only files what was actually said
 * under the right heading; every item must quote the transcript, and unquoted items are discarded.
 * Nothing here is final: the doctor reviews, edits and signs.
 */
import { normalizeForGrounding } from '@/features/questionnaire/services/extraction-prompt'
import { ROUTE_OPTIONS, type PrescriptionItem } from '@/features/medications/prescription'
import { emptyReport, type MedicationStatus, type ReportItem, type SopReport } from './sop'

export const REPORT_DRAFT_SYSTEM_PROMPT = `You file a doctor-patient OPD consultation transcript into a structured clinical report.
Rules:
- Use ONLY what is explicitly said in the transcript. Never infer, guess, or add medical knowledge.
- Every item must include "evidence": a short verbatim quote (5-120 characters) copied exactly from the transcript.
- Write each item as a short clinical phrase in English (e.g. "Cough for 5 days", "Known hypertensive").
- chief_complaints: the patient's presenting problems and their duration.
- past_history: previous illnesses, surgeries, chronic conditions, habits, and any allergy stated (write it as "Allergy: <substance>").
- examination: findings the doctor states while examining.
- diagnoses: only a diagnosis or impression the DOCTOR states. Use the doctor's words.
- investigations: tests the doctor reviewed or ordered.
- procedures: procedures performed during this visit.
- current_medications: medicines the patient was already taking before this visit, with status "continue", "changed" or "stopped" as the doctor says; default "continue".
- prescriptions: medicines the doctor prescribes now, with dose, frequency, route, duration and instructions only if said; otherwise empty strings.
- advice: lifestyle, diet or care advice the doctor gives.
- follow_up: when (date, day or timeframe) and with whom the doctor asks the patient to come back, or null.
- red_flags: warning signs the doctor tells the patient to watch for.
- Leave a section empty when nothing was said about it. Return JSON only.`

const item = {
  type: 'object',
  properties: { text: { type: 'string' }, evidence: { type: 'string' } },
  required: ['text', 'evidence'],
}
const list = { type: 'array', items: item }

export const REPORT_DRAFT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    chief_complaints: list,
    past_history: list,
    examination: list,
    diagnoses: list,
    investigations: list,
    procedures: list,
    current_medications: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, status: { type: 'string', enum: ['continue', 'changed', 'stopped'] }, evidence: { type: 'string' } },
        required: ['text', 'status', 'evidence'],
      },
    },
    prescriptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          dose: { type: 'string' },
          frequency: { type: 'string' },
          route: { type: 'string' },
          duration: { type: 'string' },
          instructions: { type: 'string' },
          evidence: { type: 'string' },
        },
        required: ['name', 'evidence'],
      },
    },
    advice: list,
    follow_up: { ...item, nullable: true },
    red_flags: list,
  },
  required: ['chief_complaints', 'diagnoses', 'prescriptions'],
}

export function buildReportDraftPrompt(transcript: string, intake: { complaint?: string | null; medications?: string | null; allergies?: string | null }) {
  const lines = ['Consultation transcript:', '"""', transcript, '"""']
  const context = [
    intake.complaint && `Patient check-in, "I am suffering from": ${intake.complaint}`,
    intake.medications && `Patient check-in, current medicines: ${intake.medications}`,
    intake.allergies && `Patient check-in, allergies: ${intake.allergies}`,
  ].filter(Boolean)
  if (context.length) {
    lines.push('', 'For context only (do not quote this as evidence; evidence must come from the transcript):', ...context)
  }
  return lines.join('\n')
}

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

function grounder(sourceText: string) {
  const haystack = normalizeForGrounding(sourceText)
  return (evidence: unknown) => {
    const quote = normalizeForGrounding(text(evidence, 400))
    return quote.length >= 3 && haystack.includes(quote)
  }
}

export type DraftResult = { report: SopReport; dropped: number }

/**
 * Validates the model output and keeps only items whose evidence is found in the transcript.
 * Check-in complaints and medicines that the conversation did not cover are added with source "intake".
 */
export function groundReportDraft(
  raw: unknown,
  transcript: string,
  intake: { complaints?: string[]; medications?: string[] } = {},
): DraftResult {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const grounded = grounder(transcript)
  const report = emptyReport()
  let dropped = 0

  const take = (key: string, max = 15): ReportItem[] => {
    const value = data[key]
    const rows = Array.isArray(value) ? value : []
    const out: ReportItem[] = []
    const seen = new Set<string>()
    for (const row of rows.slice(0, 30)) {
      const r = (row ?? {}) as Record<string, unknown>
      const t = text(r.text)
      if (!t || seen.has(t.toLowerCase())) continue
      if (!grounded(r.evidence)) {
        dropped += 1
        continue
      }
      seen.add(t.toLowerCase())
      out.push({ text: t, source: 'transcript', evidence: text(r.evidence, 160) })
      if (out.length >= max) break
    }
    return out
  }

  report.chief_complaints = take('chief_complaints')
  report.past_history = take('past_history')
  report.examination = take('examination')
  report.diagnoses = take('diagnoses', 3).map((d) => ({ name: d.text, code: null, status: 'provisional' as const, source: 'transcript' as const, evidence: d.evidence }))
  report.investigations = take('investigations')
  report.procedures = take('procedures')
  report.advice = take('advice')
  report.red_flags = take('red_flags')

  const followUp = data.follow_up as Record<string, unknown> | null | undefined
  if (followUp && text(followUp.text)) {
    if (grounded(followUp.evidence)) report.follow_up = { text: text(followUp.text), source: 'transcript', evidence: text(followUp.evidence, 160) }
    else dropped += 1
  }

  const meds = Array.isArray(data.current_medications) ? data.current_medications : []
  for (const row of meds.slice(0, 20)) {
    const r = (row ?? {}) as Record<string, unknown>
    const t = text(r.text)
    if (!t) continue
    if (!grounded(r.evidence)) {
      dropped += 1
      continue
    }
    const status: MedicationStatus = r.status === 'changed' || r.status === 'stopped' ? r.status : 'continue'
    report.current_medications.push({ text: t, status, source: 'transcript', evidence: text(r.evidence, 160) })
  }

  const rx = Array.isArray(data.prescriptions) ? data.prescriptions : []
  for (const row of rx.slice(0, 15)) {
    const r = (row ?? {}) as Record<string, unknown>
    const name = text(r.name, 120)
    if (!name) continue
    if (!grounded(r.evidence)) {
      dropped += 1
      continue
    }
    const route = text(r.route, 40)
    const rxItem: PrescriptionItem = {
      id: globalThis.crypto.randomUUID(),
      name,
      composition: null,
      manufacturer: null,
      catalogue: 'free_text',
      dose: text(r.dose, 80),
      route: ROUTE_OPTIONS.find((o) => o.toLowerCase() === route.toLowerCase()) ?? (route ? 'Other' : ''),
      frequency: text(r.frequency, 80),
      duration: text(r.duration, 80),
      instructions: text(r.instructions, 200),
      // Spoken by the doctor during the visit; the doctor still confirms every field before signing.
      dose_source: 'clinician',
    }
    report.prescriptions.push(rxItem)
  }

  // What the patient told us at check-in stays in the report even if it was not repeated aloud.
  const known = (xs: { text: string }[], value: string) => xs.some((x) => normalizeForGrounding(x.text).includes(normalizeForGrounding(value)))
  for (const c of intake.complaints ?? []) {
    if (c.trim() && !known(report.chief_complaints, c)) report.chief_complaints.push({ text: c.trim(), source: 'intake', evidence: null })
  }
  for (const m of intake.medications ?? []) {
    if (m.trim() && !known(report.current_medications, m)) report.current_medications.push({ text: m.trim(), status: 'continue', source: 'intake', evidence: null })
  }

  return { report, dropped }
}

/** Splits free-text check-in answers ("Cough, Fever; ear pain") into items. */
export function splitIntakeList(value: string | null | undefined): string[] {
  if (!value?.trim()) return []
  const parts = value.split(/[,;\n]+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 1)
  return Array.from(new Set(parts.map((p) => p.slice(0, 120))))
}

/** Report seeded from the check-in only (no recording, or AI not consented). */
export function reportFromIntake(intake: { complaint?: string | null; medications?: string | null }): SopReport {
  const report = emptyReport()
  report.chief_complaints = splitIntakeList(intake.complaint).map((t) => ({ text: t, source: 'intake' as const, evidence: null }))
  report.current_medications = splitIntakeList(intake.medications).map((t) => ({ text: t, status: 'continue' as const, source: 'intake' as const, evidence: null }))
  return report
}
