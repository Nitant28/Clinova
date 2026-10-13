import React from 'react'
import { redirect } from 'next/navigation'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { ShellProvider } from '@/components/layout/ShellProvider'
import { createClient } from '@/lib/db/supabase/server'

export const dynamic = 'force-dynamic'

export default async function DoctorLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let context
  try {
    context = await getAuthorizedClinicContext()
  } catch {
    redirect('/login')
  }

  const supabase = await createClient()

  const [{ data: profile }, { data: clinic }] = await Promise.all([
    supabase.from('profiles').select('full_name, email').eq('id', context.userId).maybeSingle(),
    supabase.from('clinics').select('name').eq('id', context.clinicId).maybeSingle(),
  ])

  const userName = profile?.full_name || 'Doctor'
  const userEmail = profile?.email || ''
  const userInitials = userName
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .join('')
    .substring(0, 2)
    .toUpperCase() || 'DR'
  const clinicName = clinic?.name || 'Clinic'

  const userContext = {
    name: userName,
    email: userEmail,
    initials: userInitials,
    clinicName: clinicName,
  }

  return <ShellProvider userContext={userContext}>{children}</ShellProvider>
}
