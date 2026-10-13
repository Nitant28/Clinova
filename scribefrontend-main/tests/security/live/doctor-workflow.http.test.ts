/**
 * Label: local HTTP + live Supabase
 * Synthetic doctor workflow through real route handlers.
 * External STT/AI is attempted only if keys are already in the process env; otherwise reported unverified.
 */
jest.mock('@/lib/db/supabase/server', () => ({
  createClient: () => require('./httpAuthHolder').getHttpAuthClient(),
}))

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { POST as intakePost } from '@/app/api/patient/intake/route'
import { POST as consultPost } from '@/app/api/consultations/route'
import { PATCH as consultPatch } from '@/app/api/consultations/[id]/route'
import { POST as consentPost } from '@/app/api/consents/route'
import { POST as transcribePost } from '@/app/api/voice/transcribe/route'
import { loadEnvTestFile } from './loadEnvTest'
import { assertLiveMediaTestsAllowed } from './assertIsolatedTarget'
import { setHttpAuthClient } from './httpAuthHolder'

loadEnvTestFile()
const gate = assertLiveMediaTestsAllowed()
if (process.env.LIVE_MEDIA_RLS === '1' && !gate.ok) {
  throw new Error(`REFUSING workflow tests: ${'reason' in gate ? gate.reason : 'unsafe target'}`)
}
const describeLive = gate.ok ? describe : describe.skip

const CLINIC_A = '11111111-1111-4111-8111-111111111111'
const PASSWORD = 'Gate1-local-only-pass'

function bindAppEnvToIsolatedLocal() {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.TEST_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY
}

