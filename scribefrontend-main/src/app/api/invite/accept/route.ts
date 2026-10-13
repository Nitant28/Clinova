import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import crypto from 'crypto'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { token, password, fullName } = body

    if (!token || !password || !fullName) {
      return NextResponse.json({ error: 'Token, password, and full name are required' }, { status: 400 })
    }

    if (typeof password !== 'string' || password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters long' }, { status: 400 })
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex')
    const supabaseAdmin = createServiceClient()

    // 1. Verify invitation by token hash
    const { data: invitation, error: inviteError } = await supabaseAdmin
      .from('invitations')
      .select('*')
      .eq('token_hash', tokenHash)
      .eq('status', 'pending')
      .maybeSingle()

    if (inviteError || !invitation) {
      return NextResponse.json({ error: 'Invalid, already used, or cancelled invitation token' }, { status: 400 })
    }

    if (new Date(invitation.expires_at) < new Date()) {
      await supabaseAdmin.from('invitations').update({ status: 'expired' }).eq('id', invitation.id)
      return NextResponse.json({ error: 'This invitation has expired. Please request a new invitation.' }, { status: 400 })
    }

    // 2. Create user in Supabase Auth, or update password if user already exists
    let userId: string

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: invitation.email.toLowerCase(),
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName.trim(),
      },
    })

    if (authError) {
      if (authError.message?.toLowerCase().includes('already registered')) {
        // Find existing user ID
        const { data: listData } = await supabaseAdmin.auth.admin.listUsers()
        const existing = listData?.users?.find((u: any) => u.email?.toLowerCase() === invitation.email.toLowerCase())
        if (!existing) {
          return NextResponse.json({ error: 'User already exists but could not be resolved' }, { status: 400 })
        }
        userId = existing.id
        // Update password
        await supabaseAdmin.auth.admin.updateUserById(userId, {
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName.trim() },
        })
      } else {
        return NextResponse.json({ error: authError.message || 'Could not create user account' }, { status: 400 })
      }
    } else if (authData?.user) {
      userId = authData.user.id
    } else {
      return NextResponse.json({ error: 'Could not create or resolve user account' }, { status: 400 })
    }

    // 3. Upsert user profile
    await supabaseAdmin.from('profiles').upsert({
      id: userId,
      email: invitation.email.toLowerCase(),
      full_name: fullName.trim(),
      role: invitation.role,
      platform_role: 'none',
      account_status: 'active',
      updated_at: new Date().toISOString(),
    })

    // 4. Create clinic membership
    await supabaseAdmin.from('clinic_members').insert({
      clinic_id: invitation.clinic_id,
      user_id: userId,
      role: invitation.role,
    })

    // 5. Update invitation status to accepted
    await supabaseAdmin
      .from('invitations')
      .update({
        status: 'accepted',
        accepted_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', invitation.id)

    // 6. Record audit log
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: userId,
      actor_role: invitation.role,
      action: 'invitation_accepted',
      resource_type: 'invitation',
      resource_id: invitation.id,
      clinic_id: invitation.clinic_id,
      metadata: { invitation_id: invitation.id, email: invitation.email, role: invitation.role },
    })

    return NextResponse.json({ success: true, message: 'Account activated successfully!' }, { status: 200 })
  } catch (error: any) {
    console.error('Error accepting invitation:', error)
    return NextResponse.json({ error: error?.message || 'Internal Server Error' }, { status: 500 })
  }
}
