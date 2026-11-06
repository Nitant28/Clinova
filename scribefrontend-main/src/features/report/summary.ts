/**
 * Consultant summary: a short narrative of the visit — who the patient is, what they came with, what was
 * found and decided, and the plan — saved with the report and shown in the patient's medical history.
 *
 * It is always derived from the report the doctor reviewed. A deterministic version is built locally (no AI,
 * never fails); when the report is complete and the patient consented to AI processing, an AI-polished
 * narrative replaces it if it passes grounding checks. A summary the doctor edits is never overwritten.
 * `basis` fingerprints the clinical content it was written from, so a stale summary is always detectable.
 * Client- and server-safe.
 */
import type { SopReport } from './sop'

export type SummarySource = 'ai' | 'template' | 'doctor'

export type ConsultantSummary = {
  text: string
  source: SummarySource
  /** Fingerprint of the report content the summary describes (see summaryBasis). */
  basis: string
  generated_at: string | null
  model?: string | null
}

export const MAX_SUMMARY_CHARS = 1200

/** Stable fingerprint of everything a summary may mention. The summary itself is excluded. */
export function summaryBasis(report: SopReport): string {
  const material = JSON.stringify([
    report.chief_complaints.map((x) => x.text),
    report.past_history.map((x) => x.text),
    report.examination.map((x) => x.text),
    report.diagnoses.map((d) => [d.name, d.code, d.status]),
    report.investigations.map((x) => x.text),
    report.procedures.map((x) => x.text),
    report.current_medications.map((m) => [m.text, m.status]),
    report.no_medication ? [] : report.prescriptions.map((p) => [p.name, p.dose, p.route, p.frequency, p.duration, p.instructions]),
    report.no_medication,
    report.advice.map((x) => x.text),
    report.follow_up?.text ?? null,
    report.red_flags.map((x) => x.text),
  ])
  // djb2 — tiny, deterministic, identical in the browser and on the server.
  let h = 5381
  for (let i = 0; i < material.length; i++) h = ((h << 5) + h + material.charCodeAt(i)) >>> 0
  return `v1-${h.toString(36)}-${material.length.toString(36)}`
}

/** The summary describes the report as it is now (or the doctor wrote it themselves). */
export function summaryIsCurrent(report: SopReport): boolean {
  const s = report.consultant_summary
  return Boolean(s && s.text.trim() && (s.source === 'doctor' || s.basis === summaryBasis(report)))
}

const trimEnd = (t: string) => t.replace(/[\s.;,]+$/, '')

function joinList(items: string[]): string {
  const xs = items.map(trimEnd).filter(Boolean)
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

function lowerFirst(t: string) {
  // Keep acronyms and drug brand capitalisation ("ENT", "HbA1c"); lower-case ordinary first words only.
  return /^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t
}

function subject(who: { ageLabel?: string | null; gender?: string | null }) {
  const g = (who.gender ?? '').toLowerCase()
  const noun = g === 'male' ? 'male patient' : g === 'female' ? 'female patient' : 'patient'
  const age = who.ageLabel?.replace(/\s*\(recorded\)\s*/i, '').trim()
  return age ? `A ${age} ${noun}` : `The ${noun}`
}

/** Deterministic summary straight from the report — used until (or instead of) the AI narrative. */
export function templateSummary(report: SopReport, who: { ageLabel?: string | null; gender?: string | null } = {}): string {
  const out: string[] = []
  const complaints = report.chief_complaints.map((c) => lowerFirst(c.text))
  out.push(complaints.length ? `${subject(who)} presented with ${joinList(complaints)}.` : `${subject(who)} was seen in the OPD.`)
  if (report.past_history.length) out.push(`Relevant history: ${joinList(report.past_history.map((x) => lowerFirst(x.text)))}.`)
  // "Ear: tympanic membrane bulging" (dropdown wording) reads as "ear – tympanic membrane bulging" in a sentence.
  const exam = report.examination.map((x) => x.text.replace(/^(ear|nose|throat|neck|tuning fork|oral cavity):\s*/i, (_m, region: string) => `${region.toLowerCase()} – `))
  if (exam.length) out.push(`On examination: ${joinList(exam)}.`)
  if (report.investigations.length) out.push(`Investigations: ${joinList(report.investigations.map((x) => x.text))}.`)
  if (report.procedures.length) out.push(`Procedure: ${joinList(report.procedures.map((x) => lowerFirst(x.text)))}.`)
  if (report.diagnoses.length) {
    out.push(`Diagnosis: ${joinList(report.diagnoses.map((d) => `${d.name} (${d.status === 'final' ? 'final' : 'provisional'})`))}.`)
  }
  if (report.no_medication) {
    out.push('No medicines were prescribed.')
  } else if (report.prescriptions.length) {
    const rx = report.prescriptions.map((p) =>
      [p.name, [p.dose, lowerFirst(p.frequency.trim()), p.duration ? `for ${p.duration}` : ''].filter((v) => v && v.trim()).join(' ')].filter(Boolean).join(' '),
    )
    out.push(`Treated with ${joinList(rx)}.`)
  }
  const stopped = report.current_medications.filter((m) => m.status === 'stopped').map((m) => m.text)
  const changed = report.current_medications.filter((m) => m.status === 'changed').map((m) => m.text)
  if (stopped.length) out.push(`Stopped: ${joinList(stopped)}.`)
  if (changed.length) out.push(`Changed: ${joinList(changed)}.`)
  if (report.advice.length) out.push(`Advised: ${joinList(report.advice.map((x) => lowerFirst(x.text)))}.`)
  if (report.follow_up) out.push(`Follow-up: ${trimEnd(lowerFirst(report.follow_up.text))}.`)
  if (report.red_flags.length) out.push('Warning signs needing urgent care were explained.')
  return cleanSummaryText(out.join(' '))
}

/** Plain text only: no markdown, no line breaks, bounded length. */
export function cleanSummaryText(raw: string): string {
  return raw
    .replace(/[*_#`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SUMMARY_CHARS)
}

export function buildTemplateSummary(report: SopReport, who: { ageLabel?: string | null; gender?: string | null } = {}, now = new Date()): ConsultantSummary {
  return { text: templateSummary(report, who), source: 'template', basis: summaryBasis(report), generated_at: now.toISOString(), model: null }
}

export function parseSummary(raw: unknown): ConsultantSummary | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const text = typeof r.text === 'string' ? cleanSummaryText(r.text) : ''
  if (!text) return null
  const source: SummarySource = r.source === 'ai' || r.source === 'doctor' ? r.source : 'template'
  return {
    text,
    source,
    basis: typeof r.basis === 'string' ? r.basis.slice(0, 60) : '',
    generated_at: typeof r.generated_at === 'string' ? r.generated_at.slice(0, 40) : null,
    model: typeof r.model === 'string' ? r.model.slice(0, 80) : null,
  }
}
