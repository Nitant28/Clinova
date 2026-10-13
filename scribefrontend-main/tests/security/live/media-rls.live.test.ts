import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { PATIENT_MEDIA_BUCKET, SIGNED_URL_TTL_SECONDS } from '@/lib/media/limits'
import { assertValidMediaFile, MediaValidationError } from '@/lib/media/validate'
import { loadEnvTestFile } from './loadEnvTest'
import { assertLiveMediaTestsAllowed } from './assertIsolatedTarget'

loadEnvTestFile()

const gate = assertLiveMediaTestsAllowed()

if (process.env.LIVE_MEDIA_RLS === '1' && !gate.ok) {
  throw new Error(`REFUSING live media RLS tests: ${'reason' in gate ? gate.reason : 'unsafe target'}`)
}

const describeLive = gate.ok ? describe : describe.skip

const CLINIC_A = '11111111-1111-4111-8111-111111111111'
const CLINIC_B = '22222222-2222-4222-8222-222222222222'
const PASSWORD = 'Gate1-local-only-pass'

function jpegBytes(): Buffer {
  const buf = Buffer.alloc(64, 0)
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  buf[3] = 0xe0
  return buf
}

function service(): SupabaseClient {
  return createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_SERVICE_ROLE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function anon(): SupabaseClient {
  return createClient(process.env.TEST_SUPABASE_URL as string, process.env.TEST_SUPABASE_ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function signIn(email: string): Promise<SupabaseClient> {
  const client = anon()
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (error) throw error
  return client
}

describeLive('Gate 1 live media security (isolated target only)', () => {
  let admin: SupabaseClient
  const emails = {
    a: `gate1-doc-a-${Date.now()}@example.test`,
    b: `gate1-doc-b-${Date.now()}@example.test`,
    sa: `gate1-sa-${Date.now()}@example.test`,
  }
  const userIds: Record<string, string> = {}
  let patientId = ''
  let mediaId = ''
  let storagePath = ''

  beforeAll(async () => {
    expect(gate.ok).toBe(true)
    if (gate.ok) expect(gate.kind).toBe('local')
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
      { id: userIds.a, email: emails.a, full_name: 'Doctor A', role: 'doctor', platform_role: 'none', account_status: 'active' },
      { id: userIds.b, email: emails.b, full_name: 'Doctor B', role: 'doctor', platform_role: 'none', account_status: 'active' },
      {
        id: userIds.sa,
        email: emails.sa,
        full_name: 'Super Admin',
        role: 'admin',
        platform_role: 'super_admin',
        account_status: 'active',
      },
    ])

    await admin.from('clinic_members').insert([
      { clinic_id: CLINIC_A, user_id: userIds.a, role: 'doctor' },
      { clinic_id: CLINIC_B, user_id: userIds.b, role: 'doctor' },
      { clinic_id: CLINIC_A, user_id: userIds.sa, role: 'admin' },
    ])

    const { data: patient, error: patientError } = await admin
      .from('patients')
      .insert({
        clinic_id: CLINIC_A,
        doctor_id: userIds.a,
        full_name: 'Synthetic Patient A',
      })
      .select('id')
      .single()
    if (patientError || !patient) throw patientError ?? new Error('patient insert failed')
    patientId = patient.id
    storagePath = `${CLINIC_A}/${patientId}/${crypto.randomUUID()}.jpg`

    const bytes = jpegBytes()
    const up = await admin.storage.from(PATIENT_MEDIA_BUCKET).upload(storagePath, bytes, {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (up.error) throw up.error

    const { data: media, error: mediaError } = await admin
      .from('patient_media')
      .insert({
        clinic_id: CLINIC_A,
        patient_id: patientId,
        uploaded_by: userIds.a,
        storage_path: storagePath,
        file_name: 'ear.jpg',
        mime_type: 'image/jpeg',
        file_size: bytes.length,
        document_type: 'clinical_image',
        source: 'doctor',
      })
      .select('id')
      .single()
    if (mediaError || !media) throw mediaError ?? new Error('media insert failed')
    mediaId = media.id
  }, 60_000)

  afterAll(async () => {
    if (storagePath) await admin.storage.from(PATIENT_MEDIA_BUCKET).remove([storagePath])
    if (mediaId) await admin.from('patient_media').delete().eq('id', mediaId)
    if (patientId) await admin.from('patients').delete().eq('id', patientId)
    for (const id of Object.values(userIds)) {
      await admin.from('clinic_members').delete().eq('user_id', id)
      await admin.auth.admin.deleteUser(id)
    }
  }, 60_000)

  it('authorized clinic doctor can read own-clinic media metadata via RLS', async () => {
    const doc = await signIn(emails.a)
    const { data, error } = await doc.from('patient_media').select('id, storage_path, clinic_id').eq('id', mediaId)
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0].id).toBe(mediaId)
    expect(data?.[0].clinic_id).toBe(CLINIC_A)
  })

  it('authorized server path can issue a signed URL and retrieve the object', async () => {
    const { data, error } = await admin.storage.from(PATIENT_MEDIA_BUCKET).createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS)
    expect(error).toBeNull()
    expect(data?.signedUrl).toMatch(/^https?:\/\//)
    const res = await fetch(data!.signedUrl)
    expect(res.ok).toBe(true)
    const body = Buffer.from(await res.arrayBuffer())
    expect(body[0]).toBe(0xff)
    expect(body[1]).toBe(0xd8)
  })

  it('other-clinic doctor cannot read metadata or download the object', async () => {
    const doc = await signIn(emails.b)
    const { data, error } = await doc.from('patient_media').select('id').eq('id', mediaId)
    expect(error).toBeNull()
    expect(data ?? []).toHaveLength(0)
    const dl = await doc.storage.from(PATIENT_MEDIA_BUCKET).download(storagePath)
    expect(dl.error).toBeTruthy()
    const signed = await doc.storage.from(PATIENT_MEDIA_BUCKET).createSignedUrl(storagePath, 30)
    expect(signed.error).toBeTruthy()
  })

  it('unauthenticated client cannot read clinical media or storage objects', async () => {
    const guest = anon()
    const { data, error } = await guest.from('patient_media').select('id').eq('id', mediaId)
    expect(data ?? []).toHaveLength(0)
    expect(error === null || error).toBeTruthy()
    const dl = await guest.storage.from(PATIENT_MEDIA_BUCKET).download(storagePath)
    expect(dl.error).toBeTruthy()
  })

  it('Super Admin cannot select clinical media even with a clinic membership', async () => {
    const sa = await signIn(emails.sa)
    const { data } = await sa.from('patient_media').select('id').eq('id', mediaId)
    expect(data ?? []).toHaveLength(0)
    const dl = await sa.storage.from(PATIENT_MEDIA_BUCKET).download(storagePath)
    expect(dl.error).toBeTruthy()
  })

  it('forged clinic/patient/path identifiers do not grant Storage access', async () => {
    const doc = await signIn(emails.a)
    const forgedPath = `${CLINIC_B}/${patientId}/forged.jpg`
    const dl = await doc.storage.from(PATIENT_MEDIA_BUCKET).download(forgedPath)
    expect(dl.error).toBeTruthy()
    const { data } = await doc.from('patient_media').select('id').eq('id', '00000000-0000-4000-8000-000000000000')
    expect(data ?? []).toHaveLength(0)
    const insert = await doc.from('patient_media').insert({
      clinic_id: CLINIC_B,
      patient_id: patientId,
      uploaded_by: userIds.a,
      storage_path: forgedPath,
      file_name: 'x.jpg',
      mime_type: 'image/jpeg',
      file_size: 10,
      document_type: 'clinical_image',
      source: 'doctor',
    })
    expect(insert.error).toBeTruthy()
  })

  it('invalid credentials do not grant access', async () => {
    const client = anon()
    const { error } = await client.auth.signInWithPassword({ email: emails.a, password: 'wrong-password' })
    expect(error).toBeTruthy()
  })

  it('guessing the storage path as another clinic user does not retrieve the object', async () => {
    const doc = await signIn(emails.b)
    const dl = await doc.storage.from(PATIENT_MEDIA_BUCKET).download(storagePath)
    expect(dl.error).toBeTruthy()
  })

  it('invalid type and oversized files are rejected at the application validation boundary', () => {
    expect(() =>
      assertValidMediaFile({ bytes: Buffer.from('not-a-media-file'), declaredMime: 'image/jpeg', originalName: 'x.jpg' }),
    ).toThrow(MediaValidationError)
    const huge = Buffer.alloc(10 * 1024 * 1024 + 8, 0)
    huge[0] = 0xff
    huge[1] = 0xd8
    huge[2] = 0xff
    expect(() =>
      assertValidMediaFile({ bytes: huge, declaredMime: 'image/jpeg', originalName: 'big.jpg' }),
    ).toThrow(MediaValidationError)
  })

  it('staging table is not writable by clinic JWTs (service-role intake boundary)', async () => {
    const doc = await signIn(emails.a)
    const insert = await doc.from('patient_media_staging').insert({
      clinic_id: CLINIC_A,
      intake_link_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      token_hash: 'x',
      storage_path: `${CLINIC_A}/intake/x.jpg`,
      document_type: 'clinical_image',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    })
    expect(insert.error).toBeTruthy()
  })
})
