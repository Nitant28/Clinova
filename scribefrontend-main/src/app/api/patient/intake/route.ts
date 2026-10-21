import { NextResponse } from 'next/server'
import { IntakeError, parseIntakePayload, submitPatientIntake } from '@/lib/db/intake'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  try {
    const payload = parseIntakePayload(body)
    const result = await submitPatientIntake(payload)
    return NextResponse.json({
      success: true,
      patientId: result.patient.id,
      patientNumber: result.patientNumber,
      queueToken: result.queueToken,
      replayed: result.replayed,
    })
  } catch (err: unknown) {
    if (err instanceof IntakeError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode })
    }
    // Do not echo database/internal error text to the public form.
    console.error('[patient/intake] submission failed:', err instanceof Error ? err.name : 'unknown')
    return NextResponse.json({ error: 'Registration could not be completed. Please try again.' }, { status: 500 })
  }
}
