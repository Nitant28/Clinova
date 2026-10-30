import { NextResponse } from 'next/server'
import { resolveIntakeToken } from '@/lib/db/intake'
import { suggestConditions } from '@/features/intake/condition-search'
import { loadIcd10Index } from '@/lib/reference/icd10-index'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/patient/conditions?token=&q= — public "I am suffering from" suggestions for the self check-in
 * form: the curated patient-friendly list first, then the whole ICD-10 catalogue. Only valid intake links.
 */
export async function GET(req: Request) {
  // The catalogue warms up while the link is checked; nothing is returned for an invalid link.
  const index = loadIcd10Index()
  index.catch(() => {})

  const params = new URL(req.url).searchParams
  const token = params.get('token')?.trim() ?? ''
  const resolved = token ? await resolveIntakeToken(token) : null
  if (!resolved) {
    return NextResponse.json({ error: 'Invalid, inactive, or expired intake link' }, { status: 404 })
  }

  return NextResponse.json({ suggestions: await suggestConditions(params.get('q') ?? '', index) })
}
