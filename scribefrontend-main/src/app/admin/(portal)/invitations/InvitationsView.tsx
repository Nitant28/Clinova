import Link from 'next/link'
import { Link2, Plus } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import InvitationsTable, { type Invitation } from './InvitationsTable'

export function InvitationsView({ invitations }: { invitations: Invitation[] }) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Access"
        title="Invitations"
        description="Single-use links that let a clinician join a clinic. Links expire after 7 days; issuing a new link voids the old one."
        actions={
          <Link href="/admin/invitations/new" className="btn-primary">
            <Plus className="h-4 w-4" aria-hidden />
            New invitation
          </Link>
        }
      />
      <section className="card overflow-hidden">
        <div className="card-header items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <Link2 className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <h2 className="card-title">All invitations</h2>
              <p className="card-subtitle">MediKiosk never emails invitations — share links securely yourself.</p>
            </div>
          </div>
        </div>
        <InvitationsTable initialInvitations={invitations} />
      </section>
    </div>
  )
}
