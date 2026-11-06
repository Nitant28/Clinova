/**
 * Label: mocked integration. POST /api/consultations/[id]/summary — always returns a usable summary:
 * the AI narrative when complete + consented + grounded, otherwise the summary built from the report.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
const complete = jest.fn()
let consented = true
let consultation: Record<string, unknown>

jest.mock('@/lib/db/supabase/server', () => ({ createClient: jest.fn(async () => db.client()) }))
jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-a', clinicId: 'clinic-a', userName: 'Meera Kapoor', clinicName: 'Kapoor ENT' })),
  verifyConsultationAccess: jest.fn(async () => consultation),
}))
jest.mock('@/features/consent/services/consent', () => ({ hasActiveConsent: jest.fn(async () => consented) }))
jest.mock('@/lib/security/audit', () => ({ logAudit: jest.fn(async () => undefined) }))
jest.mock('@/lib/ai/json-llm', () => ({ completeJsonDetailed: (...a: unknown[]) => complete(...a) }))

import { POST } from '@/app/api/consultations/[id]/summary/route'
import { summaryBasis } from '@/features/report/summary'
import { parseReport } from '@/features/report/sop'

const report = {
  chief_complaints: [{ text: 'Left ear pain for 3 days', source: 'transcript' }],
  diagnoses: [{ name: 'Acute otitis media', code: 'H6690', status: 'provisional', source: 'doctor' }],
  prescriptions: [
    { id: 'rx1', name: 'Augmentin 625 Duo Tablet', composition: 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', catalogue: 'indian_medicines_csv', dose: '1 tablet', route: 'Oral', frequency: 'BD', duration: '5 days', instructions: '', dose_source: 'clinician' },
  ],
  follow_up: { text: 'Review after 5 days', source: 'doctor' },
}
const call = (body: unknown) => POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }), { params: { id: 'c1' } })
const ai = (summary: string) => complete.mockResolvedValueOnce({ data: { summary }, provider: 'gemini', model: 'gemini-test', ms: 5 })

beforeEach(() => {
  jest.clearAllMocks()
  consented = true
  consultation = { id: 'c1', patient_id: 'p1', status: 'CLINICAL_ENTRY', consultation_date: '2026-11-06T05:00:00Z' }
  db.tables = { patients: [{ id: 'p1', clinic_id: 'clinic-a', full_name: 'Asha Verma', age: 38, gender: 'female', chief_complaint: 'Ear pain' }] }
})

it('returns the AI narrative when it is grounded in the report', async () => {
  ai('A 38-year-old woman presented with left ear pain for three days. She was diagnosed with acute otitis media and started on Augmentin twice daily for five days, with review after five days.')
  const json = await (await call({ report })).json()
  expect(json.summary).toMatchObject({ source: 'ai', model: 'gemini-test', basis: summaryBasis(parseReport(report)) })
  expect(json.summary.text).toMatch(/acute otitis media/i)
  // Only the report and the patient's own check-in words are sent — never the patient's name.
  const prompt = String(complete.mock.calls[0][1])
  expect(prompt).toContain('Patient: the patient')
  expect(prompt).not.toContain('Asha')
  expect(prompt).toContain('"I am suffering from": Ear pain')
})

it('falls back to the report-built summary when the AI adds a medicine the report does not contain', async () => {
  ai('A woman with acute otitis media was given azithromycin and Augmentin for five days.')
  const json = await (await call({ report })).json()
  expect(json).toMatchObject({ fallback: 'ai_ungrounded', summary: { source: 'template' } })
  expect(json.summary.text).toMatch(/^A 38 y female patient presented with left ear pain/)
})

it('uses the report-built summary without AI when consent is missing or the report is incomplete', async () => {
  consented = false
  expect((await (await call({ report })).json()).fallback).toBe('no_ai_consent')
  consented = true
  expect((await (await call({ report: { ...report, follow_up: null } })).json()).fallback).toBe('report_incomplete')
  expect(complete).not.toHaveBeenCalled()
})

it('never fails when the AI provider does', async () => {
  complete.mockRejectedValueOnce(new Error('timeout'))
  const res = await call({ report })
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({ fallback: 'ai_unavailable', summary: { source: 'template' } })
})

it('refuses signed consultations and requests without a report', async () => {
  expect((await call({})).status).toBe(400)
  consultation.status = 'COMPLETED'
  expect((await call({ report })).status).toBe(409)
})
