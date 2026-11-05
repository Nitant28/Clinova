/**
 * Label: mocked integration. PATCH /api/profile — the doctor's own name and registration number:
 * validation, own-row only, and a clear message when the database is missing migration 017.
 */
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
let user: { id: string } | null = { id: 'doc-a' }

jest.mock('@/lib/db/supabase/server', () => ({
  createClient: jest.fn(async () => ({ ...(db.client() as object), auth: { getUser: async () => ({ data: { user } }) } })),
}))

import { PATCH } from '@/app/api/profile/route'

const patch = (body: unknown) => PATCH(new Request('http://localhost/api/profile', { method: 'PATCH', body: JSON.stringify(body) }))

beforeEach(() => {
  user = { id: 'doc-a' }
  db.onUpdate = undefined
  db.tables = {
    profiles: [
      { id: 'doc-a', full_name: 'Yash', registration_number: null, role: 'doctor' },
      { id: 'doc-b', full_name: 'Other', registration_number: 'MMC 9', role: 'doctor' },
    ],
  }
})

it('saves the registration number on the signed-in doctor only', async () => {
  const res = await patch({ registrationNumber: '  2025/08/09413 ' })
  expect(res.status).toBe(200)
  expect((await res.json()).profile).toMatchObject({ registration_number: '2025/08/09413' })
  expect(db.table('profiles')[1].registration_number).toBe('MMC 9')
})

it('validates the number', async () => {
  for (const bad of ['ab', 'x'.repeat(41), 'MMC <1>']) {
    const res = await patch({ registrationNumber: bad })
    expect(res.status).toBe(400)
  }
  expect(db.table('profiles')[0].registration_number).toBeNull()
})

it('requires a signed-in user', async () => {
  user = null
  expect((await patch({ registrationNumber: 'MMC 1' })).status).toBe(401)
})

it('explains an outdated database instead of "try again"', async () => {
  db.onUpdate = () => ({ code: 'PGRST204', message: "Could not find the 'registration_number' column" })
  const res = await patch({ registrationNumber: 'MMC 1' })
  expect(res.status).toBe(503)
  expect(await res.json()).toMatchObject({ code: 'schema_outdated', error: expect.stringContaining('migration 017') })
})
