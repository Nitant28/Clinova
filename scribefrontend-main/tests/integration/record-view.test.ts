/**
 * Label: mocked integration. loadRecordView — the patient report page. Profiles are readable only by
 * their owner (RLS), so a colleague's signed report must show its stamped signer, never the viewer.
 */
import { FakeDb } from '../helpers/fake-supabase'
import { loadRecordView } from '@/features/report/server/record-view'

const db = new FakeDb()
const viewer = { userId: 'doc-b', clinicId: 'clinic-a', userName: 'Vikram Rao', clinicName: 'Sunrise ENT Clinic' }

/** Mimics RLS on profiles: a doctor reads only their own row. */
function client() {
  const base = db.client() as unknown as { from: (t: string) => unknown }
  return {
    from: (table: string) => {
      if (table !== 'profiles') return base.from(table)
      const q = db.from('profiles') as unknown as { eq: (c: string, v: string) => unknown }
      return { select: () => ({ eq: (_c: string, id: string) => (q.eq('id', id === viewer.userId ? id : '__denied__') as object) }) }
    },
  } as never
}

const report = (signature: unknown) => ({
  version: 1,
  chief_complaints: [{ text: 'Ear pain', source: 'intake' }],
  diagnoses: [{ name: 'Acute otitis media', code: 'H6690', status: 'final', source: 'doctor' }],
  prescriptions: [],
  no_medication: true,
  follow_up: { text: 'Review after 5 days', source: 'doctor' },
  signature,
})

beforeEach(() => {
  db.tables = {
    patients: [{ id: 'p1', clinic_id: 'clinic-a', full_name: 'Tanmay Rao', age: 30, patient_number: 7, erased_at: null }],
    patient_media: [],
    consents: [],
    profiles: [
      { id: 'doc-a', full_name: 'Meera Kapoor', registration_number: 'MMC 1' },
      { id: 'doc-b', full_name: 'Vikram Rao', registration_number: 'MMC 2' },
    ],
    consultations: [
      {
        id: 'c1',
        patient_id: 'p1',
        clinic_id: 'clinic-a',
        status: 'COMPLETED',
        doctor_id: 'doc-a',
        finalized_by: 'doc-a',
        finalized_at: '2026-10-30T05:00:00Z',
        consultation_date: '2026-10-30T04:30:00Z',
        note_text: 'OPD CONSULTATION REPORT',
        report: report({ doctor_name: 'Meera Kapoor', registration_number: 'MMC 1' }),
      },
    ],
  }
})

it("shows a colleague's signed report under the colleague's name and registration", async () => {
  const view = await loadRecordView(client(), viewer, 'p1')
  expect(view!.meta).toMatchObject({ signed: true, doctorName: 'Meera Kapoor', registrationNumber: 'MMC 1' })
})

it("lists every visit with its consultant summary for the patient's medical history", async () => {
  db.table('consultations')[0].report = { ...report({ doctor_name: 'Meera Kapoor', registration_number: 'MMC 1' }), consultant_summary: { text: 'Ear pain for 3 days; acute otitis media.', source: 'ai', basis: 'b' } }
  db.table('consultations').push({ id: 'c0', patient_id: 'p1', clinic_id: 'clinic-a', status: 'COMPLETED', doctor_id: 'doc-a', consultation_date: '2026-06-01T04:30:00Z', report: null, ai_summary: 'Older visit summary.' })
  const view = await loadRecordView(client(), viewer, 'p1')
  expect(view!.visits.map((v) => v.summary)).toEqual(['Ear pain for 3 days; acute otitis media.', 'Older visit summary.'])
})

it('never shows the viewer as the signer of an unstamped colleague report', async () => {
  db.table('consultations')[0].report = report(null)
  const view = await loadRecordView(client(), viewer, 'p1')
  expect(view!.meta.doctorName).toBeNull()
  expect(view!.meta.registrationNumber).toBeNull()
})

it("uses the viewer's own profile for their own unsigned draft", async () => {
  Object.assign(db.table('consultations')[0], { status: 'CLINICAL_ENTRY', doctor_id: 'doc-b', finalized_by: null, report: report(null) })
  const view = await loadRecordView(client(), viewer, 'p1')
  expect(view!.meta).toMatchObject({ signed: false, doctorName: 'Vikram Rao', registrationNumber: 'MMC 2' })
  expect(view!.reportText).toBeNull()
})
