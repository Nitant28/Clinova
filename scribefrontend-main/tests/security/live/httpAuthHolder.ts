import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

export function setHttpAuthClient(next: SupabaseClient | null) {
  client = next
}

export async function getHttpAuthClient(): Promise<SupabaseClient> {
  if (client) return client
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
