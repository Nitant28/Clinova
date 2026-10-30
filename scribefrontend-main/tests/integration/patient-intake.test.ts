/**
 * Label: mocked integration. Public intake submission: DOB, real history columns, consents recorded from
 * the one-tap "Agree & submit" terms, duplicate/replay handling, queue numbering under concurrency. In-memory DB.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()

jest.mock('@/lib/db/supabase/service', () => ({ createServiceClient: () => db.client() }))
jest.mock('@/lib/media/pipeline', () => ({ claimStagedMedia: jest.fn(async () => undefined) }))

import { POST } from '@/app/api/patient/intake/route'

const body = {
  token: 'tok-a',
  fullName: 'Asha Verma',
  dateOfBirth: '1988-02-14',
  chiefComplaint: 'Gala kharab hai',
  phone: '+91 98765 43210',
  knownAllergies: 'Penicillin',
  currentMedications: 'Telmisartan',
  priorTreatment: 'Salt water gargles',
  dataCollectionConsentGranted: true,
}

function submit(b: unknown) {
  return POST(new Request('http://localhost/api/patient/intake', { method: 'POST', body: JSON.stringify(b) }))
}

beforeEach(() => {
  db.onInsert = undefined
  db.tables = {
    patient_intake_links: [{ id: 'link-a', token: 'tok-a', clinic_id: 'clinic-a', doctor_id: 'doc-a', is_active: true, expires_at: null }],
    clinics: [{ id: 'clinic-a', status: 'active' }],
    patients: [],
    consents: [],
  }
})

describe('public patient intake', () => {
  it('stores DOB (no derived age) and the patient-reported history in real columns', async () => {
    const res = await submit({ ...body, age: 70 })
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.queueToken).toMatch(/^A-\d{3}$/)
    const p = db.table('patients')[0]
    expect(p).toMatchObject({
      date_of_birth: '1988-02-14',
      age: null,
      known_allergies: 'Penicillin',
      reported_medications: 'Telmisartan',
      prior_treatment: 'Salt water gargles',
      clinic_id: 'clinic-a',
    })
  })

  it('stores the "I am suffering from" selections, medicines, allergies and identity fields for the doctor', async () => {
    const res = await submit({ ...body, chiefComplaint: 'Cough; Ear pain; Fever', gender: 'female' })
    expect(res.status).toBe(200)
    expect(db.table('patients')[0]).toMatchObject({
      full_name: 'Asha Verma',
      date_of_birth: '1988-02-14',
      gender: 'female',
      phone: '+91 98765 43210',
      chief_complaint: 'Cough; Ear pain; Fever',
      reported_medications: 'Telmisartan',
      known_allergies: 'Penicillin',
      symptoms_description: null,
    })
  })

  it('records every consent the Terms & Conditions cover when the patient taps Agree & submit', async () => {
    await submit(body)
    const consents = db.table('consents')
    expect(consents.map((c) => `${c.consent_type}:${c.purpose}`).sort()).toEqual([
      'AI_PROCESSING:ai_processing',
      'AI_PROCESSING:cross_border_ai',
      'CLINICAL_DOCUMENTATION:clinical_documentation',
      'CONSULTATION_RECORDING:clinical_documentation',
      'PATIENT_DATA_COLLECTION:clinical_documentation',
    ])
    const patientId = db.table('patients')[0].id
    for (const c of consents) {
      expect(c).toMatchObject({
        patient_id: patientId,
        doctor_id: 'doc-a',
        clinic_id: 'clinic-a',
        status: 'active',
        method: 'patient_portal_terms_agree',
        notice_version: 'v2.0-terms',
        scope: { source: 'patient_intake_form', accepted_via: 'agree_and_submit', intake_link_id: 'link-a' },
      })
    }
  })

  it('does not record consent again when a double submission is replayed', async () => {
    await submit(body)
    await submit(body)
    expect(db.table('consents')).toHaveLength(5)
  })

  it('does not report success when the consent record cannot be written', async () => {
    db.onInsert = (table) => (table === 'consents' ? { message: 'violates check constraint' } : null)
    const res = await submit(body)
    expect(res.status).toBe(500)
    expect(db.table('patients')).toHaveLength(0)
  })

  it('rolls the registration back when only some consent rows are written', async () => {
    db.onInsert = (table, row) =>
      table === 'consents' && row.purpose === 'cross_border_ai' ? { message: 'violates check constraint' } : null
    const res = await submit(body)
    expect(res.status).toBe(500)
    expect(db.table('patients')).toHaveLength(0)
  })

  it.each([
    ['no consent', { dataCollectionConsentGranted: false }, /terms & conditions/i],
    ['no complaint', { chiefComplaint: '  ' }, /suffering from/i],
    ['no name', { fullName: '' }, /full name/i],
  ])('rejects a submission with %s and creates nothing', async (_label, override, message) => {
    const res = await submit({ ...body, ...override })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(message)
    expect(db.table('patients')).toHaveLength(0)
    expect(db.table('consents')).toHaveLength(0)
  })

  it('still accepts the optional fields older forms send', async () => {
    const res = await submit({
      ...body,
      email: 'asha@example.com',
      address: 'Andheri West, Mumbai',
      emergencyContact: 'Spouse +91 90000 00000',
      symptomsDescription: 'Pain worse at night',
      symptomDuration: '3 days',
      symptomSeverity: 'Moderate',
    })
    expect(res.status).toBe(200)
    expect(db.table('patients')[0]).toMatchObject({
      email: 'asha@example.com',
      address: 'Andheri West, Mumbai',
      symptom_duration: '3 days',
      symptom_severity: 'Moderate',
    })
  })

  it('does not reveal another patient’s name on a duplicate phone number', async () => {
    db.table('patients').push({ id: 'p0', clinic_id: 'clinic-a', phone: body.phone, full_name: 'Secret Person', erased_at: null, created_at: '2020-01-01', patient_number: 101 })
    const res = await submit({ ...body, fullName: 'Someone Else' })
    expect(res.status).toBe(409)
    expect(JSON.stringify(await res.json())).not.toContain('Secret Person')
  })

  it('replays a double submission instead of creating a second patient', async () => {
    const first = await (await submit(body)).json()
    const second = await (await submit(body)).json()
    expect(second.queueToken).toBe(first.queueToken)
    expect(second.replayed).toBe(true)
    expect(db.table('patients')).toHaveLength(1)
  })

  it('retries the queue number when a concurrent registration took it', async () => {
    db.table('patients').push({ id: 'p0', clinic_id: 'clinic-a', patient_number: 101, full_name: 'X', erased_at: null, created_at: '2020-01-01' })
    let collisions = 0
    db.onInsert = (table, row) => {
      if (table === 'patients' && row.patient_number === 102 && collisions === 0) {
        collisions++
        return { code: '23505', message: 'duplicate key value violates unique constraint "idx_patients_clinic_number"' }
      }
      return null
    }
    const res = await submit({ ...body, phone: undefined })
    expect(res.status).toBe(200)
    expect(collisions).toBe(1)
    expect(db.table('patients').find((p) => p.full_name === 'Asha Verma')?.patient_number).toBe(103)
  })

  it('rejects an invalid or inactive link', async () => {
    const res = await submit({ ...body, token: 'nope' })
    expect(res.status).toBe(404)
  })

  it('rejects a missing DOB and hides internal errors', async () => {
    const res = await submit({ ...body, dateOfBirth: '' })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/date of birth/i)
  })
})
