import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { loadClinicStats } from '@/lib/admin/clinic-stats'
import { ClinicsView } from './ClinicsView'

export const dynamic = 'force-dynamic'

export default async function AdminClinicsPage() {
  await requireSuperAdmin()
  const clinics = await loadClinicStats(createServiceClient()).catch((err) => {
    console.error('Failed to load clinics:', err instanceof Error ? err.message : err)
    return []
  })
  return <ClinicsView clinics={clinics} />
}
