/**
 * Live PHI / Storage checks against isolated local Supabase.
 * Service role is used only to create fixtures. Doctor operations use clinic JWTs.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { CONSULTATION_MEDIA_BUCKET, PATIENT_MEDIA_BUCKET } from '@/lib/media/limits'
import { loadEnvTestFile } from './loadEnvTest'
import { assertLiveMediaTestsAllowed } from './assertIsolatedTarget'

loadEnvTestFile()

const gate = assertLiveMediaTestsAllowed()

if (process.env.LIVE_MEDIA_RLS === '1' && !gate.ok) {
  throw new Error(`REFUSING live PHI tests: ${'reason' in gate ? gate.reason : 'unsafe target'}`)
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

describeLive('Gate 1b live PHI isolation (isolated target only)', () => {
  let admin: SupabaseClient
  const emails = {
    a: `gate1b-doc-a-${Date.now()}@example.test`,
    b: `gate1b-doc-b-${Date.now()}@example.test`,
    sa: `gate1b-sa-${Date.now()}@example.test`,
  }
  const userIds: Record<string, string> = {}
  let patientA = ''
  let patientB = ''
  let consultA = ''
  let consultMediaId = ''
  let patientObjectPath = ''
  let consultObjectPath = ''

  beforeAll(async () => {
    expect(gate.ok).toBe(true)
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

    const pa = await admin
      .from('patients')
      .insert({ clinic_id: CLINIC_A, doctor_id: userIds.a, full_name: 'Synthetic Patient A' })
      .select('id')
      .single()
    if (pa.error || !pa.data) throw pa.error ?? new Error('patient A insert failed')
    patientA = pa.data.id

    const pb = await admin
      .from('patients')
      .insert({ clinic_id: CLINIC_B, doctor_id: userIds.b, full_name: 'Synthetic Patient B' })
      .select('id')
      .single()
    if (pb.error || !pb.data) throw pb.error ?? new Error('patient B insert failed')
    patientB = pb.data.id

    const consult = await admin
      .from('consultations')
      .insert({
        clinic_id: CLINIC_A,
        patient_id: patientA,
        doctor_id: userIds.a,
        status: 'draft',
      })
      .select('id')
      .single()
    if (consult.error || !consult.data) throw consult.error ?? new Error('consultation insert failed')
    consultA = consult.data.id

    patientObjectPath = `${CLINIC_A}/${patientA}/${crypto.randomUUID()}.jpg`
    const upPatient = await admin.storage.from(PATIENT_MEDIA_BUCKET).upload(patientObjectPath, jpegBytes(), {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (upPatient.error) throw upPatient.error

    consultObjectPath = `${CLINIC_A}/${consultA}/${crypto.randomUUID()}.jpg`
    const upConsult = await admin.storage.from(CONSULTATION_MEDIA_BUCKET).upload(consultObjectPath, jpegBytes(), {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (upConsult.error) throw upConsult.error

    const media = await admin
      .from('consultation_media')
      .insert({
        consultation_id: consultA,
        storage_path: consultObjectPath,
        file_name: 'scope.jpg',
        media_type: 'image',
        clinic_id: CLINIC_A,
        patient_id: patientA,
        uploaded_by: userIds.a,
      })
      .select('id')
      .single()
    if (media.error || !media.data) throw media.error ?? new Error('consultation_media insert failed')
    consultMediaId = media.data.id
  }, 60_000)

  afterAll(async () => {
    if (consultMediaId) await admin.from('consultation_media').delete().eq('id', consultMediaId)
    if (consultA) await admin.from('consultations').delete().eq('id', consultA)
    if (patientA) await admin.from('patients').delete().eq('id', patientA)
    if (patientB) await admin.from('patients').delete().eq('id', patientB)
    if (patientObjectPath) await admin.storage.from(PATIENT_MEDIA_BUCKET).remove([patientObjectPath])
    if (consultObjectPath) await admin.storage.from(CONSULTATION_MEDIA_BUCKET).remove([consultObjectPath])
    for (const id of Object.values(userIds)) {
      await admin.from('clinic_members').delete().eq('user_id', id)
      await admin.auth.admin.deleteUser(id)
    }
  }, 60_000)

  describe('patient records', () => {
    it('clinic A doctor can read own-clinic patient and cannot read clinic B', async () => {
      const doc = await signIn(emails.a)
      const own = await doc.from('patients').select('id, full_name, clinic_id').eq('id', patientA)
      expect(own.error).toBeNull()
      expect(own.data).toHaveLength(1)
      expect(own.data?.[0].clinic_id).toBe(CLINIC_A)

      const other = await doc.from('patients').select('id, full_name').eq('id', patientB)
      expect(other.error).toBeNull()
      expect(other.data ?? []).toHaveLength(0)
    })

    it('clinic B doctor cannot update a clinic A patient', async () => {
      const doc = await signIn(emails.b)
      const upd = await doc.from('patients').update({ full_name: 'Hijacked Name' }).eq('id', patientA)
      expect(upd.error).toBeNull()
      expect(upd.data ?? null).toBeNull()
      const { data } = await admin.from('patients').select('full_name').eq('id', patientA).single()
      expect(data?.full_name).toBe('Synthetic Patient A')
    })

    it('Super Admin JWT cannot select patient rows even with a clinic membership', async () => {
      const sa = await signIn(emails.sa)
      const { data } = await sa.from('patients').select('id').eq('id', patientA)
      expect(data ?? []).toHaveLength(0)
    })
  })

  describe('doctor JWT storage (patient-media)', () => {
    it('denies upload, replace, and delete for an authenticated clinic doctor (no storage.objects policies)', async () => {
      const doc = await signIn(emails.a)
      const path = `${CLINIC_A}/${patientA}/${crypto.randomUUID()}.jpg`
      const upload = await doc.storage.from(PATIENT_MEDIA_BUCKET).upload(path, jpegBytes(), {
        contentType: 'image/jpeg',
        upsert: false,
      })
      expect(upload.error).toBeTruthy()

      const replace = await doc.storage.from(PATIENT_MEDIA_BUCKET).upload(patientObjectPath, jpegBytes(), {
        contentType: 'image/jpeg',
        upsert: true,
      })
      expect(replace.error).toBeTruthy()

      const del = await doc.storage.from(PATIENT_MEDIA_BUCKET).remove([patientObjectPath])
      expect(del.error || (del.data && del.data.length === 0)).toBeTruthy()
      const stillThere = await admin.storage.from(PATIENT_MEDIA_BUCKET).download(patientObjectPath)
      expect(stillThere.error).toBeFalsy()
    })

    it('clinic B doctor cannot upload into clinic A prefix', async () => {
      const doc = await signIn(emails.b)
      const upload = await doc.storage.from(PATIENT_MEDIA_BUCKET).upload(
        `${CLINIC_A}/${patientA}/stolen.jpg`,
        jpegBytes(),
        { contentType: 'image/jpeg' },
      )
      expect(upload.error).toBeTruthy()
    })
  })

  describe('consultation-media', () => {
    it('authorized clinic doctor can read own consultation_media metadata', async () => {
      const doc = await signIn(emails.a)
      const { data, error } = await doc.from('consultation_media').select('id, clinic_id, patient_id').eq('id', consultMediaId)
      expect(error).toBeNull()
      expect(data).toHaveLength(1)
      expect(data?.[0].patient_id).toBe(patientA)
    })

    it('other clinic, anonymous, and Super Admin cannot read or download consultation media', async () => {
      const docB = await signIn(emails.b)
      const bMeta = await docB.from('consultation_media').select('id').eq('id', consultMediaId)
      expect(bMeta.data ?? []).toHaveLength(0)
      const bDl = await docB.storage.from(CONSULTATION_MEDIA_BUCKET).download(consultObjectPath)
      expect(bDl.error).toBeTruthy()

      const guest = anon()
      const gMeta = await guest.from('consultation_media').select('id').eq('id', consultMediaId)
      expect(gMeta.data ?? []).toHaveLength(0)
      const gDl = await guest.storage.from(CONSULTATION_MEDIA_BUCKET).download(consultObjectPath)
      expect(gDl.error).toBeTruthy()

      const sa = await signIn(emails.sa)
      const saMeta = await sa.from('consultation_media').select('id').eq('id', consultMediaId)
      expect(saMeta.data ?? []).toHaveLength(0)
    })

    it('clinic doctor JWT cannot upload to the consultation-media bucket', async () => {
      const doc = await signIn(emails.a)
      const upload = await doc.storage.from(CONSULTATION_MEDIA_BUCKET).upload(
        `${CLINIC_A}/${consultA}/jwt.jpg`,
        jpegBytes(),
        { contentType: 'image/jpeg' },
      )
      expect(upload.error).toBeTruthy()
    })

    it('clinic A doctor cannot attach clinic B patient id to clinic A consultation media', async () => {
      const doc = await signIn(emails.a)
      const insert = await doc.from('consultation_media').insert({
        consultation_id: consultA,
        storage_path: `${CLINIC_A}/forged.jpg`,
        file_name: 'forged.jpg',
        media_type: 'image',
        clinic_id: CLINIC_A,
        patient_id: patientB,
        uploaded_by: userIds.a,
      })
      expect(insert.error).toBeTruthy()
    })
  })
})
