import { redirect } from 'next/navigation'
import { requireSuperAdmin } from '@/lib/security/auth'
import { AdminShell } from '@/components/layout/AdminShell'
import { ReactNode } from 'react'

export const dynamic = 'force-dynamic'

export default async function ProtectedAdminPortalLayout({ children }: { children: ReactNode }) {
  try {
    await requireSuperAdmin()
  } catch (err) {
    console.error('requireSuperAdmin error:', err)
    redirect('/admin/login')
  }

  return <AdminShell>{children}</AdminShell>
}
