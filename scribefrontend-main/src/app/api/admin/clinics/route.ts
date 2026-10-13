import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'

export async function POST(request: Request) {
  try {
    const context = await requireSuperAdmin()
    
    // Only super_admin can create clinics
    if (context.platformRole !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized: Only platform administrators can create clinics' }, { status: 403 })
    }

    const body = await request.json()
    const name = body.name
    const code = (body.code || body.subdomain || '').toString().trim()
    const address = body.address
    const phone = body.phone

    if (!name || !code) {
      return NextResponse.json({ error: 'Name and code (or subdomain) are required' }, { status: 400 })
    }

    const supabase = createServiceClient()

    // 1. Insert clinic
    const { data: clinic, error: clinicError } = await supabase
      .from('clinics')
      .insert({
        name,
        code: code.toUpperCase(),
        address,
        phone,
        status: 'active'
      })
      .select()
      .single()

    if (clinicError) {
      if (clinicError.code === '23505') { // Unique constraint violation
        return NextResponse.json({ error: 'Clinic code already exists' }, { status: 400 })
      }
      throw clinicError
    }

    // 2. Audit log
    await supabase.from('audit_logs').insert({
      actor_id: context.userId,
      actor_role: 'super_admin',
      action: 'create',
      resource_type: 'clinic',
      resource_id: clinic.id,
      metadata: { clinic_id: clinic.id, name: clinic.name }
    })

    return NextResponse.json({ clinic }, { status: 201 })
  } catch (error: any) {
    const isAuth = error.message?.includes('Unauthorized') || error.message?.includes('Forbidden')
    const status = isAuth ? (error.message.includes('Forbidden') ? 403 : 401) : 500
    console.error('Error creating clinic:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status })
  }
}
