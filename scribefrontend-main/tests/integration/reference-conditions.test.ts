/**
 * GET /api/reference/conditions — the doctor-side "I am suffering from" / chief-complaint list. Same
 * results as the public check-in list (shared search), but only for a signed-in clinic member.
 */
let signedIn = true

jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => {
    if (!signedIn) throw new Error('Unauthorized')
    return { userId: 'doc-a', clinicId: 'clinic-a' }
  }),
}))
jest.mock('@/lib/db/intake', () => ({ resolveIntakeToken: jest.fn(async () => ({ intakeLink: { id: 'l' }, clinic: { id: 'clinic-a' } })) }))

import { GET } from '@/app/api/reference/conditions/route'
import { GET as publicGET } from '@/app/api/patient/conditions/route'

const get = (q: string) => GET(new Request(`http://localhost/api/reference/conditions?q=${encodeURIComponent(q)}`))

beforeEach(() => {
  signedIn = true
})

it('suggests the same conditions the patient sees at check-in', async () => {
  const res = await get('co')
  expect(res.status).toBe(200)
  const { suggestions } = (await res.json()) as { suggestions: string[] }
  expect(suggestions[0]).toBe('Cough')
  const pub = (await (await publicGET(new Request('http://localhost/api/patient/conditions?token=t&q=co'))).json()) as { suggestions: string[] }
  expect(suggestions).toEqual(pub.suggestions)
})

it('searches the full ICD-10 catalogue and ignores one-letter queries', async () => {
  const { suggestions } = (await (await get('tonsil')).json()) as { suggestions: string[] }
  expect(suggestions.some((s) => /tonsil/i.test(s))).toBe(true)
  expect(((await (await get('t')).json()) as { suggestions: string[] }).suggestions).toEqual([])
})

it('requires a signed-in doctor', async () => {
  signedIn = false
  expect((await get('cough')).status).toBe(401)
})
