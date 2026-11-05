import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { isMissingColumnError, SCHEMA_OUTDATED } from '@/lib/db/schema-errors'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/profile { fullName } — the signed-in user's own display name. Runs as the user (RLS "own
 * profile update"). The medical registration number is managed by the platform administrator
 * (/api/admin/doctors/registration) and cannot be changed here.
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
    return NextResponse.json(
      { error: 'Your registration number is managed by your administrator.', code: 'admin_managed' },
      { status: 403 },
    )
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })

  const { data, error } = await supabase
    .from('profiles')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', user.id)
    .select('full_name')
    .maybeSingle()

  if (isMissingColumnError(error)) return NextResponse.json(SCHEMA_OUTDATED, { status: 503 })
  if (error || !data) return NextResponse.json({ error: 'Could not save your profile. Please try again.' }, { status: 500 })
  return NextResponse.json({ profile: data })
}
