import { createBrowserClient } from '@supabase/ssr'
import { getRequiredPublicEnv } from '@/lib/config/env'

export function createClient() {
  const env = getRequiredPublicEnv()
  return createBrowserClient(env.supabaseUrl, env.supabaseAnonKey)
}
