/** Plan tiers and their default quotas. Safe to import from client components. */
export type PlanTier = 'starter' | 'professional' | 'enterprise'

export const PLAN_LIMITS: Record<PlanTier, { monthlyConsultations: number; storageMb: number }> = {
  starter: { monthlyConsultations: 250, storageMb: 5120 },
  professional: { monthlyConsultations: 1000, storageMb: 10240 },
  enterprise: { monthlyConsultations: 100000, storageMb: 102400 },
}
