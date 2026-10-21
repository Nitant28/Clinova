import { notFound } from 'next/navigation'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { monthStartIso } from '@/lib/admin/clinic-stats'
import { ClinicDetailView, type ClinicMemberRow } from './ClinicDetailView'

export const dynamic = 'force-dynamic'

type MemberRecord = {
  role: string
  created_at: string
  profiles: { id: string; full_name: string | null; email: string; account_status: string | null } | null
}

export default async function AdminClinicDetailPage({ params }: { params: { id: string } }) {
  await requireSuperAdmin()
  const supabase = createServiceClient()

  const { data: clinic } = await supabase
    .from('clinics')
    .select('id, name, code, status, address, phone, plan_tier, monthly_consultation_quota, created_at')
    .eq('id', params.id)
    .maybeSingle()
  if (!clinic) notFound()

  // Membership, invitations and counts only — no patient-level data.
  const [{ data: memberRows }, { data: invitations }, monthCount, totalCount] = await Promise.all([
    supabase.from('clinic_members').select('role, created_at, profiles(id, full_name, email, account_status)').eq('clinic_id', clinic.id),
    supabase.from('invitations').select('id, email, role, status, expires_at').eq('clinic_id', clinic.id).order('created_at', { ascending: false }).limit(20),
    supabase.from('consultations').select('*', { count: 'exact', head: true }).eq('clinic_id', clinic.id).gte('created_at', monthStartIso()),
    supabase.from('consultations').select('*', { count: 'exact', head: true }).eq('clinic_id', clinic.id),
  ])

  const members: ClinicMemberRow[] = ((memberRows ?? []) as unknown as MemberRecord[]).map((m, i) => {
    const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
    const email = profile?.email ?? ''
    return {
      key: profile?.id ?? `m-${i}`,
      name: profile?.full_name || email.split('@')[0] || 'Member',
      email,
      role: m.role,
      accountStatus: profile?.account_status ?? null,
      joinedAt: m.created_at,
    }
  })

  return (
    <ClinicDetailView
      clinic={{ ...clinic, monthly_quota: clinic.monthly_consultation_quota ?? null }}
      members={members}
      invitations={invitations ?? []}
      consultationsThisMonth={monthCount.count ?? 0}
      consultationsTotal={totalCount.count ?? 0}
    />
  )
}
