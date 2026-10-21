/**
 * /api/reference/icd10/search — catalogue is read from disk on first use (not bundled), auth first.
 */

jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(async () => ({ userId: 'doc-1', clinicId: 'clinic-1', role: 'doctor' })),
}))

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/reference/icd10/search/route'

const { getAuthorizedClinicContext } = jest.requireMock('@/lib/security/auth')

function get(query: string) {
  return GET(new NextRequest(`http://localhost/api/reference/icd10/search?${query}`))
}

describe('GET /api/reference/icd10/search', () => {
  it('rejects unauthenticated callers before returning any codes', async () => {
    getAuthorizedClinicContext.mockRejectedValueOnce(new Error('Unauthorized: Authentication required'))
    const res = await get('q=otitis')
    expect(res.status).toBe(401)
  })

  it('finds codes by name from the on-disk catalogue', async () => {
    const res = await get('q=otitis%20media')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { code: string; name: string }[]
    expect(body.length).toBeGreaterThan(0)
    expect(body.every((e) => /otitis/i.test(e.name))).toBe(true)
  })

  it('matches a code prefix with or without the dot', async () => {
    const [plain, dotted] = await Promise.all([get('q=H660'), get('q=H66.0')])
    const a = (await plain.json()) as { code: string }[]
    const b = (await dotted.json()) as { code: string }[]
    expect(a[0].code.startsWith('H660')).toBe(true)
    expect(b.map((e) => e.code)).toEqual(a.map((e) => e.code))
  })

  it('ranks the requested region first', async () => {
    const res = await get('q=acute&region=throat')
    const body = (await res.json()) as { code: string }[]
    expect(body[0].code).toMatch(/^(J0[2-6]|J3[5-9]|K21|R13|R221|R49)/)
  })

  it('returns an empty list for an empty query', async () => {
    const res = await get('q=')
    expect(await res.json()).toEqual([])
  })
})
