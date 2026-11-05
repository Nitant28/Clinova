/**
 * Label: mocked integration. PATCH /api/profile — the doctor's own display name only; the registration
 * number is administrator-managed and refused here.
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

it('updates the signed-in user’s own name only', async () => {
  const res = await patch({ fullName: '  Dr  Yash   Khanna ' })
  expect(res.status).toBe(200)
  expect(db.table('profiles')[0].full_name).toBe('Dr Yash Khanna')
  expect(db.table('profiles')[1].full_name).toBe('Other')
})

it('refuses to change the registration number — it is managed by the administrator', async () => {
  const res = await patch({ fullName: 'Yash', registrationNumber: '2025/08/09413' })
  expect(res.status).toBe(403)
  expect((await res.json()).code).toBe('admin_managed')
  expect(db.table('profiles')[0]).toMatchObject({ full_name: 'Yash', registration_number: null })
})

it('requires a signed-in user', async () => {
  user = null
  expect((await patch({ fullName: 'Yash' })).status).toBe(401)
})

it('explains an outdated database instead of "try again"', async () => {
  db.onUpdate = () => ({ code: 'PGRST204', message: "Could not find the 'full_name' column" })
  const res = await patch({ fullName: 'Yash K' })
  expect(res.status).toBe(503)
  expect(await res.json()).toMatchObject({ code: 'schema_outdated', error: expect.stringContaining('migrations') })
})
