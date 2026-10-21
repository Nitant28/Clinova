'use client'

import { AppShell } from '@/components/layout/AppShell'
import { adminNavigation, doctorNavigation } from '@/components/layout/navigation'

/** Same shell the app uses, with the navigation highlighted for the page being previewed. */
export function PreviewShell({ kind, activePath, children }: { kind: 'doctor' | 'admin'; activePath: string; children: React.ReactNode }) {
  const nav = kind === 'doctor' ? doctorNavigation(activePath) : adminNavigation(activePath)
  return (
    <AppShell
      sidebar={
        kind === 'doctor'
          ? {
              ...nav,
              contextLabel: 'Sunrise ENT Clinic',
              contextBadge: 'Doctor',
              userName: 'Dr. Meera Kapoor',
              userEmail: 'meera.kapoor@example.test',
              primaryAction: { href: '/consultations/new', label: 'New consultation' },
              onSignOut: () => {},
              logoSubtitle: 'Clinical workspace',
            }
          : {
              ...nav,
              contextLabel: 'Platform administration',
              contextBadge: 'Admin',
              userName: 'Platform admin',
              userEmail: 'admin@example.test',
              onSignOut: () => {},
              logoSubtitle: 'Admin console',
            }
      }
    >
      {children}
    </AppShell>
  )
}
