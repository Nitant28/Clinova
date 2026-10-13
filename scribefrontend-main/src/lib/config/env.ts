export type PublicEnv = {
  supabaseUrl: string
  supabaseAnonKey: string
}

export function getPublicEnv(): PublicEnv | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? ''
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? ''
  if (!supabaseUrl || !supabaseAnonKey) return null
  if (supabaseUrl.includes('your-project-ref')) return null
  if (supabaseAnonKey.includes('your-anon-key')) return null
  return { supabaseUrl, supabaseAnonKey }
}

export function getRequiredPublicEnv(): PublicEnv {
  const env = getPublicEnv()
  if (!env) {
    throw new Error(
      'MediKiosk Configuration Error: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in environment variables. Demo/in-memory fallback has been removed.',
    )
  }
  return env
}

export function isSupabaseConfigured(): boolean {
  return getPublicEnv() !== null
}

export function validateProductionEnv(): { valid: boolean; missing: string[] } {
  const missing: string[] = []
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missing.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY')
  if (!process.env.SARVAM_API_KEY) missing.push('SARVAM_API_KEY')
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) missing.push('GEMINI_API_KEY')
  return { valid: missing.length === 0, missing }
}
