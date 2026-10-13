/**
 * Fail-closed resolver for Gate 1 live media/RLS tests.
 * Never logs URL, keys, or project refs.
 */

export type IsolatedKind = 'local' | 'hosted-isolated'

export type IsolatedTargetResult =
  | { ok: true; kind: IsolatedKind }
  | { ok: false; reason: string }

function originOf(raw: string): string | null {
  try {
    const url = new URL(raw.trim())
    if (!url.protocol.startsWith('http')) return null
    return `${url.protocol}//${url.host}`.toLowerCase()
  } catch {
    return null
  }
}

function hostnameOf(raw: string): string | null {
  try {
    return new URL(raw.trim()).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function resolveIsolatedSupabaseTarget(
  env: NodeJS.Dict<string | undefined> = process.env,
): IsolatedTargetResult {
  const testUrl = (env.TEST_SUPABASE_URL || '').trim()
  if (!testUrl) {
    return { ok: false, reason: 'TEST_SUPABASE_URL is missing' }
  }
  if (/your-project-ref|example\.supabase|changeme/i.test(testUrl)) {
    return { ok: false, reason: 'TEST_SUPABASE_URL is a placeholder' }
  }

  const testOrigin = originOf(testUrl)
  const testHost = hostnameOf(testUrl)
  if (!testOrigin || !testHost) {
    return { ok: false, reason: 'TEST_SUPABASE_URL is not a valid URL' }
  }

  const appUrl = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
  const appOrigin = appUrl ? originOf(appUrl) : null
  if (appOrigin && testOrigin === appOrigin) {
    return { ok: false, reason: 'TEST_SUPABASE_URL matches NEXT_PUBLIC_SUPABASE_URL' }
  }

  const forbidden = (env.FORBIDDEN_SUPABASE_URLS || '')
    .split(',')
    .map((part) => originOf(part))
    .filter((value): value is string => Boolean(value))
  if (forbidden.includes(testOrigin)) {
    return { ok: false, reason: 'TEST_SUPABASE_URL is listed in FORBIDDEN_SUPABASE_URLS' }
  }

  const local = testHost === '127.0.0.1' || testHost === 'localhost'
  if (local) {
    const anon = (env.TEST_SUPABASE_ANON_KEY || '').trim()
    const service = (env.TEST_SUPABASE_SERVICE_ROLE_KEY || '').trim()
    if (!anon || !service) {
      return { ok: false, reason: 'Local target requires TEST_SUPABASE_ANON_KEY and TEST_SUPABASE_SERVICE_ROLE_KEY' }
    }
    return { ok: true, kind: 'local' }
  }

  if ((env.TEST_SUPABASE_ISOLATED || '').trim() !== 'true') {
    return {
      ok: false,
      reason: 'Hosted TEST_SUPABASE_URL requires TEST_SUPABASE_ISOLATED=true (empty project, no real patients)',
    }
  }

  const anon = (env.TEST_SUPABASE_ANON_KEY || '').trim()
  const service = (env.TEST_SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!anon || !service) {
    return { ok: false, reason: 'Hosted isolated target requires TEST_SUPABASE_ANON_KEY and TEST_SUPABASE_SERVICE_ROLE_KEY' }
  }
  if (service === (env.SUPABASE_SERVICE_ROLE_KEY || '').trim()) {
    return { ok: false, reason: 'TEST_SUPABASE_SERVICE_ROLE_KEY must not equal the application SUPABASE_SERVICE_ROLE_KEY' }
  }

  return { ok: true, kind: 'hosted-isolated' }
}

export function assertLiveMediaTestsAllowed(
  env: NodeJS.Dict<string | undefined> = process.env,
): IsolatedTargetResult {
  if ((env.LIVE_MEDIA_RLS || '').trim() !== '1') {
    return { ok: false, reason: 'LIVE_MEDIA_RLS is not 1; live probes stay skipped' }
  }
  return resolveIsolatedSupabaseTarget(env)
}
