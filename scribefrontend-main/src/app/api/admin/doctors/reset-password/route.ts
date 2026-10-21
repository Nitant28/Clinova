import { NextResponse } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/db/supabase/service'
import { getRequiredPublicEnv } from '@/lib/config/env'
import { requireSuperAdmin } from '@/lib/security/auth'

export const dynamic = 'force-dynamic'

/**
 * Super Admin "reset password" = send the account owner a self-service recovery email.
 *
 * The former behaviour (admin types a new password for any doctor, shown back in plaintext) let a
 * platform administrator sign in as a clinician and read patient records, defeating PHI separation.
 * Setting passwords on behalf of users is therefore refused.
 */
export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    const body = await request.json().catch(() => ({}))
    if (body && typeof body === 'object' && 'password' in body) {
      return NextResponse.json(
        { error: 'Administrators cannot set user passwords. Send a reset email instead.', code: 'password_setting_disabled' },
        { status: 410 },
      )
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 })

    const admin = createServiceClient()
    const { data: profile } = await admin.from('profiles').select('id, platform_role').eq('email', email).maybeSingle()
    if (!profile) return NextResponse.json({ error: 'No account exists for this email. Send an invitation instead.' }, { status: 404 })
    if (profile.platform_role === 'super_admin') {
      return NextResponse.json({ error: 'Use the bootstrap procedure for platform administrator accounts.' }, { status: 409 })
    }

    const env = getRequiredPublicEnv()
    const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin
    const anon = createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey, { auth: { persistSession: false } })
    const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/callback?next=/reset-password` })
    if (error) {
      return NextResponse.json({ error: 'The reset email could not be sent. Check the Supabase email configuration.' }, { status: 502 })
    }

    await admin.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'send_password_reset',
      resource_type: 'system',
      resource_id: profile.id,
      metadata: { target_user: profile.id },
    })

    return NextResponse.json({ success: true, message: `A password reset email was sent to ${email}.` })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to send reset email'
    const status = message.includes('Unauthorized') ? 401 : message.includes('Forbidden') ? 403 : 500
    return NextResponse.json({ error: status === 500 ? 'Failed to send reset email' : message }, { status })
  }
}
