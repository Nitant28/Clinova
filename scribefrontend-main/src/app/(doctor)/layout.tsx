import React from 'react'
import { redirect } from 'next/navigation'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { ShellProvider } from '@/components/layout/ShellProvider'

export const dynamic = 'force-dynamic'

export default async function DoctorLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let context
  try {
    // Request-cached: pages calling it again reuse this result. Names come from the same queries.
    context = await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    // Signed in but no usable clinic (several to choose from, a stale selection, or no access):
    // sending these to /login looped, because middleware bounces signed-in users back here.
    if (message.startsWith('Forbidden: Platform administrators')) redirect('/admin/dashboard')
    if (message === 'Unauthorized: Authentication required') redirect('/login')
    redirect('/select-clinic')
  }

  const userName = context.userName || 'Doctor'
  const userInitials =
    userName
      .split(' ')
      .map((n) => n[0])
      .filter(Boolean)
      .join('')
      .substring(0, 2)
      .toUpperCase() || 'DR'

  const userContext = {
    name: userName,
    email: context.userEmail || '',
    initials: userInitials,
    clinicName: context.clinicName || 'Clinic',
    role: context.role,
  }

  return <ShellProvider userContext={userContext}>{children}</ShellProvider>
}
