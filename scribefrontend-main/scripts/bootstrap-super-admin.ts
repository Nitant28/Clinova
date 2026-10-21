/**
 * Production Super Admin Bootstrap Script
 *
 * Reads deployment secrets from environment variables:
 * - BOOTSTRAP_ADMIN_EMAIL
 * - BOOTSTRAP_ADMIN_PASSWORD
 *
 * Creates or updates the Super Admin user in Supabase Auth,
 * sets profiles.platform_role = 'super_admin', and records an audit log.
 *
 * Usage:
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/bootstrap-super-admin.ts
 *   or: npm run bootstrap:admin
 */

import { createClient } from '@supabase/supabase-js'
import { validateBootstrapAdminEnv } from '../src/lib/config/bootstrap-admin'

async function bootstrapSuperAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim()?.toLowerCase()
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD?.trim()

  if (!supabaseUrl || !serviceKey) {
    console.error('ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in environment variables.')
    process.exit(1)
  }

  const admin = validateBootstrapAdminEnv(process.env)
  if (admin.ok === false) {
    if (admin.code === 'password_too_short') {
      console.error('ERROR: BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters. No default password is used.')
    } else {
      console.error('ERROR: BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be provided as environment variables. No default password is used.')
    }
    process.exit(1)
  }
  if (!email || !password) {
    process.exit(1)
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  console.log('Checking for an existing Super Admin account...')

  const { data: usersData, error: listError } = await supabase.auth.admin.listUsers()
  if (listError) {
    console.error('Failed to list Supabase auth users:', listError.message)
    process.exit(1)
  }

  const existingUser = (usersData.users as Array<{ id: string; email?: string }>).find(
    (u) => u.email?.toLowerCase() === email,
  )
  let userId: string

  if (existingUser) {
    console.log(`Found existing user (ID: ${existingUser.id}). Updating password and ensuring email is confirmed...`)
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
    console.log('Creating new Super Admin auth user...')
    const { data: newUser, error: createError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Platform Administrator' },
    })
    if (createError || !newUser?.user) {
      console.error('Failed to create auth user:', createError?.message)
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

  console.log('SUCCESS: Super Admin account has been bootstrapped in Supabase Auth & PostgreSQL.')
  console.log('Login at /admin/login with the email you set in BOOTSTRAP_ADMIN_EMAIL.')
}

bootstrapSuperAdmin().catch((err) => {
  const message = err instanceof Error ? err.message : 'unknown error'
  console.error('Unhandled bootstrap exception:', message)
  process.exit(1)
})
