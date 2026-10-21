import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import crypto from 'crypto'

export const dynamic = 'force-dynamic'

/**
 * Rotate the token of a pending or expired invitation. The previous link stops working because only the
 * new hash is stored. Accepted or revoked invitations cannot be revived (that would re-open a used token).
 */
export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    const body = await request.json().catch(() => ({}))
    const invitationId = typeof body.invitationId === 'string' ? body.invitationId : ''
    if (!invitationId) {
      return NextResponse.json({ error: 'invitationId is required' }, { status: 400 })
    }

    const supabase = createServiceClient()
    const { data: invitation } = await supabase
      .from('invitations')
      .select('id, email, status, clinic_id, clinics(name)')
      .eq('id', invitationId)
      .maybeSingle()

    if (!invitation) return NextResponse.json({ error: 'Invitation not found' }, { status: 404 })
    if (invitation.status === 'accepted') {
      return NextResponse.json({ error: 'This invitation was already accepted and cannot be resent' }, { status: 409 })
    }
    if (invitation.status === 'cancelled') {
      return NextResponse.json({ error: 'This invitation was revoked. Create a new invitation instead.' }, { status: 409 })
    }

    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    const { data: updated, error: updateErr } = await supabase
      .from('invitations')
      .update({ token_hash: tokenHash, status: 'pending', expires_at: expiresAt.toISOString() })
      .eq('id', invitationId)
      .in('status', ['pending', 'expired'])
      .select('id')
      .maybeSingle()

    if (updateErr || !updated) {
      return NextResponse.json({ error: 'Invitation changed while resending. Reload and try again.' }, { status: 409 })
    }

    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'resend_invitation',
      resource_type: 'invitation',
      resource_id: invitationId,
      clinic_id: invitation.clinic_id,
      metadata: { invitation_id: invitationId, previous_status: invitation.status },
    })

    const clinicName = (invitation as { clinics?: { name?: string } | null }).clinics?.name || 'Clinic'
    return NextResponse.json({
      success: true,
      token,
      inviteUrl: `/invite/${token}`,
      email: invitation.email,
      clinicName,
      expiresAt: expiresAt.toISOString(),
      delivery: 'copy_link',
      message: `New single-use link generated for ${invitation.email}. The previous link no longer works.`,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to resend invitation'
    const status = message.includes('Unauthorized') ? 401 : message.includes('Forbidden') ? 403 : 500
    return NextResponse.json({ error: status === 500 ? 'Failed to resend invitation' : message }, { status })
  }
}
