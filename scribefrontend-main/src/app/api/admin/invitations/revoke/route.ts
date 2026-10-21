import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'

export const dynamic = 'force-dynamic'

/** Revoke a pending/expired invitation so its link can never be used. */
export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    const body = await request.json().catch(() => ({}))
    const invitationId = typeof body.invitationId === 'string' ? body.invitationId : ''
    if (!invitationId) return NextResponse.json({ error: 'invitationId is required' }, { status: 400 })

    const supabase = createServiceClient()
    const { data: revoked, error } = await supabase
      .from('invitations')
      .update({ status: 'cancelled' })
      .eq('id', invitationId)
      .in('status', ['pending', 'expired'])
      .select('id, clinic_id')
      .maybeSingle()

    if (error) return NextResponse.json({ error: 'Could not revoke invitation' }, { status: 500 })
    if (!revoked) {
      return NextResponse.json({ error: 'Only pending or expired invitations can be revoked' }, { status: 409 })
    }

    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'revoke_invitation',
      resource_type: 'invitation',
      resource_id: invitationId,
      clinic_id: revoked.clinic_id,
      metadata: { invitation_id: invitationId },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not revoke invitation'
    const status = message.includes('Unauthorized') ? 401 : message.includes('Forbidden') ? 403 : 500
    return NextResponse.json({ error: status === 500 ? 'Could not revoke invitation' : message }, { status })
  }
}
