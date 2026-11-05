import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { newPrescriptionItem } from '@/features/medications/prescription'
import { checkMedicationSafety, drugsForCheck, type SafetyAlert } from '@/features/medications/safety/engine'
import { catalogueResolver } from '@/features/medications/safety/resolve'

export const runtime = 'nodejs'

export type DrugInteraction = {
  severity: 'minor' | 'moderate' | 'major' | 'unknown'
  description: string
  drugs: string[]
  pair?: string[]
}

export type DrugInteractionResult = {
  interactions: DrugInteraction[]
  warning?: string | null
  warnings?: string[]
}

const SEVERITY: Record<SafetyAlert['severity'], DrugInteraction['severity']> = { HIGH: 'major', MEDIUM: 'moderate', LOW: 'minor' }

const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().slice(0, 200)).slice(0, 30) : [])

/**
 * POST /api/safety/drug-interactions { medications, existingMedications?, allergies? } — kept for API
 * compatibility. It runs the same prescription-safety engine as the consultation report (one source of
 * truth); the report itself uses /api/consultations/:id/medication-safety, which also applies age,
 * pregnancy, conditions and FDA labels.
 */
export async function POST(req: Request) {
  // Patient allergies are sent here, so only authenticated clinic members may call it.
  try {
    await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const prescriptions = names(body.medications).map((name) => newPrescriptionItem({ name, catalogue: 'free_text' }))
    const existing = names(body.existingMedications).map((text) => ({ text, status: 'continue' }))
    const drugs = drugsForCheck(prescriptions, existing, await catalogueResolver())
    const label = (key: string) => drugs.find((d) => d.key === key)?.label ?? key
    const alerts = checkMedicationSafety(drugs, {
      ageYears: null,
      allergyText: names(body.allergies).join('; '),
      pregnant: false,
      conditionsText: '',
    })

    const interactions: DrugInteraction[] = alerts.map((a) => ({
      severity: SEVERITY[a.severity],
      description: `${a.title}: ${a.risk} ${a.action}`,
      drugs: a.drugs.map(label),
      pair: a.drugs.map(label),
    }))
    const warning = interactions.length ? 'Potential interaction detected. Review before finalizing.' : null
    return NextResponse.json({ interactions, warning, warnings: warning ? [warning, ...interactions.map((i) => i.description)] : [] })
  } catch {
    return NextResponse.json({ error: 'Could not check interactions' }, { status: 500 })
  }
}
