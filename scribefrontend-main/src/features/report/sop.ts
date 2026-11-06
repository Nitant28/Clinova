/**
 * Structured OPD consultation report (SOP). Drafted from the recording, completed by the doctor with
 * dropdowns, and signed only when every required section is filled. Client- and server-safe.
 */
import { formatPrescriptionsForNote, incompletePrescriptions, parsePrescriptions, type PrescriptionItem } from '@/features/medications/prescription'
import type { SafetyOverride } from '@/features/medications/safety/engine'
import { parseSummary, type ConsultantSummary } from './summary'

export type ItemSource = 'transcript' | 'intake' | 'doctor'

export type ReportItem = { text: string; source: ItemSource; evidence?: string | null }
export type ReportDiagnosis = { name: string; code: string | null; status: 'provisional' | 'final'; source: ItemSource; evidence?: string | null }
export type MedicationStatus = 'continue' | 'changed' | 'stopped'
export type ReconciledMedication = { text: string; status: MedicationStatus; source: ItemSource; evidence?: string | null }

export type SopReport = {
  version: 1
  chief_complaints: ReportItem[]
  past_history: ReportItem[]
  examination: ReportItem[]
  diagnoses: ReportDiagnosis[]
  investigations: ReportItem[]
  procedures: ReportItem[]
  current_medications: ReconciledMedication[]
  prescriptions: PrescriptionItem[]
  /** The doctor confirmed that nothing is prescribed at this visit. */
  no_medication: boolean
  advice: ReportItem[]
  follow_up: ReportItem | null
  red_flags: ReportItem[]
  draft: { status: 'none' | 'ai' | 'failed'; model?: string | null; at?: string | null }
  /**
   * Who signed, snapshotted by the server at signing so the record never depends on reading another
   * doctor's profile later (RLS) and keeps the registration number valid at the time. Null until signed.
   */
  signature?: { doctor_name: string; registration_number: string | null } | null
  /** Doctor's justification for prescribing despite a HIGH medication-safety alert (required to sign). */
  safety_overrides: SafetyOverride[]
  /** Medication-safety result at signing, stamped by the server (reference version + alerts shown). */
  safety_check?: { version: string; checked_at: string; alerts: Array<{ id: string; severity: string; title: string }> } | null
  /** Overall narrative of the visit for the patient's medical history (see ./summary). */
  consultant_summary?: ConsultantSummary | null
}

export function emptyReport(): SopReport {
  return {
    version: 1,
    chief_complaints: [],
    past_history: [],
    examination: [],
    diagnoses: [],
    investigations: [],
    procedures: [],
    current_medications: [],
    prescriptions: [],
    no_medication: false,
    advice: [],
    follow_up: null,
    red_flags: [],
    draft: { status: 'none' },
    signature: null,
    safety_overrides: [],
    safety_check: null,
    consultant_summary: null,
  }
}

// ---------- Dropdown options (the doctor completes missing sections from these lists) ----------

export const PAST_HISTORY_OPTIONS = [
  'No significant past history',
  'Diabetes mellitus',
  'Hypertension',
  'Bronchial asthma',
  'Thyroid disorder',
  'Allergic rhinitis',
  'Chronic sinusitis',
  'Recurrent tonsillitis',
  'Previous ear surgery',
  'Previous nasal surgery',
  'Previous tonsillectomy',
  'Tuberculosis (treated)',
  'Heart disease',
  'Kidney disease',
  'GERD / acid reflux',
  'Smoker',
  'Alcohol use',
  'Pregnancy',
]

export const EXAMINATION_OPTIONS = [
  'Ear: tympanic membrane intact, normal',
  'Ear: tympanic membrane congested',
  'Ear: tympanic membrane bulging',
  'Ear: central perforation',
  'Ear: wax in external canal',
  'Ear: discharge in external canal',
  'Ear: external canal oedema',
  'Nose: deviated nasal septum',
  'Nose: inferior turbinate hypertrophy',
  'Nose: nasal polyps',
  'Nose: mucopurulent discharge',
  'Throat: tonsils enlarged',
  'Throat: tonsils congested',
  'Throat: posterior pharyngeal wall congested',
  'Throat: oral cavity normal',
  'Neck: no lymphadenopathy',
  'Neck: tender cervical lymph nodes',
  'Tuning fork: Rinne negative',
  'Vitals stable',
]

