export interface VerifiedSymptom {
  symptom_id: string
  evidence: string
  details: Record<string, string | null>
}

export interface RegionSymptoms {
  region: string
  symptoms: VerifiedSymptom[]
}

export interface ImageInput {
  base64: string
  mimeType: string
}

export interface ConsultationContext {
  patientAge?: number | null
  patientGender?: string | null
}

export interface ConsultationBody {
  transcript?: string
  verifiedSymptoms?: RegionSymptoms[]
  images?: ImageInput[]
  context?: ConsultationContext
}

export function buildContextText(body: ConsultationBody): string {
  const lines: string[] = []

  const { context, transcript, verifiedSymptoms } = body

  if (context?.patientAge || context?.patientGender) {
    lines.push(`PATIENT: ${[context.patientAge ? `${context.patientAge}y` : null, context.patientGender].filter(Boolean).join(', ')}`)
  }

  if (transcript?.trim()) {
    lines.push(`\nCONSULTATION TRANSCRIPT:\n${transcript.trim()}`)
  }

  if (Array.isArray(verifiedSymptoms) && verifiedSymptoms.length > 0) {
    for (const item of verifiedSymptoms as any[]) {
      if (!item) continue
      if (Array.isArray(item.symptoms)) {
        if (item.symptoms.length === 0) continue
        const regionTitle = item.region ? `\nVERIFIED ${item.region.toUpperCase()} HISTORY:` : `\nVERIFIED SYMPTOMS / HISTORY:`
        lines.push(regionTitle)
        for (const s of item.symptoms) {
          if (!s) continue
          const name = s.label || s.symptom_id?.replace(/_/g, ' ') || 'Symptom'
          const details = s.details ? Object.entries(s.details).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ') : ''
          lines.push(`- ${name}${details ? ` (${details})` : ''}`)
          if (s.evidence) lines.push(`  Evidence: "${s.evidence}"`)
        }
      } else {
        const name = item.label || item.symptom_id?.replace(/_/g, ' ') || item.name || 'Symptom'
        const details = item.details ? Object.entries(item.details).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ') : ''
        lines.push(`- ${name}${details ? ` (${details})` : ''}`)
        if (item.evidence) lines.push(`  Evidence: "${item.evidence}"`)
      }
    }
  }

  return lines.join('\n')
}
