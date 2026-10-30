/**
 * GET /api/patient/conditions — public "I am suffering from" suggestions: valid intake link only,
 * curated list first, then the on-disk ICD-10 catalogue, de-duplicated.
 */

jest.mock('@/lib/db/intake', () => ({
  resolveIntakeToken: jest.fn(async (token: string) =>
    token === 'tok-a' ? { intakeLink: { id: 'link-a' }, clinic: { id: 'clinic-a', status: 'active' } } : null,
  ),
}))

import { GET } from '@/app/api/patient/conditions/route'
import { searchCommonConditions } from '@/features/intake/conditions'

const { resolveIntakeToken } = jest.requireMock('@/lib/db/intake')

function get(query: string) {
  return GET(new Request(`http://localhost/api/patient/conditions?${query}`))
}

async function suggestions(query: string) {
  const res = await get(query)
  expect(res.status).toBe(200)
  return ((await res.json()) as { suggestions: string[] }).suggestions
}

describe('GET /api/patient/conditions', () => {
  it('rejects an invalid, expired or missing intake token with 404', async () => {
    expect((await get('token=nope&q=cough')).status).toBe(404)
    expect((await get('q=cough')).status).toBe(404)
    expect(resolveIntakeToken).toHaveBeenCalledWith('nope')
  })

  it('returns nothing for queries shorter than two characters', async () => {
    expect(await suggestions('token=tok-a&q=c')).toEqual([])
    expect(await suggestions('token=tok-a&q=')).toEqual([])
  })

  it('puts the curated conditions first, then fills from ICD-10', async () => {
    const list = await suggestions('token=tok-a&q=co')
    const common = searchCommonConditions('co')
    expect(list[0]).toBe('Cough')
    expect(list.slice(0, common.length)).toEqual(common)
    expect(list.length).toBe(12)
    expect(list.slice(common.length).length).toBeGreaterThan(0)
  })

  it('searches the whole ICD-10 catalogue for diseases outside the curated list', async () => {
    const list = await suggestions('token=tok-a&q=otitis%20media')
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((s) => /otitis media/i.test(s))).toBe(true)
  })

  it('leaves out ICD-10 external causes and health-service factors, which are not conditions', async () => {
    expect(await suggestions('token=tok-a&q=courthouse')).toEqual([])
    expect((await suggestions('token=tok-a&q=cou')).some((s) => /counseling/i.test(s))).toBe(false)
  })

  it('de-duplicates case-insensitively across both sources', async () => {
    const list = await suggestions('token=tok-a&q=covid')
    expect(list[0]).toBe('COVID-19')
    const lower = list.map((s) => s.toLowerCase())
    expect(new Set(lower).size).toBe(lower.length)
  })
})
