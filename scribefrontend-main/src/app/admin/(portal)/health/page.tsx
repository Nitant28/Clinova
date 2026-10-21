import { createServiceClient } from '@/lib/db/supabase/service'
import { getPublicEnv } from '@/lib/config/env'
import { requireSuperAdmin } from '@/lib/security/auth'
import { HealthView, type HealthCheck } from './HealthView'

export const dynamic = 'force-dynamic'

const configured = (...names: string[]) => names.some((n) => Boolean(process.env[n]?.trim()))

async function timed<T>(fn: () => PromiseLike<T>): Promise<{ ms: number; value: T | null; error: string | null }> {
  const started = Date.now()
  try {
    const value = await fn()
    return { ms: Date.now() - started, value, error: null }
  } catch (err) {
    return { ms: Date.now() - started, value: null, error: err instanceof Error ? err.message : 'failed' }
  }
}

export default async function AdminHealthPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()

  const [db, storage] = await Promise.all([
    timed(() => supabase.from('clinics').select('id', { count: 'exact', head: true })),
    timed(() => supabase.storage.listBuckets()),
  ])
  const dbError = db.error ?? (db.value && 'error' in db.value && db.value.error ? db.value.error.message : null)
  const storageError = storage.error ?? (storage.value && storage.value.error ? storage.value.error.message : null)
  const buckets = storage.value?.data?.length ?? 0

  const keyCheck = (key: string, name: string, description: string, icon: HealthCheck['icon'], ok: boolean, missing: string): HealthCheck => ({
    key,
    name,
    description,
    icon,
    status: ok ? 'ok' : 'warn',
    detail: ok ? 'Configured' : missing,
  })

  const checks: HealthCheck[] = [
    {
      key: 'db',
      name: 'Database',
      description: 'PostgreSQL round-trip through Supabase',
      icon: 'database',
      status: dbError ? 'down' : db.ms > 1500 ? 'warn' : 'ok',
      detail: dbError ? 'Query failed' : `${db.ms} ms`,
    },
    {
      key: 'storage',
      name: 'File storage',
      description: 'Private buckets for clinical media',
      icon: 'storage',
      status: storageError ? 'down' : buckets === 0 ? 'warn' : 'ok',
      detail: storageError ? 'Unreachable' : `${buckets} bucket${buckets === 1 ? '' : 's'} · ${storage.ms} ms`,
    },
    keyCheck('auth', 'Authentication', 'Supabase URL, anon key and service role', 'auth', Boolean(getPublicEnv()) && configured('SUPABASE_SERVICE_ROLE_KEY'), 'Missing keys'),
    keyCheck('stt', 'Speech-to-text', 'Sarvam transcription', 'stt', configured('SARVAM_API_KEY'), 'Not configured'),
    keyCheck('ai', 'Clinical AI', 'Gemini drafting and extraction', 'ai', configured('GEMINI_API_KEY', 'GOOGLE_API_KEY'), 'Not configured'),
    keyCheck('ai-fallback', 'AI fallback', 'Groq JSON completion', 'cloud', configured('GROQ_API_KEY'), 'Not configured'),
  ]

  return <HealthView checks={checks} checkedAt={new Date().toISOString()} />
}
