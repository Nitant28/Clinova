'use client'

import { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { AppShell } from '@/components/layout/AppShell'
import { doctorNavigation } from '@/components/layout/navigation'

interface ShellProviderProps {
  children: ReactNode
  userContext: {
    name: string
    email: string
    initials: string
    clinicName: string
    role?: string
  }
}

export function ShellProvider({ children, userContext }: ShellProviderProps) {
  const pathname = usePathname()
  const { groups, footer } = doctorNavigation(pathname)

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/login'
  }

  return (
    <AppShell
      sidebar={{
        groups,
        footer,
        contextLabel: userContext.clinicName,
        contextBadge: userContext.role ? userContext.role.charAt(0).toUpperCase() + userContext.role.slice(1) : undefined,
        userName: userContext.name,
        userEmail: userContext.email,
        primaryAction: { href: '/consultations/new', label: 'New consultation' },
        onSignOut: signOut,
        logoSubtitle: 'Clinical workspace',
      }}
    >
      {children}
    </AppShell>
  )
}
