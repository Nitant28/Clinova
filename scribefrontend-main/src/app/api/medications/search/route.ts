import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { loadCatalogue, searchCatalogue, type CatalogueMedication } from '@/features/medications/catalogue'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Kept for component compatibility. default_* are always null: the catalogue has no dosing data and
 * MediKiosk does not invent doses. Dosing comes from the clinician or an approved rule (/api/medications/dose).
 */
export interface MedicationResult extends CatalogueMedication {
  default_dosage: null
  default_frequency: null
  default_duration: null
}

export async function GET(req: Request) {
  // Warm the catalogue while authorization runs; results are only returned after auth succeeds.
  const catalogueLoad = loadCatalogue()
  catalogueLoad.catch(() => {})
  try {
    await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }

  const q = new URL(req.url).searchParams.get('q')?.trim() ?? ''
  if (q.length < 2) return NextResponse.json([])

  try {
    const catalogue = await catalogueLoad
    const results: MedicationResult[] = searchCatalogue(catalogue, q.slice(0, 80)).map((m) => ({
      ...m,
      default_dosage: null,
      default_frequency: null,
      default_duration: null,
    }))
    return NextResponse.json(results, { headers: { 'Cache-Control': 'private, max-age=300' } })
  } catch {
    return NextResponse.json({ error: 'Medication catalogue is unavailable' }, { status: 503 })
  }
}
