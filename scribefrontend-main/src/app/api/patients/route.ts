import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { validateDateOfBirth } from '@/lib/clinical/age'
import { insertPatientWithNumber } from '@/lib/db/patient-number'

const GENDERS = ['male', 'female', 'other']

function text(value: unknown, max = 2000): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

/** Escape LIKE wildcards so a search for "50%" is literal. */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
}

/**
 * GET /api/patients?q=tan — name autocomplete for the new-consultation screen (clinic-scoped, max 8).
 * Returns only what the picker shows; the full intake is loaded once a patient is chosen.
 */
export async function GET(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 80)
    if (q.length < 2) return NextResponse.json({ patients: [] })
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('patients')
      .select('id, full_name, age, date_of_birth, gender, phone, patient_number, chief_complaint, created_at')
      .eq('clinic_id', ctx.clinicId)
      .is('erased_at', null)
      .ilike('full_name', likePattern(q))
      .order('created_at', { ascending: false })
      .limit(8)
    if (error) return NextResponse.json({ error: 'Patient search is unavailable' }, { status: 500 })
    return NextResponse.json(
      { patients: data ?? [] },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message.startsWith('Forbidden') ? message : 'Unauthorized' }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }
    const fullName = text(body.fullName, 120)
    if (!fullName) {
      return NextResponse.json({ error: 'Patient name is required' }, { status: 400 })
    }

    // DOB is the source of truth; age is derived when displayed and never stored for new patients.
    const dob = validateDateOfBirth(body.dateOfBirth)
    if (dob.ok === false) {
      return NextResponse.json({ error: dob.error }, { status: 400 })
    }

    const gender = body.gender ? String(body.gender) : null
    if (gender && !GENDERS.includes(gender)) {
      return NextResponse.json({ error: 'Gender must be male, female, or other' }, { status: 400 })
    }

    const supabase = await createClient()

    // Duplicate patient protection (phone, else name + DOB, within the clinic)
    const phone = text(body.phone, 24)
    if (!body.force) {
      let dupQuery = supabase
        .from('patients')
        .select('id, full_name, phone, patient_number, chief_complaint')
        .eq('clinic_id', ctx.clinicId)
        .is('erased_at', null)

      if (phone) {
        dupQuery = dupQuery.eq('phone', phone)
      } else {
        dupQuery = dupQuery.ilike('full_name', fullName).eq('date_of_birth', dob.value)
      }

      const { data: existing } = await dupQuery.limit(1).maybeSingle()

      if (existing) {
        return NextResponse.json(
          {
            duplicateFound: true,
            existingPatient: {
              id: existing.id,
              fullName: existing.full_name,
              phone: existing.phone,
              patientNumber: existing.patient_number,
              chiefComplaint: existing.chief_complaint,
            },
            message: 'Possible existing patient found.',
          },
          { status: 409 },
        )
      }
    }

    const email = text(body.email, 254)
    const { patient } = await insertPatientWithNumber(
      supabase,
      ctx.clinicId,
      {
        doctor_id: ctx.userId,
        clinic_id: ctx.clinicId,
        full_name: fullName,
        age: null,
        gender,
        phone,
        email: email ? email.toLowerCase() : null,
        date_of_birth: dob.value,
        chief_complaint: text(body.chiefComplaint),
        symptoms_description: text(body.symptomsDescription),
        symptom_duration: text(body.symptomDuration, 200),
        symptom_severity: text(body.symptomSeverity, 20),
        preferred_language: text(body.preferredLanguage, 8),
      },
      { floor: 0 },
    )

    return NextResponse.json({ patient })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not create patient'
    const status = message.startsWith('Unauthorized') ? 401 : message.startsWith('Forbidden') ? 403 : 500
    return NextResponse.json({ error: status === 500 ? 'Could not create patient' : message }, { status })
  }
}
