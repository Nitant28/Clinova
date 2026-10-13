import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import crypto from 'crypto'

export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    if (context.platformRole !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized: Only platform administrators can manage invitations' }, { status: 403 })
    }

    const body = await request.json()
    const { invitationId } = body

    if (!invitationId) {
      return NextResponse.json({ error: 'invitationId is required' }, { status: 400 })
    }

    const supabase = createServiceClient()

    // 1. Fetch existing invitation
    const { data: invitation, error: fetchErr } = await supabase
      .from('invitations')
      .select('*, clinics(name)')
      .eq('id', invitationId)
      .maybeSingle()

    if (fetchErr || !invitation) {
      return NextResponse.json({ error: 'Invitation not found' }, { status: 404 })
    }

    // 2. Generate a fresh invitation token
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')

    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7)

    // 3. Update the invitation record with the new token hash and expiry
    const { data: updated, error: updateErr } = await supabase
      .from('invitations')
      .update({
        token_hash: tokenHash,
        status: 'pending',
        expires_at: expiresAt.toISOString(),
        created_at: new Date().toISOString(),
      })
      .eq('id', invitationId)
      .select()
      .single()

    if (updateErr) {
      throw updateErr
    }

    // 4. Audit log
    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'resend_invitation',
      resource_type: 'invitation',
      resource_id: invitationId,
      clinic_id: invitation.clinic_id,
      metadata: { invitation_id: invitationId, email: invitation.email, refreshed_at: new Date().toISOString() },
    })

    const inviteUrl = `/invite/${token}`

    return NextResponse.json({
      success: true,
      token,
      inviteUrl,
      email: invitation.email,
      clinicName: (invitation as any).clinics?.name || 'Clinic',
      expiresAt: expiresAt.toISOString(),
      message: `Invitation refreshed for ${invitation.email}`,
    })
  } catch (error: any) {
    console.error('Error resending invitation:', error)
    return NextResponse.json({ error: error?.message || 'Failed to resend invitation' }, { status: 500 })
  }
}
