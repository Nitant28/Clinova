require('dotenv').config({ path: '.env.local' })
const { createClient } = require('@supabase/supabase-js')

async function main() {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  const { data: clinics } = await sb.from('clinics').select('id, name, code')
  console.log('Clinics:', clinics)
  const { data: invs } = await sb.from('invitations').select('id, email, clinic_id, role, status, expires_at, created_at')
  console.log('Invitations:', invs)
  const { data: members } = await sb.from('clinic_members').select('*')
  console.log('Clinic Members:', members)
}
main()
