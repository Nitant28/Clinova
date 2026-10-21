import Link from 'next/link'
import { ArrowUpRight, CheckCircle2, CircleDashed, KeyRound, Link2, Lock, ShieldCheck, UserCog } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { Avatar } from '@/components/ui/Avatar'

export type Integration = { name: string; description: string; configured: boolean }

const POLICIES = [
  { icon: Link2, title: 'Single-use invitations', body: 'Invitation links work once and expire after 7 days. Issuing a new link voids the previous one.' },
  { icon: KeyRound, title: 'Self-service passwords', body: 'Administrators never see or set passwords. Resets are emailed to the account owner.' },
  { icon: Lock, title: 'Tenant isolation', body: 'Clinical data is scoped to its clinic by row-level security. This console shows counts only.' },
]

export function AdminSettingsView({ email, integrations }: { email: string | null; integrations: Integration[] }) {
  return (
    <div className="page-narrow">
      <PageHeader eyebrow="Configuration" title="Settings" description="Your administrator account, integration status and platform security policies." />

      <div className="space-y-6">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Administrator account</h2>
              <p className="card-subtitle">You are signed in with platform-wide administrative access.</p>
            </div>
          </div>
          <div className="card-body flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <Avatar name={email ?? 'Admin'} size="lg" />
              <div>
                <p className="font-medium text-ink">{email ?? 'Administrator'}</p>
                <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs text-muted">
                  <UserCog className="h-3.5 w-3.5" aria-hidden />
                  Super administrator
                </p>
              </div>
            </div>
            <Link href="/forgot-password" className="btn-secondary">
              <KeyRound className="h-4 w-4" aria-hidden />
              Change password
            </Link>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Integrations</h2>
              <p className="card-subtitle">Keys live in server environment variables and are never shown here.</p>
            </div>
            <Link href="/admin/health" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700">
              System health
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="divide-y divide-line">
            {integrations.map((i) => (
              <li key={i.name} className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
                <div>
                  <p className="font-medium text-ink">{i.name}</p>
                  <p className="text-xs text-muted">{i.description}</p>
                </div>
                {i.configured ? (
                  <span className="badge-green">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                    Configured
                  </span>
                ) : (
                  <span className="badge-amber">
                    <CircleDashed className="h-3.5 w-3.5" aria-hidden />
                    Not configured
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <div className="card-header">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <h2 className="card-title">Security policies</h2>
                <p className="card-subtitle">Enforced by the platform; not configurable here.</p>
              </div>
            </div>
          </div>
          <div className="card-body grid gap-4 sm:grid-cols-3">
            {POLICIES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-xl border border-line bg-surface-raised p-4">
                <Icon className="h-5 w-5 text-brand-600" aria-hidden />
                <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