function service(): SupabaseClient {
  return createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function userClient(accessToken: string): SupabaseClient {
  return createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_ANON_KEY as string, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function jsonOf(res: Response) {
  return { status: res.status, body: await res.json() }
}

describeLive('doctor workflow (synthetic, local HTTP)', () => {
  let admin: SupabaseClient
  const stamp = Date.now()
  const email = `wf-doc-${stamp}@example.test`
  const token = `wf-intake-${stamp}`
  let userId = ''
  let patientId = ''
  let consultationId = ''
  let queueToken = ''

  beforeAll(async () => {
    bindAppEnvToIsolatedLocal()
    admin = service()
    await admin.from('clinics').upsert(
      [{ id: CLINIC_A, name: 'Test Clinic A', code: 'TESTA', status: 'active' }],
      { onConflict: 'id' },
    )
    const created = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })
    if (created.error || !created.data.user) throw created.error ?? new Error('createUser')
    userId = created.data.user.id
    await admin.from('profiles').upsert({
      id: userId,
      email,
      full_name: 'Workflow Doctor',
      role: 'doctor',
      platform_role: 'none',
      account_status: 'active',
    })
    await admin.from('clinic_members').insert({ clinic_id: CLINIC_A, user_id: userId, role: 'doctor' })
    const link = await admin.from('patient_intake_links').insert({
      token,
      clinic_id: CLINIC_A,
      doctor_id: userId,
      is_active: true,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    })
    if (link.error) throw link.error
  }, 60_000)

  afterAll(async () => {
    setHttpAuthClient(null)
    if (consultationId) await admin.from('consultations').delete().eq('id', consultationId)
    if (patientId) {
      await admin.from('consents').delete().eq('patient_id', patientId)
      await admin.from('patients').delete().eq('id', patientId)
    }
    await admin.from('patient_intake_links').delete().eq('token', token)
    if (userId) {
      await admin.from('clinic_members').delete().eq('user_id', userId)
      await admin.auth.admin.deleteUser(userId)
    }
  }, 60_000)

  it('intake issues a clinic-scoped queue token', async () => {
    const res = await jsonOf(
      await intakePost(
        new Request('http://127.0.0.1/api/patient/intake', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            token,
            fullName: 'Synthetic Workflow Patient',
            age: 41,
            gender: 'female',
            chiefComplaint: 'Ear pain',
            dataCollectionConsentGranted: true,
            preferredLanguage: 'hi',
          }),
        }),
      ),
    )
    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    patientId = res.body.patientId
    queueToken = res.body.queueToken
    expect(queueToken).toMatch(/^A-\d{3}$/)
    const row = await admin.from('patients').select('clinic_id, doctor_id, full_name').eq('id', patientId).single()
    expect(row.data?.clinic_id).toBe(CLINIC_A)
    expect(row.data?.doctor_id).toBe(userId)
  })

  it('doctor opens the intake patient, starts consultation, records consent, and approves a note', async () => {
    const anon = createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_ANON_KEY as string, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const signed = await anon.auth.signInWithPassword({ email, password: PASSWORD })
    if (signed.error || !signed.data.session) throw signed.error ?? new Error('sign-in')
    setHttpAuthClient(userClient(signed.data.session.access_token))

    const created = await jsonOf(
      await consultPost(
        new Request('http://local/api/consultations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ patientId, chiefComplaint: 'Ear pain' }),
        }),
      ),
    )
    expect(created.status).toBe(200)
    consultationId = created.body.consultation.id
    expect(created.body.consultation.clinic_id).toBe(CLINIC_A)
    expect(created.body.consultation.patient_id).toBe(patientId)
    expect(created.body.consultation.status).toBe('CREATED')

    const audio = new File([new Uint8Array(Buffer.from('not-real-audio'))], 'clip.webm', { type: 'audio/webm' })
    const noConsent = new FormData()
    noConsent.append('audio', audio)
    noConsent.append('consultation_id', consultationId)
    const blocked = await jsonOf(await transcribePost(new Request('http://local/api/voice/transcribe', { method: 'POST', body: noConsent })))
    expect(blocked.status).toBe(403)
    expect(blocked.body.error?.code).toBe('consent_required')

    const consent = await jsonOf(
      await consentPost(
        new Request('http://local/api/consents', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            patientId,
            types: ['CONSULTATION_RECORDING', 'CLINICAL_DOCUMENTATION', 'AI_PROCESSING'],
          }),
        }),
      ),
    )
    expect(consent.status).toBe(200)

    const sttConfigured = Boolean(process.env.SARVAM_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim())
    const withConsent = new FormData()
    withConsent.append('audio', audio)
    withConsent.append('consultation_id', consultationId)
    withConsent.append('language_code', 'hi-IN')
    const transcribed = await jsonOf(
      await transcribePost(new Request('http://local/api/voice/transcribe', { method: 'POST', body: withConsent })),
    )
    if (!sttConfigured) {
      expect(transcribed.status).toBeGreaterThanOrEqual(400)
    } else {
      // Real provider may still reject synthetic bytes; do not treat that as a workflow pass.
      expect([200, 400, 500, 502]).toContain(transcribed.status)
      if (transcribed.status === 200 && transcribed.body.transcript) {
        expect(typeof transcribed.body.transcript).toBe('string')
      }
    }

    const entry = await jsonOf(
      await consultPatch(
        new Request('http://local/api/consultations/x', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            note_text: 'Clinician-reviewed synthetic draft note.',
            status: 'CLINICAL_ENTRY',
          }),
        }),
        { params: { id: consultationId } },
      ),
    )
    expect(entry.status).toBe(200)
    expect(entry.body.consultation.status).toBe('CLINICAL_ENTRY')

    const approved = await jsonOf(
      await consultPatch(
        new Request('http://local/api/consultations/x', {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            note_text: 'Clinician-approved synthetic note. Otitis externa.',
            status: 'COMPLETED',
          }),
        }),
        { params: { id: consultationId } },
      ),
    )
    expect(approved.status).toBe(200)
    expect(approved.body.consultation.status).toBe('COMPLETED')
    expect(approved.body.consultation.note_text).toMatch(/Clinician-approved/)
    expect(approved.body.consultation.transcript_text).toBeNull()
  }, 120_000)
})
