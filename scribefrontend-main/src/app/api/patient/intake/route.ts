import { NextResponse } from 'next/server'
import { submitPatientIntake } from '@/lib/db/intake'

export async function POST(req: Request) {
  try {
    const body = await req.json()

    if (!body.token || !body.fullName || !body.chiefComplaint) {
      return NextResponse.json(
        { error: 'Missing required fields: token, fullName, or chiefComplaint' },
        { status: 400 },
      )
    }

    const result = await submitPatientIntake({
      token: body.token,
      fullName: body.fullName,
      age: body.age,
      dateOfBirth: body.dateOfBirth,
      gender: body.gender,
      phone: body.phone,
      email: body.email,
      address: body.address,
      emergencyContact: body.emergencyContact,
      chiefComplaint: body.chiefComplaint,
      symptomsDescription: body.symptomsDescription,
      symptomDuration: body.symptomDuration,
      symptomSeverity: body.symptomSeverity,
      priorTreatment: body.priorTreatment,
      currentMedications: body.currentMedications,
      knownAllergies: body.knownAllergies,
      preferredLanguage: body.preferredLanguage,
      dataCollectionConsentGranted: body.dataCollectionConsentGranted,
      stagingIds: Array.isArray(body.stagingIds)
        ? body.stagingIds.filter((id: unknown) => typeof id === 'string')
        : [],
    })

    if (!result) {
      return NextResponse.json({ error: 'Failed to process intake' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      patientId: result.patient.id,
      patientNumber: result.patientNumber,
      queueToken: result.queueToken,
    })
  } catch (err: unknown) {
    const error = err as Error
    const status = (error as any).statusCode || 500
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status })
  }
}
