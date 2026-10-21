import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import crypto from 'crypto'

export const dynamic = 'force-dynamic'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ROLES = ['doctor', 'admin', 'staff']
const INVITE_TTL_DAYS = 7

function authStatus(message: string) {
  return message.includes('Forbidden') ? 403 : message.includes('Unauthorized') ? 401 : 500
}

/**
 * Create a single-use clinic invitation. Delivery is by copy-link only (no email is sent).
 * Any older pending invite for the same email + clinic is cancelled so only one link works.
 */
export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    const body = await request.json().catch(() => ({}))
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const clinicId = typeof body.clinicId === 'string' ? body.clinicId : ''
    const role = typeof body.role === 'string' ? body.role : ''

    if (!EMAIL.test(email)) return NextResponse.json({ error: 'A valid email is required' }, { status: 400 })
    if (!clinicId) return NextResponse.json({ error: 'clinicId is required' }, { status: 400 })
    if (!ROLES.includes(role)) return NextResponse.json({ error: 'role must be doctor, admin, or staff' }, { status: 400 })

    const supabase = createServiceClient()

    const { data: clinic } = await supabase.from('clinics').select('id, status').eq('id', clinicId).maybeSingle()
    if (!clinic) return NextResponse.json({ error: 'Clinic not found' }, { status: 404 })
    if (clinic.status !== 'active') return NextResponse.json({ error: 'Clinic is not active' }, { status: 409 })

    const { data: profile } = await supabase.from('profiles').select('id, platform_role').eq('email', email).maybeSingle()
    if (profile?.platform_role === 'super_admin') {
      return NextResponse.json({ error: 'Platform administrators cannot be invited into a clinic' }, { status: 409 })
    }
    if (profile) {
      const { data: member } = await supabase
        .from('clinic_members')
        .select('id')
        .eq('clinic_id', clinicId)
        .eq('user_id', profile.id)
        .maybeSingle()
      if (member) return NextResponse.json({ error: 'This user is already a member of the clinic' }, { status: 409 })
    }

    await supabase
      .from('invitations')
      .update({ status: 'cancelled' })
      .eq('clinic_id', clinicId)
      .eq('email', email)
      .eq('status', 'pending')

    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)

    const { data: invitation, error: inviteError } = await supabase
      .from('invitations')
      .insert({
        token_hash: tokenHash,
        email,
        clinic_id: clinicId,
        role,
        status: 'pending',
        expires_at: expiresAt.toISOString(),
        created_by: context.userId,
      })
      .select('id, email, clinic_id, role, status, expires_at, created_at')
      .single()

    if (inviteError || !invitation) {
      return NextResponse.json({ error: 'Could not create invitation' }, { status: 500 })
    }

    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'invite',
      resource_type: 'invitation',
      resource_id: invitation.id,
      clinic_id: clinicId,
      metadata: { invitation_id: invitation.id, role },
    })

    // The plaintext token is returned once so the UI can build the link; only its hash is stored.
    return NextResponse.json({ invitation: { ...invitation, token }, delivery: 'copy_link' }, { status: 201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error'
    const status = authStatus(message)
    return NextResponse.json({ error: status === 500 ? 'Could not create invitation' : message }, { status })
  }
}
