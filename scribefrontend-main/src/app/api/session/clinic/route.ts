import { NextResponse } from 'next/server'
import { CLINIC_SELECTION_COOKIE, getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { resolveClinicMembership } from '@/lib/security/clinic-membership'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const ctx = await getAuthorizedClinicContext().catch(() => null)
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: Authentication required' }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const clinicId = typeof body.clinicId === 'string' ? body.clinicId.trim() : ''
    if (!clinicId) {
      return NextResponse.json({ error: 'clinicId is required' }, { status: 400 })
    }

    const { data: memberships, error } = await supabase
      .from('clinic_members')
      .select('clinic_id, role, clinics(id, status)')
      .eq('user_id', user.id)
    if (error) {
      return NextResponse.json({ error: 'Could not load clinic memberships' }, { status: 500 })
    }

    const resolved = resolveClinicMembership(memberships, clinicId)
    const res = NextResponse.json({
      ok: true,
      clinicId: resolved.clinicId,
      role: resolved.role,
      previousClinicId: ctx?.clinicId ?? null,
    })
    res.cookies.set(CLINIC_SELECTION_COOKIE, resolved.clinicId, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 30,
    })
    return res
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not select clinic'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') ? 403 : 400
    return NextResponse.json({ error: message }, { status })
  }
}