export const INVESTIGATION_OPTIONS = [
  'Pure tone audiometry',
  'Impedance audiometry (tympanometry)',
  'Diagnostic nasal endoscopy',
  'Video laryngoscopy',
  'X-ray PNS (Waters view)',
  'CT scan PNS',
  'HRCT temporal bone',
  'MRI brain / IAM',
  'Complete blood count',
  'Blood sugar (fasting / random)',
  'Thyroid profile',
  'Throat swab culture',
  'Ear swab culture & sensitivity',
  'Allergy panel',
]

export const PROCEDURE_OPTIONS = [
  'Ear wax removal',
  'Aural toilet / suction clearance',
  'Ear syringing',
  'Ear pack insertion',
  'Foreign body removal',
  'Nasal packing',
  'Nebulization',
  'Incision and drainage',
  'Wound dressing',
  'Injection given',
]

export const ADVICE_OPTIONS = [
  'Keep the ear dry; no water entry',
  'Do not insert anything in the ear',
  'Steam inhalation twice daily',
  'Warm saline gargles three times daily',
  'Saline nasal rinse',
  'Voice rest',
  'Avoid cold drinks and ice cream',
  'Plenty of oral fluids',
  'Soft, bland diet',
  'Avoid spicy and oily food',
  'Complete the full antibiotic course',
  'Avoid dust and known allergens',
  'Stop smoking',
]

export const FOLLOW_UP_OPTIONS = [
  'Review after 3 days',
  'Review after 5 days',
  'Review after 1 week',
  'Review after 2 weeks',
  'Review after 1 month',
  'Review with investigation reports',
  'Review after completing the medicines',
  'Only if symptoms persist (SOS)',
  'No follow-up needed',
]

/** "Follow up with": the treating clinic is offered first by the editor, then these. */
export const FOLLOW_UP_SPECIALTIES = [
  'Audiology',
  'Speech & swallow therapy',
  'General medicine',
  'Paediatrics',
  'Pulmonology',
  'Neurology',
  'Ophthalmology',
  'Dental',
  'Emergency department',
]

export const RED_FLAG_OPTIONS = [
  'Go to the nearest emergency if you have difficulty breathing',
  'Seek care urgently for high fever not settling with medicines',
  'Seek care urgently for severe ear pain or swelling behind the ear',
  'Seek care urgently for facial weakness or drooping',
  'Seek care urgently for severe headache, vomiting or confusion',
  'Seek care urgently if unable to swallow saliva or liquids',
  'Seek care urgently for nose bleeding that does not stop in 15 minutes',
  'Seek care urgently for sudden loss of hearing or severe dizziness',
]

// ---------- Parsing (stored JSON → safe structure) ----------

const SOURCES: ItemSource[] = ['transcript', 'intake', 'doctor']
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const source = (v: unknown): ItemSource => (SOURCES.includes(v as ItemSource) ? (v as ItemSource) : 'doctor')

function items(v: unknown, max = 30): ReportItem[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: ReportItem[] = []
  for (const raw of v.slice(0, max)) {
    const r = raw as Record<string, unknown> | null
    const text = str(typeof raw === 'string' ? raw : r?.text)
    if (!text || seen.has(text.toLowerCase())) continue
    seen.add(text.toLowerCase())
    out.push({ text, source: source(r?.source), evidence: str(r?.evidence, 300) || null })
  }
  return out
}

