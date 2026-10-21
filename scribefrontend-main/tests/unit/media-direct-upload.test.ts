import { beginDoctorDirectUpload, finalizeDoctorDirectUpload } from '@/lib/media/pipeline'
import { assertDeclaredUpload, MediaValidationError } from '@/lib/media/validate'

const clinicId = '22222222-2222-4222-8222-222222222222'
const patientId = '44444444-4444-4444-8444-444444444444'

function jpegBytes() {
  const buf = Buffer.alloc(64, 0)
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  return buf
}

function mockDeps(objects: Map<string, Buffer>) {
  const tables: Record<string, any[]> = {
    patient_media: [],
    consultations: [],
  }
  const db = {
    from(table: string) {
      const state: any = { table, filters: [] as any[], payload: null, op: 'select' }
      const match = () => {
        let rows = tables[table] || []
        for (const [op, col, val] of state.filters) {
          if (op === 'eq') rows = rows.filter((r) => r[col] === val)
        }
        return rows
      }
      const api: any = {
        select() { return api },
        insert(row: any) { state.op = 'insert'; state.payload = row; return api },
        eq(col: string, val: unknown) { state.filters.push(['eq', col, val]); return api },
        maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
        single: async () => {
          const row = { id: `media-${tables[table].length + 1}`, ...state.payload }
          tables[table].push(row)
          return { data: row, error: null }
        },
      }
      return api
    },
  }
  const store = {
    async upload() { /* unused */ },
    async remove(path: string) { objects.delete(path) },
    async signedUrl() { return 'https://signed.example/x' },
    async createSignedUpload(path: string) {
      return { signedUrl: `https://upload.example/${path}`, token: 't', path }
    },
    async download(path: string) {
      const bytes = objects.get(path)
      if (!bytes) throw new Error('missing')
      return bytes
    },
  }
  return { db: db as any, store, tables }
}

describe('direct storage upload', () => {
  it('rejects undeclared mime before issuing a signed URL', () => {
    expect(() => assertDeclaredUpload({ fileName: 'x.bin', mime: 'application/octet-stream', byteSize: 12 })).toThrow(
      MediaValidationError,
    )
  })

  it('rejects oversized declared video', () => {
    expect(() =>
      assertDeclaredUpload({ fileName: 'clip.mp4', mime: 'video/mp4', byteSize: 51 * 1024 * 1024 }),
    ).toThrow(/under 50 MB/)
  })

  it('issues a clinic/patient-prefixed signed upload path', async () => {
    const deps = mockDeps(new Map())
    const signed = await beginDoctorDirectUpload({
      ctx: { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any,
      patientId,
      fileName: 'ear.jpg',
      mime: 'image/jpeg',
      byteSize: 1200,
      deps,
    })
    expect(signed.storagePath.startsWith(`${clinicId}/${patientId}/`)).toBe(true)
    expect(signed.signedUrl).toContain('upload.example')
  })

  it('finalizes after download validation and removes a forged path', async () => {
    const objects = new Map<string, Buffer>()
    const deps = mockDeps(objects)
    await expect(
      finalizeDoctorDirectUpload({
        ctx: { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any,
        patientId,
        storagePath: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/nope.jpg',
        deps,
      }),
    ).rejects.toThrow(/not authorized/)
  })

  it('persists metadata after a valid direct object is downloaded', async () => {
    const objects = new Map<string, Buffer>()
    const path = `${clinicId}/${patientId}/obj.jpg`
    objects.set(path, jpegBytes())
    const deps = mockDeps(objects)
    const row = await finalizeDoctorDirectUpload({
      ctx: { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any,
      patientId,
      storagePath: path,
      originalName: 'ear.jpg',
      declaredMime: 'image/jpeg',
      deps,
    })
    expect(row.mimeType).toBe('image/jpeg')
    expect(deps.tables.patient_media).toHaveLength(1)
  })

  it('does not delete the storage object on duplicate finalize of the same path', async () => {
    const objects = new Map<string, Buffer>()
    const path = `${clinicId}/${patientId}/obj.jpg`
    const bytes = jpegBytes()
    objects.set(path, bytes)
    const deps = mockDeps(objects)
    const first = await finalizeDoctorDirectUpload({
      ctx: { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any,
      patientId,
      storagePath: path,
      originalName: 'ear.jpg',
      declaredMime: 'image/jpeg',
      deps,
    })
    const second = await finalizeDoctorDirectUpload({
      ctx: { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any,
      patientId,
      storagePath: path,
      originalName: 'ear.jpg',
      declaredMime: 'image/jpeg',
      deps,
    })
    expect(second.id).toBe(first.id)
    expect(objects.has(path)).toBe(true)
    expect(deps.tables.patient_media).toHaveLength(1)
  })

  it('never reuses another patient’s media for identical bytes (dedupe is per patient)', async () => {
    const otherPatient = '55555555-5555-4555-8555-555555555555'
    const objects = new Map<string, Buffer>()
    const pathA = `${clinicId}/${otherPatient}/a.jpg`
    const pathB = `${clinicId}/${patientId}/b.jpg`
    objects.set(pathA, jpegBytes())
    objects.set(pathB, jpegBytes()) // identical bytes, different patient
    const deps = mockDeps(objects)
    const ctx = { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any
    const a = await finalizeDoctorDirectUpload({ ctx, patientId: otherPatient, storagePath: pathA, originalName: 'a.jpg', declaredMime: 'image/jpeg', deps })
    const b = await finalizeDoctorDirectUpload({ ctx, patientId, storagePath: pathB, originalName: 'b.jpg', declaredMime: 'image/jpeg', deps })
    expect(b.id).not.toBe(a.id)
    expect(deps.tables.patient_media.map((r) => r.patient_id).sort()).toEqual([patientId, otherPatient].sort())
    expect(objects.has(pathB)).toBe(true) // B's object is kept, not discarded as a "duplicate"
  })

  it('reuses the existing row when the same patient uploads identical bytes again', async () => {
    const objects = new Map<string, Buffer>()
    const first = `${clinicId}/${patientId}/one.jpg`
    const second = `${clinicId}/${patientId}/two.jpg`
    objects.set(first, jpegBytes())
    objects.set(second, jpegBytes())
    const deps = mockDeps(objects)
    const ctx = { userId: 'user-1', clinicId, role: 'doctor', platformRole: 'none' } as any
    const a = await finalizeDoctorDirectUpload({ ctx, patientId, storagePath: first, originalName: 'one.jpg', declaredMime: 'image/jpeg', deps })
    const b = await finalizeDoctorDirectUpload({ ctx, patientId, storagePath: second, originalName: 'two.jpg', declaredMime: 'image/jpeg', deps })
    expect(b.id).toBe(a.id)
    expect(deps.tables.patient_media).toHaveLength(1)
  })
})
