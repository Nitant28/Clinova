import { redirect } from 'next/navigation'
import { requireSuperAdmin } from '@/lib/security/auth'
import { AdminShell } from '@/components/layout/AdminShell'
import { ReactNode } from 'react'

export const dynamic = 'force-dynamic'

export default async function ProtectedAdminPortalLayout({ children }: { children: ReactNode }) {
  let email: string | null = null
  try {
    const ctx = await requireSuperAdmin()
    email = ctx.email
  } catch {
    redirect('/admin/login')
  }

  return <AdminShell email={email}>{children}</AdminShell>
}