export function parseReport(raw: unknown): SopReport {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const base = emptyReport()
  const diagnoses: ReportDiagnosis[] = Array.isArray(r.diagnoses)
    ? (r.diagnoses as Record<string, unknown>[])
        .slice(0, 5)
        .map((d) => ({
          name: str(d?.name, 300),
          code: str(d?.code, 12) || null,
          status: d?.status === 'final' ? ('final' as const) : ('provisional' as const),
          source: source(d?.source),
          evidence: str(d?.evidence, 300) || null,
        }))
        .filter((d) => d.name)
    : []
  const meds: ReconciledMedication[] = Array.isArray(r.current_medications)
    ? (r.current_medications as Record<string, unknown>[])
        .slice(0, 30)
        .map((m) => ({
          text: str(m?.text, 200),
          status: (['continue', 'changed', 'stopped'] as const).includes(m?.status as MedicationStatus) ? (m.status as MedicationStatus) : ('continue' as const),
          source: source(m?.source),
          evidence: str(m?.evidence, 300) || null,
        }))
        .filter((m) => m.text)
    : []
  const followUp = items(r.follow_up ? [r.follow_up] : [], 1)[0] ?? null
  const draftRaw = (r.draft && typeof r.draft === 'object' ? r.draft : {}) as Record<string, unknown>
  const sig = (r.signature && typeof r.signature === 'object' ? r.signature : null) as Record<string, unknown> | null
  const signerName = sig ? str(sig.doctor_name, 120) : ''
  return {
    ...base,
    chief_complaints: items(r.chief_complaints),
    past_history: items(r.past_history),
    examination: items(r.examination),
    diagnoses,
    investigations: items(r.investigations),
    procedures: items(r.procedures),
    current_medications: meds,
    prescriptions: parsePrescriptions(JSON.stringify(Array.isArray(r.prescriptions) ? r.prescriptions : [])),
    no_medication: r.no_medication === true,
    advice: items(r.advice),
    follow_up: followUp,
    red_flags: items(r.red_flags),
    draft: {
      status: draftRaw.status === 'ai' || draftRaw.status === 'failed' ? (draftRaw.status as 'ai' | 'failed') : 'none',
      model: str(draftRaw.model, 80) || null,
      at: str(draftRaw.at, 40) || null,
    },
    signature: signerName ? { doctor_name: signerName, registration_number: str(sig?.registration_number, 40) || null } : null,
    safety_overrides: Array.isArray(r.safety_overrides)
      ? (r.safety_overrides as Record<string, unknown>[])
          .slice(0, 30)
          .map((o) => ({ alert_id: str(o?.alert_id, 400), title: str(o?.title, 200), reason: str(o?.reason, 400) }))
          .filter((o) => o.alert_id && o.reason)
      : [],
    safety_check: parseSafetyCheck(r.safety_check),
    consultant_summary: parseSummary(r.consultant_summary),
  }
}

// ---------- Completeness (sign-off gate) ----------

function parseSafetyCheck(raw: unknown): SopReport['safety_check'] {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const version = str(r.version, 40)
  if (!version) return null
  return {
    version,
    checked_at: str(r.checked_at, 40),
    alerts: Array.isArray(r.alerts)
      ? (r.alerts as Record<string, unknown>[]).slice(0, 50).map((a) => ({ id: str(a?.id, 400), severity: str(a?.severity, 10), title: str(a?.title, 200) }))
      : [],
  }
}

export type RequiredSection = 'chief_complaints' | 'diagnoses' | 'prescriptions' | 'follow_up' | 'safety'

export const REQUIRED_LABELS: Record<RequiredSection, string> = {
  chief_complaints: 'Chief complaint',
  diagnoses: 'Diagnosis',
  prescriptions: 'Prescription (or "No medicines prescribed")',
  follow_up: 'Follow-up plan',
  safety: 'High-risk medicine alerts changed or justified',
}

/**
 * Required sections still missing. Empty = the report can be signed. The doctor's registration number is
 * not part of this: it is recorded by the administrator at onboarding and added to the report at signing.
 */
export function missingRequired(report: SopReport, unresolvedHighAlerts = 0): RequiredSection[] {
  const missing: RequiredSection[] = []
  if (!report.chief_complaints.length) missing.push('chief_complaints')
  if (!report.diagnoses.length) missing.push('diagnoses')
  const rxOk = report.no_medication ? report.prescriptions.length === 0 : report.prescriptions.length > 0 && incompletePrescriptions(report.prescriptions).length === 0
  if (!rxOk) missing.push('prescriptions')
  if (!report.follow_up) missing.push('follow_up')
  if (unresolvedHighAlerts > 0) missing.push('safety')
  return missing
}

