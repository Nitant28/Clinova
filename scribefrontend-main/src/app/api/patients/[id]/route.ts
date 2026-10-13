import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext, verifyPatientAccess } from '@/lib/security/auth'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const patient = await verifyPatientAccess(ctx.clinicId, params.id)
    return NextResponse.json({ patient })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load patient'
    const status =
      message.startsWith('Unauthorized') ||
      message.startsWith('Forbidden') ||
      message.includes('not found')
        ? 403
        : 500
    return NextResponse.json({ error: message }, { status })
  }
}
