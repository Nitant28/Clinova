import { HistorySchema } from '../schemas/types'

export interface DetectedSymptom {
  symptom_id: string
  evidence: string
  details: Record<string, string | null>
}

export function formatHistorySummary(
  schema: HistorySchema,
  verified: { symptom_id: string; details: Record<string, string | null> }[],
): { chiefComplaint: string; symptomsDescription: string } {
  const symptomMap = new Map(schema.chief_complaints.map((s) => [s.id, s]))
  const labels: string[] = []
  const lines: string[] = []

  for (const item of verified) {
    const symptom = symptomMap.get(item.symptom_id)
    if (!symptom) continue
    labels.push(symptom.label)
    const details = Object.entries(item.details)
      .filter(([, value]) => Boolean(value))
      .map(([key, value]) => {
        const field = symptom.details.find((f) => f.id === key)
        return `${field?.label ?? key}: ${value}`
      })
    lines.push(details.length ? `${symptom.label} (${details.join('; ')})` : symptom.label)
  }

  return {
    chiefComplaint: labels.join('; '),
    symptomsDescription: lines.join('. '),
  }
}

export function validate(raw: unknown, schema: HistorySchema): DetectedSymptom[] {
  if (typeof raw !== 'object' || raw === null) return []
  const { detected } = raw as { detected?: unknown }
  if (!Array.isArray(detected)) return []

  const symptomMap = new Map(schema.chief_complaints.map((s) => [s.id, s]))

  const result: DetectedSymptom[] = []
  for (const item of detected) {
    if (typeof item !== 'object' || item === null) continue
    const { symptom_id, evidence, details } = item as Record<string, unknown>
    if (typeof symptom_id !== 'string' || typeof evidence !== 'string') continue

    const symptom = symptomMap.get(symptom_id)
    if (!symptom) continue

    const validatedDetails: Record<string, string | null> = {}
    if (typeof details === 'object' && details !== null) {
      for (const field of symptom.details) {
        const val = (details as Record<string, unknown>)[field.id]
        if (field.type === 'multi_select') {
          const items: string[] = Array.isArray(val)
            ? (val as unknown[]).filter((v): v is string => typeof v === 'string')
            : typeof val === 'string'
            ? val.split(',').map((s) => s.trim()).filter(Boolean)
            : []
          const valid = items.filter((v) => field.options.includes(v))
          validatedDetails[field.id] = valid.length ? valid.join(', ') : null
        } else if (typeof val === 'string' && field.options.includes(val)) {
          validatedDetails[field.id] = val
        } else {
          validatedDetails[field.id] = null
        }
      }
    } else {
      for (const field of symptom.details) validatedDetails[field.id] = null
    }

    result.push({ symptom_id, evidence, details: validatedDetails })
  }
  return result
}
