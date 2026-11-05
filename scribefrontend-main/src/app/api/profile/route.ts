import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { normalizeRegistrationNumber } from '@/features/auth/registration-number'
import { isMissingColumnError, SCHEMA_OUTDATED } from '@/lib/db/schema-errors'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/profile { fullName?, registrationNumber? } — the signed-in user's own display name and medical
 * registration number. Runs as the user (RLS "own profile update"); privileged columns are untouched.
 */
export async function PATCH(req: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

  const patch: Record<string, unknown> = {}
  if ('fullName' in body) {
    const name = typeof body.fullName === 'string' ? body.fullName.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
    patch.full_name = name || null
  }
  if ('registrationNumber' in body) {
    const reg = normalizeRegistrationNumber(body.registrationNumber)
    if (reg.ok === false) return NextResponse.json({ error: reg.error, code: 'invalid_registration' }, { status: 400 })
    patch.registration_number = reg.value
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })

  const { data, error } = await supabase
    .from('profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', user.id)
    .select('full_name, registration_number')
    .maybeSingle()

  if (isMissingColumnError(error)) return NextResponse.json(SCHEMA_OUTDATED, { status: 503 })
  if (error || !data) return NextResponse.json({ error: 'Could not save your profile. Please try again.' }, { status: 500 })
  return NextResponse.json({ profile: data })
}
