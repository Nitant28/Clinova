import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { CONSULTATION_FILTERS, ConsultationsView, type ConsultationFilter, type ConsultationsData } from './ConsultationsView'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

const STATUS_GROUPS: Record<Exclude<ConsultationFilter, 'all'>, string[]> = {
  open: ['CREATED', 'CONSENT_PENDING', 'CONSENT_GRANTED', 'RECORDING', 'PROCESSING', 'AI_REVIEW'],
  signoff: ['CLINICAL_ENTRY', 'DOCTOR_REVIEW'],
  completed: ['COMPLETED', 'completed'],
  attention: ['TRANSCRIPTION_FAILED', 'AI_PROCESSING_FAILED', 'RECORDING_FAILED', 'CONSENT_DECLINED'],
}

export default async function ConsultationsPage({ searchParams }: { searchParams: { status?: string; page?: string } }) {
  const filter = (CONSULTATION_FILTERS.some((f) => f.key === searchParams.status) ? searchParams.status : 'all') as ConsultationFilter
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1)
  const data: ConsultationsData = { rows: [], filter, page, pageSize: PAGE_SIZE, total: 0, error: null }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('consultations')
      .select('id, patient_id, status, chief_complaint, diagnosis_name, diagnosis_code, consultation_date, patients(full_name)', { count: 'exact' })
      .eq('clinic_id', ctx.clinicId)
      .order('consultation_date', { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)

    if (filter !== 'all') query = query.in('status', STATUS_GROUPS[filter])

    const { data: rows, count, error } = await query
    if (error) throw new Error('Could not fetch consultations')
    data.total = count ?? 0
    data.rows = (rows ?? []).map((c: Record<string, unknown>) => ({
      id: c.id as string,
      patient_id: c.patient_id as string,
      patient_name: ((c.patients as { full_name?: string } | null)?.full_name as string) || 'Unnamed patient',
      status: c.status as string,
      chief_complaint: (c.chief_complaint as string | null) ?? null,
      diagnosis_name: (c.diagnosis_name as string | null) ?? null,
      diagnosis_code: (c.diagnosis_code as string | null) ?? null,
      consultation_date: c.consultation_date as string,
    }))
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not fetch consultations'
  }

  return <ConsultationsView {...data} />
}
