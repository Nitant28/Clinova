import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/server'
import ProfileForm from '@/features/auth/components/ProfileForm'
import ClinicSwitcher from '@/components/clinic/ClinicSwitcher'
import { CLINIC_SELECTION_COOKIE } from '@/lib/security/auth'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const [{ data: profile }, { data: memberships }] = await Promise.all([
    supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle(),
    supabase
      .from('clinic_members')
      .select('clinic_id, role, clinics(id, name, status)')
      .eq('user_id', user.id),
  ])

  const clinics = (memberships ?? [])
    .map((row) => {
      const clinic = Array.isArray(row.clinics) ? row.clinics[0] : row.clinics
      return {
        clinicId: row.clinic_id as string,
        name: (clinic as { name?: string } | null)?.name || 'Clinic',
        role: String(row.role ?? 'member'),
      }
    })
    .filter((c) => c.clinicId)

  const currentClinicId = cookies().get(CLINIC_SELECTION_COOKIE)?.value?.trim() || clinics[0]?.clinicId || null

  return (
    <div className="page max-w-3xl">
      <h1 className="page-title">Settings</h1>
      <p className="page-subtitle mb-8">Manage your profile and active clinic.</p>
      <ClinicSwitcher clinics={clinics} currentClinicId={currentClinicId} />
      <ProfileForm
        userId={user.id}
        initialName={profile?.full_name ?? ''}
        email={profile?.email ?? user?.email ?? ''}
      />
    </div>
  )
}
