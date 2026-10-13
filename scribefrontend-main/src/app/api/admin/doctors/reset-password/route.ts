import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'

export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    if (context.platformRole !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized: Only platform administrators can reset doctor passwords' }, { status: 403 })
    }

    const body = await request.json()
    const { email, password } = body

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and new password are required' }, { status: 400 })
    }

    if (typeof password !== 'string' || password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters long' }, { status: 400 })
    }

    const supabaseAdmin = createServiceClient()

    // 1. Find profile by email
    const { data: profile, error: profErr } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle()

    let targetUserId = profile?.id

    if (!targetUserId) {
      // Find in auth users
      const { data: authUsers } = await supabaseAdmin.auth.admin.listUsers()
      const found = authUsers?.users?.find((u: any) => u.email?.toLowerCase() === email.trim().toLowerCase())
      if (found) targetUserId = found.id
    }

    if (!targetUserId) {
      // Check if there is a pending invitation for this doctor
      const { data: pendingInv } = await supabaseAdmin
        .from('invitations')
        .select('*')
        .eq('email', email.trim().toLowerCase())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (pendingInv) {
        // Create user directly in Supabase Auth
        const { data: newAuth, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: pendingInv.email.toLowerCase(),
          password,
          email_confirm: true,
          user_metadata: { full_name: pendingInv.email.split('@')[0] },
        })

        if (createErr || !newAuth?.user) {
          throw new Error(createErr?.message || 'Failed to create doctor account')
        }

        targetUserId = newAuth.user.id

        // Upsert profile
        await supabaseAdmin.from('profiles').upsert({
          id: targetUserId,
          email: pendingInv.email.toLowerCase(),
          full_name: pendingInv.email.split('@')[0],
          role: pendingInv.role || 'doctor',
          platform_role: 'none',
          account_status: 'active',
          updated_at: new Date().toISOString(),
        })

        // Add to clinic_members
        if (pendingInv.clinic_id) {
          await supabaseAdmin.from('clinic_members').insert({
            clinic_id: pendingInv.clinic_id,
            user_id: targetUserId,
            role: pendingInv.role || 'doctor',
          })
        }

        // Mark invitation accepted
        await supabaseAdmin
          .from('invitations')
          .update({
            status: 'accepted',
            accepted_by: targetUserId,
            updated_at: new Date().toISOString(),
          })
          .eq('id', pendingInv.id)
      } else {
        return NextResponse.json({ error: `User with email ${email} not found` }, { status: 404 })
      }
    } else {
      // 2. Update password in Supabase Auth for existing user
      const { error: authUpdateErr } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        password,
        email_confirm: true,
      })

      if (authUpdateErr) {
        throw authUpdateErr
      }

      // 3. Ensure profile account_status is active
      await supabaseAdmin
        .from('profiles')
        .update({ account_status: 'active', updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
    }

    // 4. Audit log
    await supabaseAdmin.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'reset_doctor_password',
      resource_type: 'doctor',
      resource_id: targetUserId,
      metadata: { email, reset_by: context.userId, at: new Date().toISOString() },
    })

    return NextResponse.json({
      success: true,
      message: `Password successfully updated for ${email}. Doctor can now log in immediately.`,
    })
  } catch (error: any) {
    console.error('Error resetting doctor password:', error)
    return NextResponse.json({ error: error?.message || 'Failed to reset password' }, { status: 500 })
  }
}
