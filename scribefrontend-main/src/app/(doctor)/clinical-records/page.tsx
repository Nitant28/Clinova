import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatPatientAge } from '@/lib/clinical/age'
import { RecordsView, type RecordsData } from './RecordsView'

export const dynamic = 'force-dynamic'

const LIMIT = 100

/** Characters that would break a PostgREST `or=(...)` expression are stripped; LIKE wildcards escaped. */
function orSafe(q: string) {
  return q.replace(/[,()"'\\]/g, ' ').replace(/[%_]/g, (c) => `\\${c}`).trim()
}

function excerpt(note: string | null): string | null {
  if (!note) return null
  const lines = note
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^ENT CONSULTATION NOTE$|^Clinician:|^Patient:|^─+$|^[A-Z][A-Z \-—()/]+$/.test(l))
  return lines.slice(0, 2).join(' · ').slice(0, 180) || null
}

export default async function ClinicalRecordsPage({ searchParams }: { searchParams: { q?: string } }) {
  const q = (searchParams.q ?? '').trim().slice(0, 80)
  const data: RecordsData = { records: [], q, error: null, limited: false }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    let query = supabase
      .from('consultations')
      .select('id, consultation_date, finalized_at, diagnosis_name, diagnosis_code, diagnosis_status, note_text, patient_id, patients(full_name, age, date_of_birth, gender, patient_number)')
      .eq('clinic_id', ctx.clinicId)
      .in('status', ['COMPLETED', 'completed'])
      .order('consultation_date', { ascending: false })
      .limit(LIMIT)

    const term = orSafe(q)
    if (term) {
      const { data: matches } = await supabase
        .from('patients')
        .select('id')
        .eq('clinic_id', ctx.clinicId)
        .ilike('full_name', `%${term}%`)
        .limit(200)
      const ids = (matches ?? []).map((m) => m.id)
      const clauses = [`diagnosis_name.ilike.%${term}%`, `diagnosis_code.ilike.%${term.replace(/\./g, '')}%`]
      if (ids.length) clauses.push(`patient_id.in.(${ids.join(',')})`)
      query = query.or(clauses.join(','))
    }

    const { data: rows, error } = await query
    if (error) throw new Error('Could not load clinical records')
    data.limited = (rows?.length ?? 0) >= LIMIT
    data.records = (rows ?? []).map((r: Record<string, unknown>) => {
      const p = r.patients as { full_name?: string; age?: number; date_of_birth?: string; gender?: string; patient_number?: number } | null
      return {
        id: r.id as string,
        consultation_date: r.consultation_date as string,
        finalized_at: (r.finalized_at as string | null) ?? null,
        diagnosis_name: (r.diagnosis_name as string | null) ?? null,
        diagnosis_code: (r.diagnosis_code as string | null) ?? null,
        diagnosis_status: (r.diagnosis_status as string | null) ?? null,
        note_excerpt: excerpt((r.note_text as string | null) ?? null),
        patient_name: p?.full_name || 'Unnamed patient',
        patient_meta: [formatPatientAge(p), p?.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : null].filter(Boolean).join(' · ') || null,
        patient_number: p?.patient_number ?? null,
      }
    })
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Could not load clinical records'
  }

  return <RecordsView {...data} />
}
