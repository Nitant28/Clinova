/**
 * Label: mocked integration
 * Exercises staging, claim, doctor ingest, and compensating cleanup against in-memory fakes.
 * Does not connect to Supabase Storage or Postgres RLS.
 */
import { claimStagedMedia, ingestDoctorMedia, stagePatientMedia } from '@/lib/media/pipeline'
import type { MediaPipelineDeps } from '@/lib/media/pipeline'

jest.mock('@/lib/db/intake', () => ({
  resolveIntakeToken: jest.fn(async (token: string) => {
    if (token === 'expired') return null
    if (token !== 'valid-token') return null
    return {
      intakeLink: { id: '11111111-1111-4111-8111-111111111111', clinic_id: '22222222-2222-4222-8222-222222222222', is_active: true },
      clinic: { id: '22222222-2222-4222-8222-222222222222', status: 'active' },
    }
  }),
}))

function jpegFile(name = 'ear.jpg') {
  const buf = Buffer.alloc(64, 0)
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  const blob = new File([buf], name, { type: 'image/jpeg' })
  return blob
}

function pdfFile() {
  const buf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(24)])
  return new File([buf], 'rx.pdf', { type: 'application/pdf' })
}

function mp4File() {
  const { buildMinimalMp4 } = require('@/lib/media/video-duration') as typeof import('@/lib/media/video-duration')
  return new File([new Uint8Array(buildMinimalMp4(12))], 'scope.mp4', { type: 'video/mp4' })
}

function memoryDb() {
  const tables: Record<string, any[]> = {
    patient_media_staging: [],
    patient_media: [],
    consultations: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        patient_id: '44444444-4444-4444-8444-444444444444',
        clinic_id: '22222222-2222-4222-8222-222222222222',
      },
    ],
  }

  function from(table: string) {
    const state: any = { table, filters: [] as any[], payload: null, op: 'select' }
    const api: any = {
      select() { return api },
      insert(row: any) { state.op = 'insert'; state.payload = row; return api },
      update(row: any) { state.op = 'update'; state.payload = row; return api },
      delete() { state.op = 'delete'; return api },
      eq(col: string, val: unknown) { state.filters.push(['eq', col, val]); return api },
      in(col: string, vals: unknown[]) { state.filters.push(['in', col, vals]); return api },
      is(col: string, val: unknown) { state.filters.push(['is', col, val]); return api },
      maybeSingle: async () => {
        const rows = match()
        return { data: rows[0] ?? null, error: null }
      },
      single: async () => {
        if (state.op === 'insert') {
          const row = { id: `row-${tables[table].length + 1}`, ...state.payload }
          tables[table].push(row)
          return { data: row, error: null }
        }
        const rows = match()
        return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'not found' } }
      },
      then(resolve: any) {
        if (state.op === 'insert') {
          const incoming = Array.isArray(state.payload) ? state.payload : [state.payload]
          const created = incoming.map((row: any) => {
            const next = { id: `row-${tables[table].length + 1}`, ...row }
            tables[table].push(next)
            return next
          })
          return Promise.resolve({ data: created, error: null }).then(resolve)
        }
        return Promise.resolve({ data: match(), error: null }).then(resolve)
      },
    }
    function match() {
      let rows = [...tables[table]]
      for (const f of state.filters) {
        if (f[0] === 'eq') rows = rows.filter((r) => r[f[1]] === f[2])
        if (f[0] === 'in') rows = rows.filter((r) => f[2].includes(r[f[1]]))
        if (f[0] === 'is') rows = rows.filter((r) => r[f[1]] == f[2])
      }
      if (state.op === 'update') {
        rows.forEach((r) => Object.assign(r, state.payload))
      }
      if (state.op === 'delete') {
        const ids = new Set(rows.map((r) => r.id))
        tables[table] = tables[table].filter((r) => !ids.has(r.id))
      }
      return rows
    }
    return api
  }

  return { from, _tables: tables }
}

function mockStore(failUpload = false, failAfterUpload = false) {
  const objects = new Set<string>()
  return {
    objects,
    store: {
      async upload(path: string) {
        if (failUpload) throw new Error('Storage upload failed: boom')
        objects.add(path)
      },
      async remove(path: string) {
        objects.delete(path)
      },
      async signedUrl(path: string) {
        if (!objects.has(path)) throw new Error('missing')
        return `https://signed.example/${path}`
      },
      async createSignedUpload(path: string) {
        return { signedUrl: `https://upload.example/${path}`, token: 'upload-token', path }
      },
      async download(path: string) {
        if (!objects.has(path)) throw new Error('missing')
        const buf = Buffer.alloc(64, 0)
        buf[0] = 0xff
        buf[1] = 0xd8
        buf[2] = 0xff
        return buf
      },
    },
    failPersist: failAfterUpload,
  }
}

