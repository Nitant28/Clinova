/**
 * Label: mocked integration. PATCH /api/consultations/[id] — finalization lock, idempotency,
 * compare-and-swap, validation. In-memory DB; live RLS/trigger behaviour is covered by migration 014
 * and must be re-verified on staging.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
const ctx = { userId: 'doc-a', clinicId: 'clinic-a', role: 'doctor', userName: 'Meera Kapoor', clinicName: 'Kapoor ENT' }

/** A report with every required SOP section filled. */
function completeReport(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    chief_complaints: [{ text: 'Left ear pain for 3 days', source: 'transcript', evidence: 'kaan mein dard teen din se' }],
    past_history: [],
    examination: [{ text: 'Ear: tympanic membrane bulging', source: 'doctor' }],
    diagnoses: [{ name: 'Acute suppurative otitis media, left ear', code: 'H66002', status: 'final', source: 'doctor' }],
    investigations: [],
    procedures: [],
    current_medications: [{ text: 'Paracetamol 500 mg', status: 'stopped', source: 'intake' }],
    prescriptions: [
      { id: 'rx1', name: 'Amoxicillin 500', composition: null, manufacturer: null, catalogue: 'free_text', dose: '500 mg', route: 'Oral', frequency: 'TDS', duration: '5 days', instructions: '', dose_source: 'clinician' },
    ],
    no_medication: false,
    advice: [{ text: 'Keep the ear dry; no water entry', source: 'doctor' }],
    follow_up: { text: 'Review after 5 days', source: 'doctor' },
    red_flags: [],
    draft: { status: 'ai' },
    ...overrides,
  }
}
let staleStatus: string | null = null

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
// Medicines in these tests carry compositions or known names; the 250k-row catalogue is not needed.
jest.mock('@/features/medications/safety/resolve', () => ({ catalogueResolver: jest.fn(async () => undefined) }))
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
        consultation_date: '2026-10-27T05:30:00.000Z',
        report: completeReport(),
        updated_at: 't0',
      },
    ],
    profiles: [{ id: 'doc-a', full_name: 'Meera Kapoor', registration_number: 'MMC 2014/05/1234' }],
    patients: [{ id: 'p1', clinic_id: 'clinic-a', full_name: 'Tanmay Rao', age: 34, gender: 'male', patient_number: 101 }],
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
    const signedNote = db.table('consultations')[0].note_text
    const res = await patch({ note_text: 'tampered' })
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('locked')
    expect((await patch({ report: completeReport({ diagnoses: [] }) })).status).toBe(409)
    expect(db.table('consultations')[0].note_text).toBe(signedNote)
  })

  it('signs only when every required SOP section is filled', async () => {
    const missing = async (report: Record<string, unknown>) => {
      const res = await patch({ status: 'COMPLETED', report })
      expect(res.status).toBe(422)
      const json = await res.json()
      expect(json.code).toBe('report_incomplete')
      return json.missing as string[]
    }
    expect(await missing(completeReport({ chief_complaints: [] }))).toEqual(['chief_complaints'])
    expect(await missing(completeReport({ diagnoses: [] }))).toEqual(['diagnoses'])
    expect(await missing(completeReport({ follow_up: null }))).toEqual(['follow_up'])
    expect(await missing(completeReport({ prescriptions: [] }))).toEqual(['prescriptions'])
    // A prescription row needs at least dose and frequency from the doctor.
    const [rx] = completeReport().prescriptions as Array<Record<string, unknown>>
    expect(await missing(completeReport({ prescriptions: [{ ...rx, frequency: '' }] }))).toEqual(['prescriptions'])
    expect(db.table('consultations')[0].status).toBe('CLINICAL_ENTRY')
  })

  it('accepts "no medicines prescribed" in place of a prescription', async () => {
    const res = await patch({ status: 'COMPLETED', report: completeReport({ prescriptions: [], no_medication: true }) })
    expect(res.status).toBe(200)
    expect(db.table('consultations')[0].note_text).toContain('No medicines prescribed')
  })

  it('never blocks signing on the registration number (administrator-managed); prints it only when on file', async () => {
    db.table('profiles')[0].registration_number = null
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(200)
    const row = db.table('consultations')[0]
    expect((row.report as { signature: unknown }).signature).toEqual({ doctor_name: 'Meera Kapoor', registration_number: null })
    expect(String(row.note_text)).not.toContain('Reg. No.')
  })

  it('refuses to sign a consultation without a report', async () => {
    db.table('consultations')[0].report = null
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(422)
    expect((await res.json()).code).toBe('report_incomplete')
  })

  it('writes the signed SOP report text and keeps summary columns in sync', async () => {
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(200)
    const row = db.table('consultations')[0]
    const note = String(row.note_text)
    for (const heading of ['CHIEF COMPLAINT', 'DIAGNOSIS', 'CURRENT MEDICATIONS (RECONCILED)', 'PRESCRIPTION', 'FOLLOW-UP']) expect(note).toContain(heading)
    expect(note).toContain('ICD-10 H66.002')
    expect(note).toContain('Paracetamol 500 mg — STOPPED')
    expect(note).toContain('Reg. No. MMC 2014/05/1234')
    expect(note).toContain('ID #101')
    expect(row).toMatchObject({
      diagnosis_name: 'Acute suppurative otitis media, left ear',
      diagnosis_code: 'H66002',
      diagnosis_status: 'confirmed',
      chief_complaint: 'Left ear pain for 3 days',
      final_conclusion: 'Acute suppurative otitis media, left ear',
    })
    expect(JSON.parse(String(row.current_medications))[0]).toMatchObject({ name: 'Amoxicillin 500', dose: '500 mg' })
  })

  it('stamps who signed into the report, and ignores a signature sent by the client', async () => {
    const forged = { doctor_name: 'Someone Else', registration_number: 'FAKE-1' }
    expect((await patch({ report: completeReport({ signature: forged }) })).status).toBe(200)
    expect((db.table('consultations')[0].report as { signature: unknown }).signature).toBeNull()
    expect((await patch({ status: 'COMPLETED', report: completeReport({ signature: forged }) })).status).toBe(200)
    expect((db.table('consultations')[0].report as { signature: unknown }).signature).toEqual({
      doctor_name: 'Meera Kapoor',
      registration_number: 'MMC 2014/05/1234',
    })
  })

  it('blocks signing on an unjustified HIGH medication alert and records the justification once given', async () => {
    db.table('patients')[0].known_allergies = 'Penicillin (rash)'
    const blocked = await patch({ status: 'COMPLETED' })
    expect(blocked.status).toBe(422)
    const json = await blocked.json()
    expect(json).toMatchObject({ code: 'safety_override_required', missing: ['safety'] })
    expect(json.unresolved_alerts).toEqual([expect.objectContaining({ title: expect.stringMatching(/penicillin/i) })])

    const alertId = json.unresolved_alerts[0].id as string
    const tooShort = completeReport({ safety_overrides: [{ alert_id: alertId, title: 'x', reason: 'ok' }] })
    expect((await patch({ status: 'COMPLETED', report: tooShort })).status).toBe(422)

    const reason = 'Tolerated amoxicillin in 2025; previous rash was to penicillin V'
    const ok = await patch({ status: 'COMPLETED', report: completeReport({ safety_overrides: [{ alert_id: alertId, title: 'forged title', reason }] }) })
    expect(ok.status).toBe(200)
    const row = db.table('consultations')[0]
    const report = row.report as { safety_overrides: Array<{ title: string; reason: string }>; safety_check: { version: string; alerts: unknown[] } }
    expect(report.safety_overrides).toEqual([{ alert_id: alertId, title: expect.stringMatching(/^Allergy: penicillin/), reason }])
    expect(report.safety_check.version).toMatch(/^\d{4}\.\d{2}-\d+$/)
    expect(report.safety_check.alerts).toHaveLength(1)
    expect(String(row.note_text)).toContain(`Safety alert acknowledged: Allergy: penicillin`)
  })

  it('never accepts a safety-check record sent by the client', async () => {
    const forged = { version: '9999', checked_at: 'now', alerts: [] }
    expect((await patch({ report: completeReport({ safety_check: forged }) })).status).toBe(200)
    expect((db.table('consultations')[0].report as { safety_check: unknown }).safety_check).toBeNull()
  })

  it('reports an outdated database clearly instead of a generic failure', async () => {
    db.onUpdate = () => ({ code: 'PGRST204', message: "Could not find the 'report' column of 'consultations' in the schema cache" })
    try {
      const res = await patch({ report: completeReport() })
      expect(res.status).toBe(503)
      expect((await res.json()).code).toBe('schema_outdated')
    } finally {
      db.onUpdate = undefined
    }
  })

  it('always signs with a consultant summary that matches the report, saved for the medical history', async () => {
    const res = await patch({ status: 'COMPLETED' })
    expect(res.status).toBe(200)
    const row = db.table('consultations')[0]
    const summary = (row.report as { consultant_summary: { text: string; source: string } }).consultant_summary
    expect(summary.source).toBe('template')
    expect(summary.text).toMatch(/^A 34 y male patient presented with left ear pain for 3 days\./)
    expect(summary.text).toContain('Acute suppurative otitis media, left ear (final)')
    expect(row.ai_summary).toBe(summary.text)
    expect(row.summary_provider).toBe('template')
    expect(String(row.note_text)).toContain(`CONSULTANT SUMMARY
${summary.text}`)
  })

  it('rebuilds an out-of-date automatic summary at signing but keeps the doctor’s own text', async () => {
    const stale = { text: 'Old summary about otitis externa.', source: 'ai', basis: 'v1-stale', generated_at: 'x' }
    await patch({ status: 'COMPLETED', report: completeReport({ consultant_summary: stale }) })
    expect((db.table('consultations')[0].report as { consultant_summary: { text: string } }).consultant_summary.text).not.toContain('otitis externa')

    db.table('consultations')[0].status = 'CLINICAL_ENTRY'
    db.table('consultations')[0].report = completeReport()
    const mine = { text: 'My own summary of this visit.', source: 'doctor', basis: 'v1-old', generated_at: 'x' }
    await patch({ status: 'COMPLETED', report: completeReport({ consultant_summary: mine }) })
    expect((db.table('consultations')[0].report as { consultant_summary: { text: string } }).consultant_summary.text).toBe('My own summary of this visit.')
  })

  it('saves a draft report and derives the summary columns from it', async () => {
    const res = await patch({ report: completeReport({ diagnoses: [{ name: 'Otitis externa', code: null, status: 'provisional', source: 'transcript' }] }) })
    expect(res.status).toBe(200)
    const row = db.table('consultations')[0]
    expect(row).toMatchObject({ diagnosis_name: 'Otitis externa', diagnosis_code: null, diagnosis_status: 'working', status: 'CLINICAL_ENTRY' })
    expect(row.note_text).toBe('Draft note')
  })

  it('rejects a malformed or oversized report', async () => {
    expect((await patch({ report: 'not an object' })).status).toBe(400)
    expect((await patch({ report: [] })).status).toBe(400)
    expect((await patch({ report: completeReport({ advice: [{ text: 'x'.repeat(250_000) }] }) })).status).toBe(400)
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
