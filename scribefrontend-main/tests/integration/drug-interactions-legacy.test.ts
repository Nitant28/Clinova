/**
 * Label: mocked integration. The legacy /api/safety/drug-interactions endpoint keeps its response shape
 * but now answers from the prescription-safety engine, so there is a single source of clinical truth.
 */
jest.mock('@/lib/security/auth', () => ({ getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-a', clinicId: 'clinic-a' })) }))
jest.mock('@/features/medications/safety/resolve', () => ({ catalogueResolver: jest.fn(async () => undefined) }))

import { POST } from '@/app/api/safety/drug-interactions/route'

const call = (body: unknown) => POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }))

it('flags a penicillin allergy as major, in the legacy shape', async () => {
  const json = await (await call({ medications: ['Augmentin 625'], allergies: ['Penicillin'] })).json()
  expect(json.warning).toMatch(/Potential interaction/)
  expect(json.interactions).toEqual([expect.objectContaining({ severity: 'major', drugs: ['Augmentin 625'] })])
})

it('checks new medicines against existing ones', async () => {
  const json = await (await call({ medications: ['Diclofenac 50'], existingMedications: ['Warfarin 5 mg'] })).json()
  expect(json.interactions).toEqual([expect.objectContaining({ severity: 'major', drugs: ['Diclofenac 50', 'Warfarin 5 mg'] })])
})

it('returns no warning for a safe list', async () => {
  const json = await (await call({ medications: ['Montair 10'] })).json()
  expect(json).toEqual({ interactions: [], warning: null, warnings: [] })
})