// ---------- Plain-text report (stored as note_text; used for lists, email/WhatsApp and legacy readers) ----------

/** ICD-10 codes are stored without the dot (H6690); printed with it (H66.90). */
export function formatIcd10(code: string) {
  return code.length > 3 ? `${code.slice(0, 3)}.${code.slice(3)}` : code
}

const STATUS_LABEL: Record<MedicationStatus, string> = { continue: 'continue', changed: 'CHANGED', stopped: 'STOPPED' }

export function reportToText(
  report: SopReport,
  meta: { patientName: string; patientAge?: string | null; gender?: string | null; patientId?: string | null; clinicName: string; doctorName: string; registrationNumber?: string | null; date: string },
): string {
  const list = (xs: ReportItem[]) => (xs.length ? xs.map((x) => `- ${x.text}`).join('\n') : '- Not recorded')
  const lines: string[] = [
    'OPD CONSULTATION REPORT',
    `${meta.clinicName} · ${meta.date}`,
    `Patient: ${meta.patientName}${meta.patientAge ? ` · ${meta.patientAge}` : ''}${meta.gender ? ` · ${meta.gender}` : ''}${meta.patientId ? ` · ID ${meta.patientId}` : ''}`,
    `Consultant: Dr. ${meta.doctorName.replace(/^Dr\.?\s*/i, '')}`,
    ...(report.consultant_summary?.text ? ['', 'CONSULTANT SUMMARY', report.consultant_summary.text] : []),
    '',
    'CHIEF COMPLAINT',
    list(report.chief_complaints),
  ]
  if (report.past_history.length) lines.push('', 'PAST HISTORY', list(report.past_history))
  if (report.examination.length) lines.push('', 'PHYSICAL EXAMINATION', list(report.examination))
  lines.push(
    '',
    'DIAGNOSIS',
    report.diagnoses.length
      ? report.diagnoses.map((d) => `- ${d.name}${d.code ? ` (ICD-10 ${formatIcd10(d.code)})` : ''} — ${d.status === 'final' ? 'final' : 'provisional'}`).join('\n')
      : '- Not recorded',
  )
  if (report.investigations.length) lines.push('', 'INVESTIGATIONS', list(report.investigations))
  if (report.procedures.length) lines.push('', 'PROCEDURES PERFORMED', list(report.procedures))
  if (report.current_medications.length) {
    lines.push('', 'CURRENT MEDICATIONS (RECONCILED)', report.current_medications.map((m) => `- ${m.text} — ${STATUS_LABEL[m.status]}`).join('\n'))
  }
  lines.push('', 'PRESCRIPTION', report.no_medication ? '- No medicines prescribed' : formatPrescriptionsForNote(report.prescriptions) || '- Not recorded')
  for (const o of report.safety_overrides) lines.push(`  Safety alert acknowledged: ${o.title} — reason: ${o.reason}`)
  if (report.advice.length) lines.push('', 'ADVICE', list(report.advice))
  lines.push('', 'FOLLOW-UP', `- ${report.follow_up?.text ?? 'Not recorded'}`)
  if (report.red_flags.length) lines.push('', 'WHEN TO SEEK URGENT CARE', list(report.red_flags))
  lines.push('', `Dr. ${meta.doctorName.replace(/^Dr\.?\s*/i, '')}${meta.registrationNumber ? ` · Reg. No. ${meta.registrationNumber}` : ''}`)
  return lines.join('\n')
}

