import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { formatQueueToken } from '@/lib/db/intake'
import { formatPatientAge } from '@/lib/clinical/age'
import { DashboardView, type DashboardData, type QueueRow, type RecentRow } from './DashboardView'

export const dynamic = 'force-dynamic'

const OPEN_STATES = ['CREATED', 'CONSENT_PENDING', 'CONSENT_GRANTED', 'RECORDING', 'PROCESSING', 'AI_REVIEW', 'DOCTOR_REVIEW', 'CLINICAL_ENTRY', 'TRANSCRIPTION_FAILED', 'AI_PROCESSING_FAILED', 'RECORDING_FAILED']

export default async function DoctorDashboardPage() {
  const data: DashboardData = {
    doctorName: null,
    clinicName: null,
    stats: { totalPatients: 0, today: 0, week: 0, pending: 0 },
    queue: [],
    recent: [],
    error: null,
    now: new Date().toISOString(),
  }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayIso = today.toISOString()
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    const [
      { count: pCount },
      { count: weekCount },
      { count: pendingCount },
      { data: consultations },
      { data: queueData },
      { data: todaysConsults },
    ] = await Promise.all([
      supabase.from('patients').select('id', { count: 'exact', head: true }).eq('clinic_id', ctx.clinicId).is('erased_at', null),
      supabase.from('consultations').select('id', { count: 'exact', head: true }).eq('clinic_id', ctx.clinicId).gte('consultation_date', weekAgo),
      supabase.from('consultations').select('id', { count: 'exact', head: true }).eq('clinic_id', ctx.clinicId).in('status', OPEN_STATES),
      supabase
        .from('consultations')
        .select('id, patient_id, status, chief_complaint, diagnosis_name, diagnosis_code, consultation_date, patients(full_name)')
        .eq('clinic_id', ctx.clinicId)
        .order('consultation_date', { ascending: false })
        .limit(8),
      supabase
        .from('patients')
        .select('id, full_name, patient_number, chief_complaint, created_at, age, date_of_birth, gender')
        .eq('clinic_id', ctx.clinicId)
        .is('erased_at', null)
        .gte('created_at', todayIso)
        .order('created_at', { ascending: true })
        .limit(60),
      supabase
        .from('consultations')
        .select('id, patient_id, status, consultation_date')
        .eq('clinic_id', ctx.clinicId)
        .gte('consultation_date', todayIso)
        .order('consultation_date', { ascending: false }),
    ])

    data.doctorName = ctx.userName ?? null
    data.clinicName = ctx.clinicName ?? null
    data.stats = {
      totalPatients: pCount ?? 0,
      today: todaysConsults?.length ?? 0,
      week: weekCount ?? 0,
      pending: pendingCount ?? 0,
    }

    // Latest consultation today per patient decides the queue status.
    const latestToday = new Map<string, { id: string; status: string }>()
    for (const c of todaysConsults ?? []) {
      if (!latestToday.has(c.patient_id)) latestToday.set(c.patient_id, { id: c.id, status: c.status })
    }

    data.queue = (queueData ?? []).map((p): QueueRow => {
      const visit = latestToday.get(p.id)
      return {
        id: p.id,
        queue_token: formatQueueToken(p.patient_number || 1),
        full_name: p.full_name || 'Unnamed patient',
        chief_complaint: p.chief_complaint,
        age_label: formatPatientAge(p),
        gender: p.gender,
        created_at: p.created_at,
        visit: visit
          ? { state: visit.status === 'COMPLETED' ? 'seen' : 'in_progress', consultationId: visit.id, status: visit.status }
          : { state: 'waiting' },
      }
    })

    data.recent = (consultations ?? []).map(
      (c: Record<string, unknown>): RecentRow => ({
        id: c.id as string,
        patient_id: c.patient_id as string,
        status: c.status as string,
        chief_complaint: (c.chief_complaint as string | null) ?? null,
        diagnosis_name: (c.diagnosis_name as string | null) ?? null,
        diagnosis_code: (c.diagnosis_code as string | null) ?? null,
        consultation_date: c.consultation_date as string,
        patient_name: ((c.patients as { full_name?: string } | null)?.full_name as string) || 'Unnamed patient',
      }),
    )
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not load dashboard metrics'
  }

  return <DashboardView {...data} />
}
