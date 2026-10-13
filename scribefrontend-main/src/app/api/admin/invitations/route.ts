import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import crypto from 'crypto'

export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    
    if (context.platformRole !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized: Only platform administrators can invite users' }, { status: 403 })
    }

    const body = await request.json()
    const { email, clinicId, role } = body

    if (!email || !clinicId || !role) {
      return NextResponse.json({ error: 'Email, clinicId, and role are required' }, { status: 400 })
    }

    const supabase = createServiceClient()

    // 1. Generate secure token
    const token = crypto.randomBytes(32).toString('hex')
    
    // Hash it for DB storage
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')

    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 7) // 7 days from now

    // 2. Insert invitation
    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .insert({
        token_hash: tokenHash,
        email,
        clinic_id: clinicId,
        role,
        status: 'pending',
        expires_at: expiresAt.toISOString(),
        created_by: context.userId
      })
      .select()
      .single()

    if (inviteError) {
      throw inviteError
    }

    // 3. Audit log
    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'invite',
      resource_type: 'invitation',
      resource_id: invitation.id,
      clinic_id: clinicId,
      metadata: { invitation_id: invitation.id, email, role }
    })

    // Note: We return the PLAINTEXT token here so the UI can construct the invite link.
    // The DB only has the hash.
    return NextResponse.json({ 
      invitation: {
        ...invitation,
        token // inject raw token for the frontend to show once
      } 
    }, { status: 201 })
  } catch (error: any) {
    const isAuth = error.message?.includes('Unauthorized') || error.message?.includes('Forbidden')
    const status = isAuth ? (error.message.includes('Forbidden') ? 403 : 401) : 500
    console.error('Error creating invitation:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status })
  }
}
