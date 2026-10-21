/**
 * Label: mocked integration. PATCH /api/consultations/[id] — finalization lock, idempotency,
 * compare-and-swap, validation. In-memory DB; live RLS/trigger behaviour is covered by migration 014
 * and must be re-verified on staging.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
const ctx = { userId: 'doc-a', clinicId: 'clinic-a', role: 'doctor' }
let staleStatus: string | null = null

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ctx),
  verifyConsultationAccess: jest.fn(async (clinicId: string, id: string) => {
    const row = db.table('consultations').find((c) => c.id === id && c.clinic_id === clinicId)
    if (!row) throw new Error('Forbidden: Consultation not found in this clinic')
    // Simulate a reader that saw an older status (concurrent request changed it afterwards).
    return staleStatus ? { ...row, status: staleStatus } : { ...row }
  }),
}))

import { PATCH } from '@/app/api/consultations/[id]/route'

function patch(body: unknown, id = 'c1') {
  return PATCH(new Request('http://localhost', { method: 'PATCH', body: JSON.stringify(body) }), { params: { id } })
}

beforeEach(() => {
  staleStatus = null
  db.tables = {
    consultations: [
      {
        id: 'c1',
        clinic_id: 'clinic-a',
        patient_id: 'p1',
        status: 'CLINICAL_ENTRY',
        diagnosis_name: 'Acute otitis media',
        diagnosis_code: 'H6690',
        note_text: 'Draft note',
        transcript_text: '{"format":"medikiosk_transcript_v1"}',
        updated_at: 't0',
      },
    ],
    audit_logs: [],
  }
})

describe('consultation finalization', () => {
  it('finalizes, clears the raw transcript and records who signed', async () => {
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(200)
    const row = db.table('consultations')[0]
    expect(row.status).toBe('COMPLETED')
    expect(row.transcript_text).toBeNull()
    expect(row.finalized_by).toBe('doc-a')
    expect(typeof row.finalized_at).toBe('string')
    expect(db.table('audit_logs')[0].metadata).toMatchObject({ event: 'consultation_finalized' })
    expect(JSON.stringify(db.table('audit_logs')[0].metadata)).not.toContain('H6690')
  })

  it('treats a repeated finalize as idempotent', async () => {
    await patch({ status: 'COMPLETED' })
    const again = await patch({ status: 'COMPLETED' })
    expect(again.status).toBe(200)
    expect((await again.json()).alreadyFinalized).toBe(true)
  })

  it('locks a finalized record against edits', async () => {
    await patch({ status: 'COMPLETED' })
    const res = await patch({ note_text: 'tampered' })
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('locked')
    expect(db.table('consultations')[0].note_text).toBe('Draft note')
  })

  it('requires a diagnosis and a note before signing', async () => {
    expect((await patch({ status: 'COMPLETED', diagnosis_name: '' })).status).toBe(422)
    expect((await patch({ status: 'COMPLETED', note_text: '', clinical_notes: '' })).status).toBe(422)
    expect(db.table('consultations')[0].status).toBe('CLINICAL_ENTRY')
  })

  it('rejects invalid state transitions', async () => {
    db.table('consultations')[0].status = 'CONSENT_PENDING'
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(409)
  })

  it('does not let a stale edit overwrite a record finalized concurrently', async () => {
    db.table('consultations')[0].status = 'COMPLETED'
    staleStatus = 'CLINICAL_ENTRY'
    const res = await patch({ note_text: 'late edit' })
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('conflict')
    expect(db.table('consultations')[0].note_text).toBe('Draft note')
  })

  it('validates region and diagnosis metadata', async () => {
    expect((await patch({ region: 'elbow' })).status).toBe(400)
    expect((await patch({ diagnosis_status: 'maybe' })).status).toBe(400)
    expect((await patch({ diagnosis_source: 'made_up_catalogue' })).status).toBe(400)
    const ok = await patch({ region: 'throat', diagnosis_status: 'confirmed', diagnosis_source: 'icd10cm_2022' })
    expect(ok.status).toBe(200)
    expect(db.table('consultations')[0]).toMatchObject({ region: 'throat', diagnosis_status: 'confirmed' })
  })

  it('denies another clinic’s consultation', async () => {
    db.table('consultations').push({ id: 'c2', clinic_id: 'clinic-b', status: 'CLINICAL_ENTRY', updated_at: 't' })
    const res = await patch({ note_text: 'x' }, 'c2')
    expect(res.status).toBe(403)
  })
})
