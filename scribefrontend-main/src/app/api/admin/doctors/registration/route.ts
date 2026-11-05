import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { normalizeRegistrationNumber } from '@/features/auth/registration-number'
import { isMissingColumnError, SCHEMA_OUTDATED } from '@/lib/db/schema-errors'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function authStatus(message: string) {
  return message.includes('Forbidden') ? 403 : message.includes('Unauthorized') ? 401 : 500
}

/**
 * PATCH /api/admin/doctors/registration { userId, registrationNumber } — a platform administrator corrects a
 * doctor's medical registration number, or adds it for a doctor onboarded before it was collected. Doctors
 * enter it once at sign-up and cannot change it afterwards. Signed reports keep the number they were signed with.
 */
export async function PATCH(request: Request) {
  try {
    const context = await requireSuperAdmin()
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const userId = typeof body.userId === 'string' ? body.userId : ''
    if (!UUID.test(userId)) return NextResponse.json({ error: 'userId is required' }, { status: 400 })
    const registration = normalizeRegistrationNumber(body.registrationNumber, { required: true })
    if (registration.ok === false) return NextResponse.json({ error: registration.error, code: 'invalid_registration' }, { status: 400 })

    const supabase = createServiceClient()
    const { data: profile, error: readError } = await supabase.from('profiles').select('id, platform_role').eq('id', userId).maybeSingle()
    if (readError) return NextResponse.json({ error: 'Could not load the clinician' }, { status: 500 })
    if (!profile) return NextResponse.json({ error: 'Clinician not found' }, { status: 404 })
    if (profile.platform_role === 'super_admin') return NextResponse.json({ error: 'Platform administrators do not have a registration number' }, { status: 409 })

    const { data, error } = await supabase
      .from('profiles')
      .update({ registration_number: registration.value, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select('id, registration_number')
      .maybeSingle()
    if (isMissingColumnError(error)) return NextResponse.json(SCHEMA_OUTDATED, { status: 503 })
    if (error || !data) return NextResponse.json({ error: 'Could not save the registration number' }, { status: 500 })

    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'update',
      resource_type: 'profile',
      resource_id: userId,
      metadata: { event: 'registration_number_set' },
    })
    return NextResponse.json({ profile: data })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal Server Error'
    const status = authStatus(message)
    return NextResponse.json({ error: status === 500 ? 'Could not save the registration number' : message }, { status })
  }
}
