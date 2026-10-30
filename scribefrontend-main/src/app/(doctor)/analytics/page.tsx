import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { buildOpdReport, opdWindow, parseOpdPeriod, type OpdConsultationRow } from '@/features/analytics/opd-analytics'
import { AnalyticsView, type AnalyticsData } from './AnalyticsView'

export const dynamic = 'force-dynamic'

/** Upper bound per period; far above a 30-day OPD for one doctor. */
const ROW_LIMIT = 5000

export default async function AnalyticsPage({ searchParams }: { searchParams: { period?: string } }) {
  const period = parseOpdPeriod(searchParams.period)
  const data: AnalyticsData = { period, clinicName: null, report: null, limited: false, error: null }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()
    data.clinicName = ctx.clinicName ?? null

    const now = new Date()
    const window = opdWindow(period, now)

    // The doctor's own OPD: consultations they led at this clinic. Both periods load in one round-trip;
    // the previous period needs only the columns its comparison totals use.
    const [current, previous] = await Promise.all([
      supabase
        .from('consultations')
        .select('patient_id, status, consultation_date, diagnosis_name, diagnosis_code, chief_complaint, patients(created_at, erased_at)')
        .eq('clinic_id', ctx.clinicId)
        .eq('doctor_id', ctx.userId)
        .gte('consultation_date', window.start)
        .lt('consultation_date', window.end)
        .order('consultation_date', { ascending: false })
        .limit(ROW_LIMIT),
      supabase
        .from('consultations')
        .select('patient_id, status, consultation_date, patients(created_at, erased_at)')
        .eq('clinic_id', ctx.clinicId)
        .eq('doctor_id', ctx.userId)
        .gte('consultation_date', window.previousStart)
        .lt('consultation_date', window.start)
        .order('consultation_date', { ascending: false })
        .limit(ROW_LIMIT),
    ])
    if (current.error || previous.error) throw new Error('Could not load OPD analytics')

    const rows = [...(current.data ?? []), ...(previous.data ?? [])] as unknown as OpdConsultationRow[]
    data.limited = (current.data?.length ?? 0) >= ROW_LIMIT || (previous.data?.length ?? 0) >= ROW_LIMIT
    data.report = buildOpdReport({ period, rows, now })
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not load OPD analytics'
  }

  return <AnalyticsView {...data} />
}
