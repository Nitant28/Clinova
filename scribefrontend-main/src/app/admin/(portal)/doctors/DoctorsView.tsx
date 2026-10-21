import Link from 'next/link'
import { MailPlus, Stethoscope, UserCheck, UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import DoctorsTable, { type DoctorMember, type PendingInvitation } from './DoctorsTable'

export function DoctorsView({ members, pendingInvitations }: { members: DoctorMember[]; pendingInvitations: PendingInvitation[] }) {
  const total = members.length + pendingInvitations.length
  return (
    <div className="page">
      <PageHeader
        eyebrow="People"
        title="Clinicians & staff"
        description="Everyone with access to a clinic. Administrators never see or set passwords — resets are emailed to the clinician."
        actions={
          <Link href="/admin/invitations/new" className="btn-primary">
            <UserPlus className="h-4 w-4" aria-hidden />
            Invite clinician
          </Link>
        }
      />
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total" value={total} subtext="Members and pending invitations" icon={<Users className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard label="Active" value={members.length} subtext="Signed up and linked to a clinic" tone="green" icon={<UserCheck className="h-[18px] w-[18px]" aria-hidden />} />
        <StatCard label="Awaiting activation" value={pendingInvitations.length} subtext="Invited, not yet signed up" tone="amber" icon={<MailPlus className="h-[18px] w-[18px]" aria-hidden />} />
      </div>
      <section className="card overflow-hidden">
        <div className="card-header items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <Stethoscope className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <h2 className="card-title">Directory</h2>
              <p className="card-subtitle">Across all clinics.</p>
            </div>
          </div>
        </div>
        <DoctorsTable members={members} pendingInvitations={pendingInvitations} />
      </section>
    </div>
  )
}
