require('dotenv').config({ path: '.env.local' })
require('dotenv').config({ path: '.env' })
const { createClient } = require('@supabase/supabase-js')

async function bootstrap() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL || 'admin@medikiosk.internal'
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || 'SuperAdmin@MediKiosk2026!'

  console.log('=== MEDIKIOSK SUPER ADMIN BOOTSTRAP ===')
  console.log('Supabase URL:', supabaseUrl)
  console.log('Target Email:', email)

  if (!supabaseUrl || !serviceKey) {
    console.error('ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local')
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  console.log(`Checking existing account for: ${email}...`)

  const { data: usersData, error: listError } = await supabase.auth.admin.listUsers()
  if (listError) {
    console.error('Failed to list Supabase auth users:', listError.message)
    process.exit(1)
  }

  const existingUser = (usersData.users || []).find(
    (u) => u.email && u.email.toLowerCase() === email.toLowerCase()
  )
  let userId

  if (existingUser) {
    console.log(`Found existing user (ID: ${existingUser.id}). Updating password and ensuring confirmed...`)
    const { error: updateError } = await supabase.auth.admin.updateUserById(existingUser.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Platform Administrator' },
    })
    if (updateError) {
      console.error('Failed to update user password:', updateError.message)
      process.exit(1)
    }
    userId = existingUser.id
  } else {
    console.log(`Creating new Supabase Auth user: ${email}...`)
    const { data: newUser, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Platform Administrator' },
    })
    if (createError || !newUser?.user) {
      console.error('Failed to create auth user:', createError ? createError.message : 'Unknown error')
      process.exit(1)
    }
    userId = newUser.user.id
  }

  console.log(`Setting profiles.platform_role = 'super_admin' for user ${userId}...`)

  const { error: profileError } = await supabase.from('profiles').upsert({
    id: userId,
    email,
    full_name: 'Platform Administrator',
    platform_role: 'super_admin',
    account_status: 'active',
    role: 'admin',
    updated_at: new Date().toISOString(),
  })

  if (profileError) {
    console.error('Failed to upsert Super Admin profile:', profileError.message)
    process.exit(1)
  }

  // Audit log
  await supabase.from('audit_logs').insert({
    actor_id: userId,
    actor_role: 'super_admin',
    action: 'bootstrap_super_admin',
    resource_type: 'profile',
    resource_id: userId,
    metadata: { email },
  })

  console.log('\nSUCCESS! Super Admin provisioned:')
  console.log('User ID:      ', userId)
  console.log('Email:        ', email)
  console.log('Platform Role: super_admin')
  console.log('Account Status: active\n')
}

bootstrap().catch((err) => {
  console.error('Bootstrap fatal error:', err)
  process.exit(1)
})
