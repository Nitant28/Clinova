import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { authFailureResponse } from '@/lib/db/supabase/auth-errors'

export async function POST(req: Request) {
  try {
    let body: { email?: unknown; password?: unknown } = {}
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 })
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
      return authFailureResponse(authError, 'Invalid credentials')
    }

    // Verify profile and clinic membership
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, account_status, platform_role')
      .eq('id', authData.user.id)
      .maybeSingle()

    if (profile && profile.account_status !== 'active') {
      await supabase.auth.signOut()
      return NextResponse.json(
        { error: `Account is ${profile.account_status}. Please contact your clinic administrator.` },
        { status: 403 },
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Login successful',
      redirectTo: profile?.platform_role === 'super_admin' ? '/admin/dashboard' : '/dashboard',
    })
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Authentication service error' },
      { status: 500 },
    )
  }
}
