import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'

export interface VerifiedSymptom {
  symptom_id: string
  details: Record<string, string | null>
}

export function buildHistoryNote(region: string, verified: VerifiedSymptom[]): string {
  const schema = HISTORY_SCHEMAS[region]
  const regionLabel = region.toUpperCase()
  const divider = '─'.repeat(44)

  const lines: string[] = []
  lines.push(`${divider}`)
  lines.push(`CHIEF COMPLAINTS — ${regionLabel}`)
  lines.push(`${divider}`)
  lines.push('')

  if (verified.length === 0) {
    lines.push('No complaints recorded.')
    lines.push('')
    return lines.join('\n')
  }

  const symptomMap = new Map(schema.chief_complaints.map((s) => [s.id, s]))

  verified.forEach((v, index) => {
    const symptom = symptomMap.get(v.symptom_id)
    if (!symptom) return

    lines.push(`${index + 1}. ${symptom.label}`)

    const fieldLabelMap = new Map(symptom.details.map((f) => [f.id, f.label]))
    const presentDetails = Object.entries(v.details).filter(([, val]) => val !== null)

    if (presentDetails.length > 0) {
      const maxLen = Math.max(...presentDetails.map(([key]) => (fieldLabelMap.get(key) ?? key).length))
      for (const [key, val] of presentDetails) {
        const label = fieldLabelMap.get(key) ?? key
        const padded = label.padEnd(maxLen)
        lines.push(`   ${padded} : ${val}`)
      }
    }

    lines.push('')
  })

  return lines.join('\n')
}
