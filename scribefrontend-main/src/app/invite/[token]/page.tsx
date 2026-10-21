import { createServiceClient } from '@/lib/db/supabase/service'
import { InvitationStateView as InvitationState, InviteAcceptView } from './InviteViews'
import crypto from 'crypto'

export const dynamic = 'force-dynamic'

export default async function InvitePage({ params }: { params: { token: string } }) {
  const token = (params.token || '').trim()
  if (!token) return <InvitationState state="invalid" />

  let invitation: {
    email: string
    role: string
    status: string
    expires_at: string
    clinics?: { name?: string; status?: string } | null
  } | null = null
  let existingAccount = false
  try {
    const supabase = createServiceClient()
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const { data } = await supabase
      .from('invitations')
      .select('email, role, status, expires_at, clinics(name, status)')
      .eq('token_hash', tokenHash)
      .maybeSingle()
    if (!data) return <InvitationState state="invalid" />
    invitation = data as unknown as typeof invitation
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', String(invitation!.email).toLowerCase())
      .maybeSingle()
    existingAccount = Boolean(profile)
  } catch {
    return <InvitationState state="invalid" />
  }

  if (!invitation) return <InvitationState state="invalid" />
  if (invitation.status === 'accepted') return <InvitationState state="accepted" />
  if (invitation.status === 'cancelled') return <InvitationState state="cancelled" />
  if (invitation.status === 'expired' || new Date(invitation.expires_at) < new Date()) return <InvitationState state="expired" />
  if (invitation.clinics?.status && invitation.clinics.status !== 'active') return <InvitationState state="clinic_inactive" />

  return (
    <InviteAcceptView
      token={token}
      email={invitation.email}
      role={invitation.role}
      clinicName={invitation.clinics?.name || 'the clinic'}
      expiresAt={invitation.expires_at}
      existingAccount={existingAccount}
    />
  )
}
