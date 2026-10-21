import { buildHistoryNote, type VerifiedSymptom } from '@/features/summaries/services/note-generation'

type NoteInput = {
  doctorName?: string
  patientName?: string
  patientAge?: string | null
  region?: string
  /** Patient's own words from the intake form — labelled as patient-reported. */
  intakeComplaint?: string | null
  verified?: VerifiedSymptom[]
  /** Pre-formatted doctor-answered follow-up questions (see formatFollowUpsForNote). */
  followUps?: string | null
  examination?: string
  diagnosis?: string
  diagnosisStatus?: 'working' | 'confirmed' | null
  medications?: string
}

/**
 * Deterministic draft from the clinician-confirmed fields only. Each section states its provenance;
 * sections with no data say so instead of being filled in.
 */
export function generateNoteText(input: NoteInput): string {
  const lines: string[] = []
  lines.push('ENT CONSULTATION NOTE')
  if (input.doctorName) lines.push(`Clinician: ${input.doctorName}`)
  if (input.patientName) lines.push(`Patient: ${input.patientName}${input.patientAge ? ` (${input.patientAge})` : ''}`)
  lines.push('')
  if (input.intakeComplaint?.trim()) {
    lines.push('PATIENT-REPORTED (intake form)')
    lines.push(input.intakeComplaint.trim())
    lines.push('')
  }
  if (input.region) {
    lines.push(buildHistoryNote(input.region, input.verified ?? []))
  }
  if (input.followUps?.trim()) {
    lines.push(input.followUps.trim())
    lines.push('')
  }
  lines.push('EXAMINATION')
  lines.push(input.examination?.trim() || 'Not documented.')
  lines.push('')
  if (input.diagnosis) {
    lines.push(input.diagnosisStatus === 'confirmed' ? 'DIAGNOSIS (confirmed)' : 'DIAGNOSIS (working)')
    lines.push(input.diagnosis)
    lines.push('')
  }
  lines.push('MEDICATIONS')
  lines.push(input.medications?.trim() || 'None prescribed.')
  lines.push('')
  lines.push('Draft generated from clinician-confirmed entries. Review and edit before signing.')
  return lines.join('\n')
}
