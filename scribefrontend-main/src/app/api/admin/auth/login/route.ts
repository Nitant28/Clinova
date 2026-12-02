import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { authFailureResponse } from '@/lib/db/supabase/auth-errors'

export async function POST(req: Request) {
  try {
    let body: { email?: unknown; password?: unknown } = {}
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request payload' }, { status: 400 })
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
    }

    const supabase = await createClient()

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (authError || !authData.user) {
      return authFailureResponse(authError, 'Invalid administrator credentials')
    }

    // Verify platform_role === 'super_admin' and account_status === 'active'
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, platform_role, account_status')
      .eq('id', authData.user.id)
      .maybeSingle()

    if (profileError || !profile || profile.platform_role !== 'super_admin') {
      // User is not a platform administrator — sign out and reject with 403
      await supabase.auth.signOut()
      return NextResponse.json(
        { error: 'Forbidden: Access restricted to platform administrators only' },
        { status: 403 },
      )
    }

    if (profile.account_status !== 'active') {
      await supabase.auth.signOut()
      return NextResponse.json(
        { error: `Administrator account is ${profile.account_status}` },
        { status: 403 },
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Super Admin authentication successful',
      redirectTo: '/admin/dashboard',
    })
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Super Admin authentication failed' },
      { status: 500 },
    )
  }
}
