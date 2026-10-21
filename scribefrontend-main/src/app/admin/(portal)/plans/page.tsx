import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { PLAN_LIMITS, type PlanTier } from '@/lib/plans/limits'
import { PlansView } from './PlansView'

export const dynamic = 'force-dynamic'

export default async function AdminPlansPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()
  const counts = await Promise.all(
    (Object.keys(PLAN_LIMITS) as PlanTier[]).map(async (tier) => {
      const { count } = await supabase.from('clinics').select('*', { count: 'exact', head: true }).eq('plan_tier', tier)
      return [tier, count ?? 0] as const
    }),
  )
  return <PlansView clinicsByTier={Object.fromEntries(counts) as Record<PlanTier, number>} />
}
