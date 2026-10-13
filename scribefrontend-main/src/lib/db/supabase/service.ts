import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { getRequiredPublicEnv } from '@/lib/config/env'

export function createServiceClient() {
  const env = getRequiredPublicEnv()
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? ''
  if (!serviceKey || serviceKey.includes('your-service-role')) {
    throw new Error('MediKiosk Configuration Error: SUPABASE_SERVICE_ROLE_KEY must be configured in environment variables for trusted administrative operations.')
  }
  return createSupabaseClient(env.supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
