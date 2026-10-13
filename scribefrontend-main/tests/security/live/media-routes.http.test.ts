/**
 * Label: local HTTP + live Supabase
 * Invokes real Next.js route handlers against isolated local Supabase.
 * Cookie adapter is replaced with a JWT-backed supabase-js client (not a Storage/RLS mock).
 */
jest.mock('@/lib/db/supabase/server', () => ({
  createClient: () => require('./httpAuthHolder').getHttpAuthClient(),
}))

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { POST as doctorMediaPost, GET as doctorMediaGet } from '@/app/api/patients/[id]/media/route'
import { POST as intakeMediaPost } from '@/app/api/patient/media/route'
import { GET as mediaGet } from '@/app/api/media/[id]/route'
import { PATIENT_MEDIA_BUCKET } from '@/lib/media/limits'
import { MAX_IMAGE_BYTES } from '@/lib/media/limits'
import { buildMinimalMp4 } from '@/lib/media/video-duration'
import { loadEnvTestFile } from './loadEnvTest'
import { assertLiveMediaTestsAllowed } from './assertIsolatedTarget'
import { setHttpAuthClient } from './httpAuthHolder'

loadEnvTestFile()
const gate = assertLiveMediaTestsAllowed()
if (process.env.LIVE_MEDIA_RLS === '1' && !gate.ok) {
  throw new Error(`REFUSING HTTP media tests: ${'reason' in gate ? gate.reason : 'unsafe target'}`)
}
const describeLive = gate.ok ? describe : describe.skip

const CLINIC_A = '11111111-1111-4111-8111-111111111111'
const CLINIC_B = '22222222-2222-4222-8222-222222222222'
const PASSWORD = 'Gate1-local-only-pass'

function jpegFile(name = 'ear.jpg', size = 64) {
  const buf = Buffer.alloc(size, 0)
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  buf[3] = 0xe0
  return new File([new Uint8Array(buf)], name, { type: 'image/jpeg' })
}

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

async function signInToken(email: string): Promise<string> {
  const anon = createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await anon.auth.signInWithPassword({ email, password: PASSWORD })
  if (error || !data.session?.access_token) throw error ?? new Error('sign-in failed')
  return data.session.access_token
}

async function readJson(res: Response) {
  return { status: res.status, body: await res.json() }
}

