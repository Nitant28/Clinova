import { createClient } from '@/lib/db/supabase/server'
import { PLAN_LIMITS, type PlanTier } from './limits'

export { PLAN_LIMITS, type PlanTier }

export async function verifyClinicConsultationQuota(clinicId: string): Promise<void> {
  try {
    const supabase = await createClient()

    const { data: clinic } = await supabase
      .from('clinics')
      .select('plan_tier, monthly_consultation_quota, status')
      .eq('id', clinicId)
      .maybeSingle()

    if (clinic?.status === 'suspended') {
      throw new Error('Forbidden: Clinic account is currently suspended.')
    }

    const planTier = (clinic?.plan_tier || 'professional') as PlanTier
    const quota = clinic?.monthly_consultation_quota ?? (PLAN_LIMITS[planTier]?.monthlyConsultations || 1000)

    const startOfMonth = new Date()
    startOfMonth.setDate(1)
    startOfMonth.setHours(0, 0, 0, 0)

    const { count } = await supabase
      .from('consultations')
      .select('*', { count: 'exact', head: true })
      .eq('clinic_id', clinicId)
      .gte('created_at', startOfMonth.toISOString())

    const currentCount = count ?? 0

    if (currentCount >= quota) {
      throw new Error(`Quota Exceeded: Your clinic (${planTier.toUpperCase()}) has reached its monthly limit of ${quota} consultations. Please upgrade your plan.`)
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : ''
    if (message.startsWith('Quota Exceeded') || message.startsWith('Forbidden')) {
      throw err
    }
    // Fallthrough for demo or unconfigured DB
  }
}
