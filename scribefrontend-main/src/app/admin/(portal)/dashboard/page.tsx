import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { AdminDashboardView } from './AdminDashboardView'

export const dynamic = 'force-dynamic'

export default async function AdminDashboardPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()

  // Aggregate counts and platform events only — no patient data.
  const [clinicsCount, activeClinicsCount, doctorsCount, consultationsCount, pendingInvitesCount, { data: clinics }, { data: logs }] =
    await Promise.all([
      supabase.from('clinics').select('*', { count: 'exact', head: true }),
      supabase.from('clinics').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('clinic_members').select('*', { count: 'exact', head: true }).eq('role', 'doctor'),
      supabase.from('consultations').select('*', { count: 'exact', head: true }),
      supabase.from('invitations').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('clinics').select('id, name, code, status, phone, created_at').order('created_at', { ascending: false }).limit(6),
      supabase.from('audit_logs').select('id, action, resource_type, actor_role, created_at').order('created_at', { ascending: false }).limit(7),
    ])

  return (
    <AdminDashboardView
      stats={{
        clinics: clinicsCount.count ?? 0,
        activeClinics: activeClinicsCount.count ?? 0,
        doctors: doctorsCount.count ?? 0,
        consultations: consultationsCount.count ?? 0,
        pendingInvites: pendingInvitesCount.count ?? 0,
      }}
      clinics={clinics ?? []}
      logs={logs ?? []}
    />
  )
}
