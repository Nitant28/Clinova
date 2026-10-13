import { createServiceClient } from '@/lib/db/supabase/service'
import InviteForm from './InviteForm'
import crypto from 'crypto'

function InvalidInvitation() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-8 rounded-xl shadow-lg text-center">
        <h2 className="text-3xl font-extrabold text-gray-900">Invalid Invitation</h2>
        <p className="mt-2 text-sm text-gray-600">
          This invitation link is invalid, has expired, or has already been used.
        </p>
      </div>
    </div>
  )
}

export default async function InvitePage({ params }: { params: { token: string } }) {
  const token = (params.token || '').trim()
  if (!token) return <InvalidInvitation />

  let invitation: { email: string; role: string; expires_at: string; clinics?: { name?: string } | null } | null = null
  try {
    const supabase = createServiceClient()
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const { data, error } = await supabase
      .from('invitations')
      .select('*, clinics(name)')
      .eq('token_hash', tokenHash)
      .eq('status', 'pending')
      .maybeSingle()
    if (error || !data) return <InvalidInvitation />
    invitation = data as typeof invitation
  } catch {
    return <InvalidInvitation />
  }

  if (!invitation || new Date(invitation.expires_at) < new Date()) {
    return <InvalidInvitation />
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-8 rounded-xl shadow-lg">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Accept Invitation
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Join <span className="font-bold">{invitation.clinics?.name || 'Clinic'}</span> as a <span className="capitalize">{invitation.role}</span>
          </p>
        </div>
        <InviteForm token={token} email={invitation.email} />
      </div>
    </div>
  )
}
