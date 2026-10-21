import { redirect } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/server'
import { SelectClinicView, type ClinicChoice } from './SelectClinicView'

export const dynamic = 'force-dynamic'

type MembershipRow = { clinic_id: string; role: string; clinics: { id: string; name: string | null; status: string | null } | { id: string; name: string | null; status: string | null }[] | null }

/**
 * Landing page when the doctor workspace cannot pick a clinic on its own: several active memberships,
 * a stale selection cookie, or no usable access. Without it those cases looped between /dashboard and /login.
 */
export default async function SelectClinicPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from('profiles').select('full_name, account_status, platform_role').eq('id', user.id).maybeSingle(),
    supabase.from('clinic_members').select('clinic_id, role, clinics(id, name, status)').eq('user_id', user.id),
  ])

  if (profile?.platform_role === 'super_admin') redirect('/admin/dashboard')

  const clinics: ClinicChoice[] = ((memberships ?? []) as unknown as MembershipRow[])
    .map((m) => {
      const clinic = Array.isArray(m.clinics) ? m.clinics[0] : m.clinics
      return { clinicId: m.clinic_id, name: clinic?.name || 'Clinic', role: m.role, active: !clinic?.status || clinic.status === 'active' }
    })
    .filter((c) => c.active)

  let issue: string | null = null
  if (!profile) issue = 'Your account is not fully set up yet. Ask your clinic administrator to send you a new invitation.'
  else if (profile.account_status !== 'active') issue = `Your account is ${profile.account_status}. Contact your clinic administrator to restore access.`
  else if (clinics.length === 0) issue = 'You don’t have access to an active clinic. Ask your clinic administrator for an invitation.'

  return <SelectClinicView name={profile?.full_name ?? null} clinics={clinics} issue={issue} />
}
