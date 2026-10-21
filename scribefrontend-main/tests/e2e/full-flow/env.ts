import fs from 'fs'
import path from 'path'

export const GENERATED_DIR = path.join(__dirname, '.generated')
export const MEDIA = {
  audio: path.join(GENERATED_DIR, 'consult.wav'),
  image: path.join(GENERATED_DIR, 'ear-photo.png'),
  consultImage: path.join(GENERATED_DIR, 'otoscopy-photo.png'),
  video: path.join(GENERATED_DIR, 'otoscopy.mp4'),
}
export const FULL_FLOW_PORT = 3400

export type FullFlowEnv = { url: string; anonKey: string; serviceKey: string }

/** Local Supabase credentials from .env.test (the standard `supabase start` demo keys). */
export function loadFullFlowEnv(): FullFlowEnv {
  const file = path.join(process.cwd(), '.env.test')
  const vars: Record<string, string> = {}
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) vars[m[1]] = m[2].replace(/^"|"$/g, '')
    }
  }
  return {
    url: process.env.TEST_SUPABASE_URL || vars.TEST_SUPABASE_URL || '',
    anonKey: process.env.TEST_SUPABASE_ANON_KEY || vars.TEST_SUPABASE_ANON_KEY || '',
    serviceKey: process.env.TEST_SUPABASE_SERVICE_ROLE_KEY || vars.TEST_SUPABASE_SERVICE_ROLE_KEY || '',
  }
}

/** The full flow creates accounts, clinics and patients: it only ever runs against a local Supabase. */
export function assertLocalTarget(env: FullFlowEnv) {
  if (!env.url || !env.anonKey || !env.serviceKey) throw new Error('REFUSING full-flow E2E: TEST_SUPABASE_* missing in .env.test')
  const host = new URL(env.url).hostname
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`REFUSING full-flow E2E: ${host} is not a local Supabase. This test writes accounts and patients.`)
  }
}
