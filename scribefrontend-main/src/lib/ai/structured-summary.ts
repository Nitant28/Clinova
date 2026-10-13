import type { ClinicalSummaryInput, ClinicalSummaryResult } from '@/lib/ai/contracts'

function line(label: string, value?: string | null) {
  const text = value?.trim()
  return text ? `${label}: ${text}` : null
}

export function buildStructuredVisitSummary(input: ClinicalSummaryInput): ClinicalSummaryResult {
  const complaints = (input.verified ?? [])
    .map((item) => {
      const details = Object.entries(item.details)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key.replace(/_/g, ' ')}: ${value}`)
        .join('; ')
      return details ? `${item.symptom_id.replace(/_/g, ' ')} (${details})` : item.symptom_id.replace(/_/g, ' ')
    })
    .filter(Boolean)

  const visitReport = [
    'VISIT REPORT',
    line('Patient', input.patientName),
    line('Region', input.region),
    complaints.length ? `Presenting problems: ${complaints.join('; ')}` : null,
    line('Diagnosis', input.diagnosis),
    input.examination?.trim() ? `Examination:\n${input.examination.trim()}` : null,
    input.medications?.trim() ? `Plan / medications:\n${input.medications.trim()}` : null,
    input.note?.trim() && !input.note.includes('ENT CONSULTATION NOTE') ? `Note:\n${input.note.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n')

  const professionalBrief = [
    'DOCTOR BRIEF (structured from this visit)',
    line('Working diagnosis', input.diagnosis),
    complaints.length ? `History highlights: ${complaints.join('; ')}` : 'History highlights: as documented in the note.',
    input.examination?.trim() ? `Exam: ${input.examination.trim()}` : 'Exam: not separately recorded.',
    input.medications?.trim() ? `Treatment recorded: ${input.medications.trim()}` : 'No medications recorded this visit.',
    'Use this as a chart reminder on revisit. Confirm against the full note before changing therapy.',
  ].join('\n')

  return {
    visitReport,
    professionalBrief,
    provider: 'structured',
    model: 'visit-fields',
  }
}
