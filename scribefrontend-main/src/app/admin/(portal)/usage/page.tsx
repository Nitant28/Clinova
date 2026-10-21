import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { loadClinicStats } from '@/lib/admin/clinic-stats'
import { UsageView } from './UsageView'

export const dynamic = 'force-dynamic'

export default async function AdminUsagePage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString()

  // Head-only counts: no rows (and so no patient data) leave the database.
  const [consultations, completed, aiSummaries, media, clinics] = await Promise.all([
    supabase.from('consultations').select('*', { count: 'exact', head: true }).gte('created_at', since),
    supabase.from('consultations').select('*', { count: 'exact', head: true }).gte('created_at', since).eq('status', 'COMPLETED'),
    supabase.from('consultations').select('*', { count: 'exact', head: true }).gte('created_at', since).not('ai_summary', 'is', null),
    supabase.from('patient_media').select('*', { count: 'exact', head: true }).gte('created_at', since),
    loadClinicStats(supabase).catch(() => []),
  ])

  return (
    <UsageView
      totals={{
        consultations: consultations.count ?? 0,
        completed: completed.count ?? 0,
        aiSummaries: aiSummaries.count ?? 0,
        mediaUploads: media.count ?? 0,
      }}
      clinics={clinics}
    />
  )
}