describeLive('local HTTP upload routes (live Supabase)', () => {
  let admin: SupabaseClient
  const stamp = Date.now()
  const emails = {
    a: `http-doc-a-${stamp}@example.test`,
    b: `http-doc-b-${stamp}@example.test`,
  }
  const userIds: Record<string, string> = {}
  let patientA = ''
  let patientB = ''
  let consultA = ''
  let uploadedMediaId = ''
  let uploadedPath = ''

  beforeAll(async () => {
    bindAppEnvToIsolatedLocal()
    admin = service()
    await admin.from('clinics').upsert(
      [
        { id: CLINIC_A, name: 'Test Clinic A', code: 'TESTA', status: 'active' },
        { id: CLINIC_B, name: 'Test Clinic B', code: 'TESTB', status: 'active' },
      ],
      { onConflict: 'id' },
    )
    for (const [key, email] of Object.entries(emails)) {
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password: PASSWORD,
        email_confirm: true,
      })
      if (error || !data.user) throw error ?? new Error('createUser failed')
      userIds[key] = data.user.id
    }
    await admin.from('profiles').upsert([
      { id: userIds.a, email: emails.a, full_name: 'HTTP Doctor A', role: 'doctor', platform_role: 'none', account_status: 'active' },
      { id: userIds.b, email: emails.b, full_name: 'HTTP Doctor B', role: 'doctor', platform_role: 'none', account_status: 'active' },
    ])
    await admin.from('clinic_members').insert([
      { clinic_id: CLINIC_A, user_id: userIds.a, role: 'doctor' },
      { clinic_id: CLINIC_B, user_id: userIds.b, role: 'doctor' },
    ])
    const pa = await admin
      .from('patients')
      .insert({ clinic_id: CLINIC_A, doctor_id: userIds.a, full_name: 'HTTP Patient A' })
      .select('id')
      .single()
    if (pa.error || !pa.data) throw pa.error ?? new Error('patient A')
    patientA = pa.data.id
    const pb = await admin
      .from('patients')
      .insert({ clinic_id: CLINIC_B, doctor_id: userIds.b, full_name: 'HTTP Patient B' })
      .select('id')
      .single()
    if (pb.error || !pb.data) throw pb.error ?? new Error('patient B')
    patientB = pb.data.id
    const c = await admin
      .from('consultations')
      .insert({ clinic_id: CLINIC_A, patient_id: patientA, doctor_id: userIds.a, status: 'draft' })
      .select('id')
      .single()
    if (c.error || !c.data) throw c.error ?? new Error('consult A')
    consultA = c.data.id
  }, 60_000)

  afterAll(async () => {
    setHttpAuthClient(null)
    if (uploadedMediaId) {
      const row = await admin.from('patient_media').select('storage_path').eq('id', uploadedMediaId).maybeSingle()
      if (row.data?.storage_path) await admin.storage.from(PATIENT_MEDIA_BUCKET).remove([row.data.storage_path])
      await admin.from('patient_media').delete().eq('id', uploadedMediaId)
    }
    if (uploadedPath) await admin.storage.from(PATIENT_MEDIA_BUCKET).remove([uploadedPath])
    if (consultA) await admin.from('consultations').delete().eq('id', consultA)
    if (patientA) await admin.from('patients').delete().eq('id', patientA)
    if (patientB) await admin.from('patients').delete().eq('id', patientB)
    for (const id of Object.values(userIds)) {
      await admin.from('clinic_members').delete().eq('user_id', id)
      await admin.auth.admin.deleteUser(id)
    }
  }, 60_000)

  it('unauthenticated doctor upload is denied', async () => {
    setHttpAuthClient(null)
    const form = new FormData()
    form.append('files', jpegFile())
    const res = await doctorMediaPost(new Request('http://127.0.0.1/api/patients/x/media', { method: 'POST', body: form }), {
      params: { id: patientA },
    })
    expect(res.status).toBe(403)
  })

  it('intake upload without token is denied', async () => {
    const form = new FormData()
    form.append('files', jpegFile())
    const res = await intakeMediaPost(new Request('http://127.0.0.1/api/patient/media', { method: 'POST', body: form }))
    const { status, body } = await readJson(res)
    expect(status).toBe(400)
    expect(String(body.error)).toMatch(/token/i)
  })

  it('clinic B cannot upload against clinic A patient', async () => {
    setHttpAuthClient(userClient(await signInToken(emails.b)))
    const before = await admin.from('patient_media').select('id', { count: 'exact', head: true }).eq('patient_id', patientA)
    const form = new FormData()
    form.append('files', jpegFile())
    const res = await doctorMediaPost(new Request('http://127.0.0.1/api/patients/x/media', { method: 'POST', body: form }), {
      params: { id: patientA },
    })
    expect(res.status).toBe(403)
    const after = await admin.from('patient_media').select('id', { count: 'exact', head: true }).eq('patient_id', patientA)
    expect(after.count).toBe(before.count)
  })

  it('rejects malformed, oversized, over-duration video, and client-supplied duration', async () => {
    setHttpAuthClient(userClient(await signInToken(emails.a)))
    const before = await admin.from('patient_media').select('id', { count: 'exact', head: true }).eq('patient_id', patientA)

    const bad = new FormData()
    bad.append('files', new File([new Uint8Array(Buffer.from('not-media'))], 'x.jpg', { type: 'image/jpeg' }))
    expect((await doctorMediaPost(new Request('http://local', { method: 'POST', body: bad }), { params: { id: patientA } })).status).toBe(400)

    const hugeBuf = Buffer.alloc(MAX_IMAGE_BYTES + 8, 0)
    hugeBuf[0] = 0xff
    hugeBuf[1] = 0xd8
    hugeBuf[2] = 0xff
    const huge = new FormData()
    huge.append('files', new File([new Uint8Array(hugeBuf)], 'big.jpg', { type: 'image/jpeg' }))
    expect((await doctorMediaPost(new Request('http://local', { method: 'POST', body: huge }), { params: { id: patientA } })).status).toBe(400)

    const longVid = new FormData()
    longVid.append('files', new File([new Uint8Array(buildMinimalMp4(181))], 'long.mp4', { type: 'video/mp4' }))
    expect(
      (await doctorMediaPost(new Request('http://local', { method: 'POST', body: longVid }), { params: { id: patientA } })).status,
    ).toBe(400)

    const claimed = new FormData()
    claimed.append('files', jpegFile())
    claimed.append('duration_seconds', '1')
    const claimedRes = await readJson(
      await doctorMediaPost(new Request('http://local', { method: 'POST', body: claimed }), { params: { id: patientA } }),
    )
    expect(claimedRes.status).toBe(400)
    expect(String(claimedRes.body.error)).toMatch(/duration/)

    const after = await admin.from('patient_media').select('id', { count: 'exact', head: true }).eq('patient_id', patientA)
    expect(after.count).toBe(before.count)
  }, 60_000)

  it('authorized upload associates clinic, patient, and consultation; unauthorized cannot fetch', async () => {
    setHttpAuthClient(userClient(await signInToken(emails.a)))
    const form = new FormData()
    form.append('files', jpegFile('scope.jpg'))
    form.append('consultationId', consultA)
    const posted = await readJson(
      await doctorMediaPost(new Request('http://local', { method: 'POST', body: form }), { params: { id: patientA } }),
    )
    expect(posted.status).toBe(200)
    expect(posted.body.ok).toBe(true)
    uploadedMediaId = posted.body.media[0].id

    const row = await admin
      .from('patient_media')
      .select('clinic_id, patient_id, consultation_id, storage_path')
      .eq('id', uploadedMediaId)
      .single()
    expect(row.data?.clinic_id).toBe(CLINIC_A)
    expect(row.data?.patient_id).toBe(patientA)
    expect(row.data?.consultation_id).toBe(consultA)
    uploadedPath = row.data?.storage_path || ''

    const listed = await readJson(await doctorMediaGet(new Request('http://local'), { params: { id: patientA } }))
    expect(listed.status).toBe(200)
    expect((listed.body.media as { id: string }[]).some((m) => m.id === uploadedMediaId)).toBe(true)

    const allowed = await mediaGet(new Request('http://local'), { params: { id: uploadedMediaId } })
    expect(allowed.status).toBe(302)

    setHttpAuthClient(userClient(await signInToken(emails.b)))
    const denied = await mediaGet(new Request('http://local'), { params: { id: uploadedMediaId } })
    expect([403, 404]).toContain(denied.status)
  }, 60_000)
})
