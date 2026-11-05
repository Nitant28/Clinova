import Link from 'next/link'
import { ArrowRight, Building2, CalendarClock, CircleSlash, Clock, Link2Off, UserCheck } from 'lucide-react'
import { AuthShell } from '@/components/auth/AuthShell'
import InviteForm from './InviteForm'

export const INVITATION_STATES = {
  invalid: { title: 'Invalid invitation', body: 'This invitation link is not valid. Check that you copied the whole link.', icon: Link2Off },
  expired: { title: 'Invitation expired', body: 'This invitation has expired. Ask your platform administrator to resend it.', icon: Clock },
  cancelled: { title: 'Invitation revoked', body: 'This invitation was revoked by the administrator.', icon: CircleSlash },
  accepted: { title: 'Invitation already used', body: 'This invitation has already been accepted. Sign in with your account.', icon: UserCheck },
  clinic_inactive: { title: 'Clinic not active', body: 'The clinic for this invitation is not active. Contact your administrator.', icon: Building2 },
} as const

export type InvitationStateKey = keyof typeof INVITATION_STATES

export function InvitationStateView({ state }: { state: InvitationStateKey }) {
  const copy = INVITATION_STATES[state]
  const Icon = copy.icon
  return (
    <AuthShell eyebrow="Clinic invitation" title={copy.title} description={copy.body}>
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-raised p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-card">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <p className="text-sm text-ink-soft">
          {state === 'accepted' ? 'Your account is ready to use.' : 'Nothing was changed on your account.'}
        </p>
      </div>
      <Link href={state === 'accepted' ? '/login' : '/activate'} className="btn-primary btn-lg mt-6 w-full">
        {state === 'accepted' ? 'Go to sign in' : 'Try another link'}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </AuthShell>
  )
}

export function InviteAcceptView({
  token,
  email,
  role,
  clinicName,
  expiresAt,
  existingAccount,
}: {
  token: string
  email: string
  role: string
  clinicName: string
  expiresAt: string
  existingAccount: boolean
}) {
  return (
    <AuthShell
      eyebrow="Clinic invitation"
      title={existingAccount ? 'Join a new clinic' : 'Accept your invitation'}
      description={
        <>
          You’ve been invited to <span className="font-semibold text-ink">{clinicName}</span> as a <span className="capitalize">{role}</span>.
        </>
      }
    >
      <div className="mb-6 flex items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-brand-glow">
          <Building2 className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{clinicName}</p>
          <p className="flex items-center gap-1 text-xs text-muted">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden />
            Expires {new Date(expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
          </p>
        </div>
      </div>
      <InviteForm token={token} email={email} existingAccount={existingAccount} role={role} />
    </AuthShell>
  )
}
