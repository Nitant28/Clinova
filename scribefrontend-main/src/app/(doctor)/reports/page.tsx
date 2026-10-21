import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDob, formatPatientAge } from '@/lib/clinical/age'
import { formatQueueToken } from '@/lib/db/intake'
import { parsePrescriptions } from '@/features/medications/prescription'
import { ReportsView, type ReportsData } from './ReportsView'

export const dynamic = 'force-dynamic'

function orSafe(q: string) {
  return q.replace(/[,()"'\\]/g, ' ').replace(/[%_]/g, (c) => `\\${c}`).trim()
}

export default async function ReportsPage({ searchParams }: { searchParams: { q?: string; id?: string } }) {
  const q = (searchParams.q ?? '').trim().slice(0, 80)
  const data: ReportsData = { items: [], selectedId: null, report: null, q, error: null }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    // Only signed consultations are reports. The list is light; the full document loads for one item.
    let list = supabase
      .from('consultations')
      .select('id, consultation_date, chief_complaint, diagnosis_name, patient_id, patients(full_name, patient_number)')
      .eq('clinic_id', ctx.clinicId)
      .in('status', ['COMPLETED', 'completed'])
      .order('consultation_date', { ascending: false })
      .limit(100)

    const term = orSafe(q)
    if (term) {
      const { data: matches } = await supabase.from('patients').select('id').eq('clinic_id', ctx.clinicId).ilike('full_name', `%${term}%`).limit(200)
      const clauses = [`diagnosis_name.ilike.%${term}%`, `chief_complaint.ilike.%${term}%`]
      const ids = (matches ?? []).map((m) => m.id)
      if (ids.length) clauses.push(`patient_id.in.(${ids.join(',')})`)
      list = list.or(clauses.join(','))
    }

    const fetchReport = (id: string) =>
      supabase
        .from('consultations')
        .select('id, consultation_date, finalized_at, finalized_by, chief_complaint, examination_text, diagnosis_name, diagnosis_code, diagnosis_status, current_medications, note_text, clinical_notes, patients(full_name, date_of_birth, age, gender, phone, known_allergies, patient_number)')
        .eq('id', id)
        .eq('clinic_id', ctx.clinicId)
        .maybeSingle()
    // A report opened by id loads alongside the list instead of after it.
    const requested = searchParams.id ? fetchReport(searchParams.id) : null

    const { data: rows, error } = await list
    if (error) throw new Error('Could not load reports')
    data.items = (rows ?? []).map((r: Record<string, unknown>) => {
      const p = r.patients as { full_name?: string; patient_number?: number } | null
      return {
        id: r.id as string,
        patient_name: p?.full_name || 'Unnamed patient',
        patient_number: p?.patient_number ?? null,
        diagnosis_name: (r.diagnosis_name as string | null) ?? null,
        chief_complaint: (r.chief_complaint as string | null) ?? null,
        consultation_date: r.consultation_date as string,
      }
    })

    const selectedId = data.items.find((i) => i.id === searchParams.id)?.id ?? data.items[0]?.id ?? null
    data.selectedId = selectedId

    if (selectedId) {
      const { data: c } = await (requested && selectedId === searchParams.id ? requested : fetchReport(selectedId))
      if (c) {
        const p = c.patients as unknown as {
          full_name?: string
          date_of_birth?: string
          age?: number
          gender?: string
          phone?: string
          known_allergies?: string
          patient_number?: number
        } | null
        data.report = {
          clinicName: ctx.clinicName ?? 'Clinic',
          // Profiles of other clinicians are not readable under RLS; show the name only for the signer we can resolve.
          doctorName: c.finalized_by && c.finalized_by === ctx.userId ? ctx.userName ?? null : null,
          signed: true,
          signedAt: c.finalized_at ?? null,
          consultationDate: c.consultation_date,
          queueToken: p?.patient_number ? formatQueueToken(p.patient_number) : null,
          patient: {
            name: p?.full_name || 'Unnamed patient',
            ageLabel: formatPatientAge(p),
            dobLabel: formatDob(p?.date_of_birth),
            gender: p?.gender ?? null,
            phone: p?.phone ?? null,
            allergies: p?.known_allergies ?? null,
          },
          complaint: c.chief_complaint,
          examination: c.examination_text,
          diagnosis: { name: c.diagnosis_name, code: c.diagnosis_code, status: c.diagnosis_status ?? null },
          prescriptions: parsePrescriptions(c.current_medications),
          note: c.clinical_notes || c.note_text,
        }
      }
    }
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not load reports'
  }

  return <ReportsView {...data} />
}
