import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatPatientAge } from '@/lib/clinical/age'
import { PatientsView, type PatientsData } from './PatientsView'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 25

/** Escape PostgREST/LIKE wildcards so a search for "50%" is literal. */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

export default async function PatientsPage({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  const q = (searchParams.q ?? '').trim().slice(0, 80)
  const page = Math.max(1, Number.parseInt(searchParams.page ?? '1', 10) || 1)
  const data: PatientsData = { patients: [], q, page, pageSize: PAGE_SIZE, total: 0, error: null }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('patients')
      .select('id, full_name, age, gender, phone, patient_number, created_at, chief_complaint, date_of_birth', { count: 'exact' })
      .eq('clinic_id', ctx.clinicId)
      .is('erased_at', null)
      .order('created_at', { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)

    if (q) query = query.ilike('full_name', likePattern(q))

    const { data: rows, count, error } = await query
    if (error) throw new Error('Could not fetch patients')
    data.total = count ?? 0
    data.patients = (rows ?? []).map((p) => ({
      id: p.id,
      full_name: p.full_name || 'Unnamed patient',
      patient_number: p.patient_number ?? null,
      age_label: formatPatientAge(p),
      gender: p.gender,
      phone: p.phone,
      chief_complaint: p.chief_complaint,
      created_at: p.created_at,
    }))
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not fetch patients'
  }

  return <PatientsView {...data} />
}