/** Columns kept in sync with the report so lists, analytics and older readers keep working. */
export function reportColumns(report: SopReport) {
  const primary = report.diagnoses[0]
  return {
    report,
    chief_complaint: report.chief_complaints.map((c) => c.text).join('; ').slice(0, 2000) || null,
    history_text: report.past_history.map((c) => c.text).join('\n') || null,
    examination_text: report.examination.map((c) => c.text).join('\n') || null,
    diagnosis_name: primary?.name ?? null,
    diagnosis_code: primary?.code ?? null,
    diagnosis_status: primary ? (primary.status === 'final' ? 'confirmed' : 'working') : null,
    diagnosis_source: primary?.code ? 'icd10cm_2022' : null,
    current_medications: JSON.stringify(report.no_medication ? [] : report.prescriptions),
    // The medical-history list and older readers use these columns.
    ai_summary: report.consultant_summary?.text ?? null,
    summary_provider: report.consultant_summary?.source ?? null,
  }
}

/**
 * Applies a fresh AI draft without losing the doctor's work: items the doctor added stay, check-in items
 * stay unless the conversation covered them, and earlier conversation-sourced items are replaced.
 */
export function mergeDraft(current: SopReport, draft: SopReport): SopReport {
  const keep = <T extends { source: ItemSource }>(xs: T[]) => xs.filter((x) => x.source !== 'transcript')
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const mergeList = <T extends { source: ItemSource; text: string }>(mine: T[], ai: T[]) => {
    const out = [...ai]
    for (const x of keep(mine)) {
      const n = norm(x.text)
      // A check-in item the conversation already covers ("Ear pain" vs "Left ear pain for 3 days") is not repeated;
      // anything the doctor added is always kept.
      const covered = x.source === 'intake' ? ai.some((y) => norm(y.text).includes(n)) : false
      if (!covered && !out.some((y) => norm(y.text) === n)) out.push(x)
    }
    return out
  }
  const diagnoses = [...draft.diagnoses]
  for (const d of keep(current.diagnoses)) if (!diagnoses.some((x) => x.name.toLowerCase() === d.name.toLowerCase())) diagnoses.unshift(d)
  const prescriptions = [...current.prescriptions]
  for (const p of draft.prescriptions) if (!prescriptions.some((x) => x.name.toLowerCase() === p.name.toLowerCase())) prescriptions.push(p)
  const followUp = current.follow_up && current.follow_up.source !== 'transcript' ? current.follow_up : draft.follow_up ?? current.follow_up
  return {
    ...current,
    chief_complaints: mergeList(current.chief_complaints, draft.chief_complaints),
    past_history: mergeList(current.past_history, draft.past_history),
    examination: mergeList(current.examination, draft.examination),
    diagnoses,
    investigations: mergeList(current.investigations, draft.investigations),
    procedures: mergeList(current.procedures, draft.procedures),
    current_medications: mergeList(current.current_medications, draft.current_medications),
    prescriptions,
    no_medication: prescriptions.length ? false : current.no_medication,
    advice: mergeList(current.advice, draft.advice),
    follow_up: followUp,
    red_flags: mergeList(current.red_flags, draft.red_flags),
    draft: draft.draft,
  }
}

/** Report for consultations signed before the SOP format existed, built from the stored columns. */
export function legacyReport(c: {
  chief_complaint?: string | null
  history_text?: string | null
  examination_text?: string | null
  diagnosis_name?: string | null
  diagnosis_code?: string | null
  diagnosis_status?: string | null
  current_medications?: string | null
  ai_summary?: string | null
}): SopReport {
  const report = emptyReport()
  const lines = (v?: string | null): ReportItem[] =>
    (v ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 30).map((text) => ({ text, source: 'doctor' as const, evidence: null }))
  report.chief_complaints = lines(c.chief_complaint)
  report.past_history = lines(c.history_text)
  report.examination = lines(c.examination_text)
  if (c.diagnosis_name) {
    report.diagnoses = [{ name: c.diagnosis_name, code: c.diagnosis_code ?? null, status: c.diagnosis_status === 'confirmed' ? 'final' : 'provisional', source: 'doctor', evidence: null }]
  }
  report.prescriptions = parsePrescriptions(c.current_medications)
  report.no_medication = report.prescriptions.length === 0
  if (c.ai_summary?.trim()) report.consultant_summary = { text: c.ai_summary.trim(), source: 'ai', basis: '', generated_at: null, model: null }
  return report
}
