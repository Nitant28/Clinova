'use client'

import { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { AppShell } from '@/components/layout/AppShell'
import { adminNavigation } from '@/components/layout/navigation'

export function AdminShell({ children, email }: { children: ReactNode; email?: string | null }) {
  const pathname = usePathname()
  const { groups, footer } = adminNavigation(pathname)

  async function signOut() {
    await fetch('/api/admin/auth/logout', { method: 'POST' })
    window.location.href = '/admin/login'
  }

  return (
    <AppShell
      sidebar={{
        groups,
        footer,
        contextLabel: 'Platform administration',
        contextBadge: 'Admin',
        userName: 'Platform admin',
        userEmail: email ?? undefined,
        onSignOut: signOut,
        logoSubtitle: 'Admin console',
      }}
    >
      {children}
    </AppShell>
  )
}
