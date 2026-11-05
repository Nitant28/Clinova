import { NextResponse } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/db/supabase/service'
import { getRequiredPublicEnv } from '@/lib/config/env'
import crypto from 'crypto'
import { normalizeRegistrationNumber } from '@/features/auth/registration-number'
import { isMissingColumnError } from '@/lib/db/schema-errors'

export const dynamic = 'force-dynamic'

/**
 * Accept a clinic invitation.
 *
 * Security properties:
 * - The invite token is single-use: it is claimed with a conditional update (status pending → accepted),
 *   so two concurrent requests cannot both succeed.
 * - An invite NEVER changes an existing account. If the email already has an account, the caller must
 *   prove ownership with that account's current password; the password, profile role and platform role
 *   are left untouched. (Previously an invite could reset any existing user's password.)
 * - Platform administrators cannot be added to clinics (PHI separation).
 * - Expired / cancelled / used tokens are rejected with a specific state.
 */

const MIN_PASSWORD = 8
const MAX_PASSWORD = 72

function fail(status: number, error: string, code: string) {
  return NextResponse.json({ error, code }, { status })
}

async function verifyExistingPassword(email: string, password: string): Promise<string | null> {
  const env = getRequiredPublicEnv()
  const anon = createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await anon.auth.signInWithPassword({ email, password })
  if (error || !data.user) return null
  await anon.auth.signOut().catch(() => {})
  return data.user.id
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const token = typeof body?.token === 'string' ? body.token.trim() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim().slice(0, 120) : ''
  const registration = normalizeRegistrationNumber(body?.registrationNumber)
  if (registration.ok === false) return fail(400, registration.error, 'invalid_registration')

  if (!token || !password) return fail(400, 'Token and password are required', 'invalid_request')
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    return fail(400, `Password must be ${MIN_PASSWORD}–${MAX_PASSWORD} characters long`, 'weak_password')
  }

  let admin
  try {
    admin = createServiceClient()
  } catch {
    return fail(503, 'Invitations are temporarily unavailable', 'not_configured')
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
  const { data: invitation } = await admin
    .from('invitations')
    .select('id, email, role, status, expires_at, clinic_id, clinics(status)')
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (!invitation) return fail(404, 'This invitation link is not valid.', 'invalid')
  if (invitation.status === 'accepted') return fail(409, 'This invitation has already been used. Sign in instead.', 'accepted')
  if (invitation.status === 'cancelled') return fail(410, 'This invitation was revoked. Ask your administrator for a new one.', 'cancelled')
  if (invitation.status === 'expired' || new Date(invitation.expires_at) < new Date()) {
    if (invitation.status === 'pending') {
      await admin.from('invitations').update({ status: 'expired' }).eq('id', invitation.id).eq('status', 'pending')
    }
    return fail(410, 'This invitation has expired. Ask your administrator to resend it.', 'expired')
  }
  const clinic = Array.isArray(invitation.clinics) ? invitation.clinics[0] : (invitation.clinics as { status?: string } | null)
  if (clinic && clinic.status !== 'active') return fail(409, 'This clinic is not active.', 'clinic_inactive')

  const email = String(invitation.email).trim().toLowerCase()

  const { data: existingProfile } = await admin
    .from('profiles')
    .select('id, platform_role, account_status')
    .eq('email', email)
    .maybeSingle()

  let userId: string
  let createdUserId: string | null = null

  if (existingProfile) {
    if (existingProfile.platform_role === 'super_admin') {
      return fail(409, 'Platform administrator accounts cannot join a clinic.', 'platform_admin')
    }
    if (existingProfile.account_status !== 'active') {
      return fail(403, 'This account is not active. Contact your administrator.', 'account_inactive')
    }
    const verifiedId = await verifyExistingPassword(email, password)
    if (!verifiedId || verifiedId !== existingProfile.id) {
      return fail(401, 'An account already exists for this email. Enter your existing MediKiosk password to join the clinic.', 'existing_account_password')
    }
    userId = existingProfile.id
  } else {
    if (!fullName) return fail(400, 'Full name is required', 'invalid_request')
    // Doctors give their registration number once, at sign-up; it is printed on every report they sign.
    if (invitation.role === 'doctor' && !registration.value) {
      return fail(400, 'Medical registration number is required.', 'registration_required')
    }
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      // The invite link is the only proof of email we have; there is no separate verification email.
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (createError || !created?.user) {
      return fail(409, 'Could not create the account. If you already have one, sign in and ask for a new invite.', 'create_failed')
    }
    userId = created.user.id
    createdUserId = userId
    const profile = {
      id: userId,
      email,
      full_name: fullName,
      role: invitation.role,
      platform_role: 'none',
      account_status: 'active',
      updated_at: new Date().toISOString(),
    }
    let { error: profileError } = await admin.from('profiles').upsert({ ...profile, registration_number: registration.value })
    if (isMissingColumnError(profileError)) {
      // Database older than this code (migration 017 not applied): never block sign-up over it; the doctor
      // is asked for the number again before signing their first report.
      ;({ error: profileError } = await admin.from('profiles').upsert(profile))
    }
    if (profileError) {
      await admin.auth.admin.deleteUser(userId).catch(() => {})
      return fail(500, 'Could not finish setting up the account. Please retry.', 'profile_failed')
    }
  }

  // Single-use claim: only one request can move this invitation out of 'pending'.
  const { data: claimed } = await admin
    .from('invitations')
    .update({ status: 'accepted', accepted_by: userId, updated_at: new Date().toISOString() })
    .eq('id', invitation.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()

  if (!claimed) {
    if (createdUserId) await admin.auth.admin.deleteUser(createdUserId).catch(() => {})
    return fail(409, 'This invitation has already been used.', 'accepted')
  }

  const { error: memberError } = await admin
    .from('clinic_members')
    .insert({ clinic_id: invitation.clinic_id, user_id: userId, role: invitation.role })

  if (memberError && memberError.code !== '23505') {
    // Roll back the claim so the invite can be retried; remove a half-created account.
    await admin.from('invitations').update({ status: 'pending', accepted_by: null }).eq('id', invitation.id)
    if (createdUserId) await admin.auth.admin.deleteUser(createdUserId).catch(() => {})
    return fail(500, 'Could not add you to the clinic. Please retry.', 'membership_failed')
  }

  await admin.from('audit_logs').insert({
    actor_id: userId,
    actor_role: invitation.role,
    action: 'invitation_accepted',
    resource_type: 'invitation',
    resource_id: invitation.id,
    clinic_id: invitation.clinic_id,
    metadata: { invitation_id: invitation.id, role: invitation.role, existing_account: Boolean(existingProfile) },
  })

  return NextResponse.json({
    success: true,
    existingAccount: Boolean(existingProfile),
    message: existingProfile ? 'You have joined the clinic. Sign in to continue.' : 'Account activated. Sign in to continue.',
  })
}
