import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'
import { ageFromDob } from '@/lib/clinical/age'
import { calculateDose, findRuleForComposition } from '@/features/medications/dosing/engine'
import { loadApprovedDosingRules } from '@/features/medications/dosing/rules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST { patientId, composition, weightKg? }
 * Returns a dose SUGGESTION from an approved rule, or an explicit reason none can be given.
 * Age is derived server-side from the patient's stored date of birth, never taken from the browser.
 */
export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json().catch(() => ({}))
    const patientId = typeof body.patientId === 'string' ? body.patientId : ''
    const composition = typeof body.composition === 'string' ? body.composition.slice(0, 300) : ''
    if (!patientId || !composition) {
      return NextResponse.json({ error: 'patientId and composition are required' }, { status: 400 })
    }
    const patient = await verifyPatientAccess(ctx.clinicId, patientId)

    const { rules } = await loadApprovedDosingRules()
    const rule = findRuleForComposition(rules, composition)
    if (!rule) {
      return NextResponse.json({
        status: 'no_rule',
        reason: 'No clinically approved dosing rule exists for this product. Enter the dose manually.',
        approvedRuleCount: rules.length,
      })
    }

    const weightKg = typeof body.weightKg === 'number' ? body.weightKg : body.weightKg ? Number(body.weightKg) : null
    const age = ageFromDob(patient.date_of_birth)
    const suggestion = calculateDose(rule, {
      weightKg: Number.isFinite(weightKg) ? weightKg : null,
      ageMonths: age ? age.years * 12 + age.months : null,
    })
    return NextResponse.json(suggestion)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not calculate dose'
    const status = message.startsWith('Unauthorized') ? 401 : message.startsWith('Forbidden') ? 403 : 500
    return NextResponse.json({ error: status === 500 ? 'Could not calculate dose' : message }, { status })
  }
}
