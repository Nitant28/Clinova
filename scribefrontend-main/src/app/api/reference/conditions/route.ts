import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { suggestConditions } from '@/features/intake/condition-search'
import { loadIcd10Index } from '@/lib/reference/icd10-index'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/reference/conditions?q=co — the same "I am suffering from" list the patient sees at check-in,
 * for the doctor's consultation and report screens. Reference data only; requires a signed-in doctor.
 */
export async function GET(req: Request) {
  const index = loadIcd10Index()
  index.catch(() => {})
  try {
    await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message.startsWith('Forbidden') ? message : 'Unauthorized' }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }
  const suggestions = await suggestConditions(new URL(req.url).searchParams.get('q') ?? '', index)
  return NextResponse.json({ suggestions }, { headers: { 'Cache-Control': 'private, max-age=300' } })
}
