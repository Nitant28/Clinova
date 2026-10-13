import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const body = await req.json()
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    if (!fullName) {
      return NextResponse.json({ error: 'Patient name is required' }, { status: 400 })
    }

    const supabase = await createClient()

    // Duplicate patient protection (name or phone match within clinic)
    const phone = typeof body.phone === 'string' ? body.phone.trim() || null : null
    if (!body.force) {
      let dupQuery = supabase
        .from('patients')
        .select('id, full_name, phone, patient_number, chief_complaint')
        .eq('clinic_id', ctx.clinicId)
        .is('erased_at', null)

      if (phone) {
        dupQuery = dupQuery.eq('phone', phone)
      } else {
        dupQuery = dupQuery.ilike('full_name', fullName)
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
    const { data: highest, error: allocError } = await supabase
      .from('patients')
      .select('patient_number')
      .eq('clinic_id', ctx.clinicId)
      .order('patient_number', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (allocError) {
      return NextResponse.json({ error: 'Could not allocate patient number' }, { status: 500 })
    }
    const patientNumber = ((highest?.patient_number ?? 0) as number) + 1

    const { data: patient, error } = await supabase
      .from('patients')
      .insert({
        doctor_id: ctx.userId,
        clinic_id: ctx.clinicId,
        patient_number: patientNumber,
        full_name: fullName,
        age: typeof body.age === 'number' ? body.age : body.age ? Number(body.age) : null,
        gender: body.gender || null,
        phone: typeof body.phone === 'string' ? body.phone.trim() || null : null,
        email: typeof body.email === 'string' ? body.email.trim() || null : null,
        date_of_birth: body.dateOfBirth || null,
        chief_complaint: typeof body.chiefComplaint === 'string' ? body.chiefComplaint.trim() || null : null,
        symptoms_description: typeof body.symptomsDescription === 'string' ? body.symptomsDescription.trim() || null : null,
        symptom_duration: body.symptomDuration || null,
        symptom_severity: body.symptomSeverity || null,
        preferred_language: body.preferredLanguage || null,
      })
      .select('*')
      .single()

    if (error || !patient?.id) {
      return NextResponse.json({ error: error?.message || 'Could not create patient' }, { status: 500 })
    }

    return NextResponse.json({ patient })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not create patient'
    const status = message.startsWith('Unauthorized') ? 401 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
