import { buildHistoryNote, type VerifiedSymptom } from '@/features/summaries/services/note-generation'

type NoteInput = {
  doctorName?: string
  patientName?: string
  region?: string
  verified?: VerifiedSymptom[]
  examination?: string
  diagnosis?: string
  medications?: string
}

export function generateNoteText(input: NoteInput): string {
  const lines: string[] = []
  lines.push('ENT CONSULTATION NOTE')
  if (input.doctorName) lines.push(`Clinician: ${input.doctorName}`)
  if (input.patientName) lines.push(`Patient: ${input.patientName}`)
  lines.push('')
  if (input.region) {
    lines.push(buildHistoryNote(input.region, input.verified ?? []))
  }
  if (input.examination) {
    lines.push('EXAMINATION')
    lines.push(input.examination)
    lines.push('')
  }
  if (input.diagnosis) {
    lines.push('DIAGNOSIS')
    lines.push(input.diagnosis)
    lines.push('')
  }
  if (input.medications) {
    lines.push('MEDICATIONS')
    lines.push(input.medications)
    lines.push('')
  }
  lines.push('Recorded by ENT Scribe')
  return lines.join('\n')
}
