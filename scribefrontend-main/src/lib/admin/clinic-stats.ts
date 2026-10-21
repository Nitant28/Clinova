import type { SupabaseClient } from '@supabase/supabase-js'

export type ClinicStatsRow = {
  id: string
  name: string
  code: string
  status: string
  address: string | null
  plan_tier: string | null
  monthly_quota: number | null
  consultations_this_month: number
  doctors: number
  created_at: string
}

/** First instant of the current month in UTC — matches the database's date_trunc('month', now()). */
export function monthStartIso(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

/**
 * Per-clinic operational counts for the platform console (service client, super admin only).
 * Returns counts only — never patient-level rows.
 */
export async function loadClinicStats(supabase: SupabaseClient, limit = 200): Promise<ClinicStatsRow[]> {
  const [clinicsResult, membersResult] = await Promise.all([
    supabase
      .from('clinics')
      .select('id, name, code, status, address, plan_tier, monthly_consultation_quota, created_at')
      .order('created_at', { ascending: false })
      .limit(limit),
    supabase.from('clinic_members').select('clinic_id, role').eq('role', 'doctor'),
  ])

  const clinics = (clinicsResult.data ?? []) as Array<{
    id: string
    name: string
    code: string
    status: string
    address: string | null
    plan_tier: string | null
    monthly_consultation_quota: number | null
    created_at: string
  }>

  const doctorsByClinic = new Map<string, number>()
  for (const m of (membersResult.data ?? []) as Array<{ clinic_id: string }>) {
    doctorsByClinic.set(m.clinic_id, (doctorsByClinic.get(m.clinic_id) ?? 0) + 1)
  }

  const since = monthStartIso()
  const monthly = await Promise.all(
    clinics.map((c) =>
      supabase.from('consultations').select('*', { count: 'exact', head: true }).eq('clinic_id', c.id).gte('created_at', since),
    ),
  )

  return clinics.map((c, i) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    status: c.status,
    address: c.address,
    plan_tier: c.plan_tier,
    monthly_quota: c.monthly_consultation_quota,
    consultations_this_month: monthly[i].count ?? 0,
    doctors: doctorsByClinic.get(c.id) ?? 0,
    created_at: c.created_at,
  }))
}