describe('media pipeline (mocked integration)', () => {
  it('1. authorized patient intake image upload', async () => {
    const db = memoryDb()
    const { store } = mockStore()
    const deps = { db: db as any, store }
    const media = await stagePatientMedia('valid-token', [jpegFile()], deps)
    expect(media[0].mimeType).toBe('image/jpeg')
    expect(db._tables.patient_media_staging).toHaveLength(1)
  })

  it('2. authorized patient PDF upload', async () => {
    const deps = { db: memoryDb() as any, store: mockStore().store }
    const media = await stagePatientMedia('valid-token', [pdfFile()], deps)
    expect(media[0].mimeType).toBe('application/pdf')
  })

  it('3. authorized patient video upload', async () => {
    const deps = { db: memoryDb() as any, store: mockStore().store }
    const media = await stagePatientMedia('valid-token', [mp4File()], deps)
    expect(media[0].documentType).toBe('clinical_video')
  })

  it('4+5. unsupported and spoofed types rejected', async () => {
    const deps = { db: memoryDb() as any, store: mockStore().store }
    const exe = new File([Buffer.from('MZ')], 'x.exe', { type: 'application/x-msdownload' })
    await expect(stagePatientMedia('valid-token', [exe], deps)).rejects.toThrow(/Unsupported/)
    const jpegBytes = Buffer.alloc(64, 0)
    jpegBytes[0] = 0xff
    jpegBytes[1] = 0xd8
    jpegBytes[2] = 0xff
    const spoof = new File([jpegBytes], 'note.pdf', { type: 'application/pdf' })
    await expect(stagePatientMedia('valid-token', [spoof], deps)).rejects.toThrow(/does not match/)
  })

  it('7. invalid token rejected', async () => {
    const deps = { db: memoryDb() as any, store: mockStore().store }
    await expect(stagePatientMedia('expired', [jpegFile()], deps)).rejects.toThrow(/Invalid, expired/)
  })

  it('8. storage failure is not a success', async () => {
    const { store, objects } = mockStore(true)
    const deps = { db: memoryDb() as any, store }
    await expect(stagePatientMedia('valid-token', [jpegFile()], deps)).rejects.toThrow(/Storage upload failed/)
    expect(objects.size).toBe(0)
  })

  it('9. storage success + db failure cleans the object', async () => {
    const { store, objects } = mockStore()
    const db = memoryDb()
    const orig = db.from.bind(db)
    db.from = (table: string) => {
      const api = orig(table)
      if (table === 'patient_media_staging') {
        return {
          ...api,
          insert() {
            return {
              select() {
                return {
                  single: async () => ({ data: null, error: { message: 'db down' } }),
                }
              },
            }
          },
          select: api.select.bind(api),
          eq: api.eq?.bind(api),
        }
      }
      return api
    }
    const deps = { db: db as any, store }
    await expect(stagePatientMedia('valid-token', [jpegFile()], deps)).rejects.toThrow(/db down/)
    expect(objects.size).toBe(0)
  })

  it('10. doctor upload in own clinic', async () => {
    const db = memoryDb()
    const deps = { db: db as any, store: mockStore().store }
    const created = await ingestDoctorMedia({
      ctx: { userId: 'doc-1', clinicId: '22222222-2222-4222-8222-222222222222', role: 'doctor' },
      patientId: '44444444-4444-4444-8444-444444444444',
      consultationId: '33333333-3333-4333-8333-333333333333',
      files: [jpegFile()],
      deps,
    })
    expect(created[0].source).toBe('doctor')
    expect(db._tables.patient_media[0].clinic_id).toBe('22222222-2222-4222-8222-222222222222')
  })

  it('14. claim associates staging with the patient', async () => {
    const db = memoryDb()
    const deps = { db: db as any, store: mockStore().store }
    const staged = await stagePatientMedia('valid-token', [jpegFile()], deps)
    await claimStagedMedia({
      token: 'valid-token',
      patientId: '44444444-4444-4444-8444-444444444444',
      clinicId: '22222222-2222-4222-8222-222222222222',
      stagingIds: [staged[0].id],
      deps,
    })
    expect(db._tables.patient_media[0].patient_id).toBe('44444444-4444-4444-8444-444444444444')
    expect(db._tables.patient_media[0].source).toBe('patient_intake')
  })
})
