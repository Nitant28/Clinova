require('dotenv').config({ path: '.env.local' })
const crypto = require('crypto')
const { createClient } = require('@supabase/supabase-js')

async function testInviteFlow() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  
  // 1. Get Nitant Clinic
  const { data: clinic } = await sb.from('clinics').select('id, name').eq('code', 'BLOB').single()
  console.log('Target Clinic:', clinic)

  // 2. Generate raw token and hash
  const rawToken = crypto.randomBytes(32).toString('hex')
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')

  const testEmail = `doctor.test.${Date.now()}@nitantclinic.com`

  console.log('Creating invitation for:', testEmail)
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + 7)

  const { data: inv, error: invErr } = await sb.from('invitations').insert({
    token_hash: tokenHash,
    email: testEmail,
    clinic_id: clinic.id,
    role: 'doctor',
    status: 'pending',
    expires_at: expiresAt.toISOString(),
  }).select().single()

  if (invErr) {
    console.error('Insert error:', invErr)
    return
  }
  console.log('Invitation created successfully in DB, ID:', inv.id)
  console.log('Raw Token:', rawToken)
  console.log('Generated Invite URL: http://localhost:3000/invite/' + rawToken)

  // 3. Test verification by token_hash
  const { data: resolved, error: resolveErr } = await sb
    .from('invitations')
    .select('*, clinics(name)')
    .eq('token_hash', tokenHash)
    .eq('status', 'pending')
    .maybeSingle()

  if (resolveErr || !resolved) {
    console.error('Resolution failed:', resolveErr)
  } else {
    console.log('Verification SUCCEEDED! Resolved Clinic:', resolved.clinics?.name, 'Role:', resolved.role)
  }
}

testInviteFlow()
