/**
 * Server-side environment validation.
 *
 * Checks required API keys at startup/request time.
 * NEVER logs the actual values — only presence/absence.
 *
 * Usage in route handlers or startup:
 *   const validation = validateServerConfig()
 *   if (!validation.allConfigured) {
 *     // Handle missing configuration
 *   }
 */

export type ConfigStatus = {
  sarvam: 'configured' | 'missing'
  gemini: 'configured' | 'missing'
  supabase: 'configured' | 'missing'
  allConfigured: boolean
  missingKeys: string[]
}

/**
 * Validates that required server-side environment variables are present.
 * Returns structured status without revealing values.
 */
export function validateServerConfig(): ConfigStatus {
  const sarvamKey = process.env.SARVAM_API_KEY?.trim()
  const geminiKey = (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim())
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()

  const sarvam: 'configured' | 'missing' = sarvamKey ? 'configured' : 'missing'
  const gemini: 'configured' | 'missing' = geminiKey ? 'configured' : 'missing'
  const supabaseConfigured = Boolean(supabaseUrl && supabaseKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseKey.includes('your-anon-key'))
  const supabase: 'configured' | 'missing' = supabaseConfigured ? 'configured' : 'missing'

  const missingKeys: string[] = []
  if (sarvam === 'missing') missingKeys.push('SARVAM_API_KEY')
  if (gemini === 'missing') missingKeys.push('GEMINI_API_KEY (or GOOGLE_API_KEY)')
  if (supabase === 'missing') missingKeys.push('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY')

  return {
    sarvam,
    gemini,
    supabase,
    allConfigured: missingKeys.length === 0,
    missingKeys,
  }
}

/**
 * Logs configuration status to server console.
 * Safe to call at startup — never logs values.
 */
export function logConfigStatus(): void {
  const status = validateServerConfig()
  console.info('[MediKiosk Config]')
  console.info(`  Sarvam STT: ${status.sarvam}`)
  console.info(`  Gemini AI:  ${status.gemini}`)
  console.info(`  Supabase:   ${status.supabase}`)
  if (status.missingKeys.length > 0) {
    console.warn(`[MediKiosk Config] Missing: ${status.missingKeys.join(', ')}`)
    console.warn('[MediKiosk Config] The application will run in degraded/preview mode.')
  }
}

/**
 * Throws a server error if a required AI key is missing.
 * Use in API routes that require the key.
 */
export function requireSarvamKey(): void {
  if (!process.env.SARVAM_API_KEY?.trim()) {
    throw new Error('SARVAM_NOT_CONFIGURED: SARVAM_API_KEY is not set on this server')
  }
}

export function requireGeminiKey(): void {
  const key = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()
  if (!key) {
    throw new Error('GEMINI_NOT_CONFIGURED: GEMINI_API_KEY (or GOOGLE_API_KEY) is not set on this server')
  }
}
