/**
 * Label: mocked integration. POST /api/consultations/[id]/medication-safety — clinic access, patient facts
 * taken from the server (the client cannot hide an allergy), and recognised ingredients in the response.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
let allowed = true

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-a', clinicId: 'clinic-a' })),
  verifyConsultationAccess: jest.fn(async () => {
    if (!allowed) throw new Error('Forbidden: Consultation not found in this clinic')
    return { id: 'c1', patient_id: 'p1', clinic_id: 'clinic-a', status: 'CLINICAL_ENTRY' }
  }),
}))
jest.mock('@/features/medications/safety/resolve', () => ({ catalogueResolver: jest.fn(async () => undefined) }))

import { POST } from '@/app/api/consultations/[id]/medication-safety/route'

const augmentin = { id: 'rx1', name: 'Augmentin 625 Duo Tablet', composition: 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', catalogue: 'indian_medicines_csv', dose: '1', route: 'Oral', frequency: 'BD', duration: '5 days', instructions: '', dose_source: 'clinician' }
const call = (report: unknown) => POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ report }) }), { params: { id: 'c1' } })

beforeEach(() => {
  allowed = true
  process.env.DRUG_LABEL_LOOKUP = 'off'
  db.tables = { patients: [{ id: 'p1', clinic_id: 'clinic-a', age: 34, known_allergies: 'Penicillin' }] }
})

it('flags the allergy recorded on the patient, whatever the client sends', async () => {
  const res = await call({ prescriptions: [augmentin], current_medications: [], past_history: [] })
  expect(res.status).toBe(200)
  const json = await res.json()
  expect(json.alerts).toEqual([expect.objectContaining({ severity: 'HIGH', kind: 'allergy', drugs: ['rx1'] })])
  expect(json.drugs).toEqual([expect.objectContaining({ key: 'rx1', substances: ['amoxicillin', 'clavulanic acid'], route: 'systemic' })])
  expect(json.labels).toBe('disabled')
})

it("denies another clinic's consultation and rejects a missing report", async () => {
  expect((await call(undefined)).status).toBe(400)
  allowed = false
  expect((await call({ prescriptions: [augmentin] })).status).toBe(403)
})
