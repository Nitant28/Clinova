import { COMMON_CONDITIONS, searchCommonConditions } from '@/features/intake/conditions'

describe('COMMON_CONDITIONS', () => {
  it('is a curated, de-duplicated list of plain-English conditions', () => {
    expect(COMMON_CONDITIONS.length).toBeGreaterThanOrEqual(140)
    const lower = COMMON_CONDITIONS.map((c) => c.toLowerCase())
    expect(new Set(lower).size).toBe(lower.length)
    expect(COMMON_CONDITIONS.every((c) => !c.includes(';'))).toBe(true)
    for (const c of ['Cough', 'Fever', 'Sore throat', 'Ear pain', 'Hearing loss', 'Blocked nose', 'Diabetes (sugar)']) {
      expect(COMMON_CONDITIONS).toContain(c)
    }
  })
})

describe('searchCommonConditions', () => {
  it('suggests Cough first for "co"', () => {
    expect(searchCommonConditions('co')[0]).toBe('Cough')
  })

  it('is case-insensitive and ignores surrounding space', () => {
    expect(searchCommonConditions('  COUGH ')).toEqual(searchCommonConditions('cough'))
    expect(searchCommonConditions('cough')[0]).toBe('Cough')
  })

  it('ranks label prefixes, then word prefixes, then substrings', () => {
    const results = searchCommonConditions('ear')
    expect(results[0]).toBe('Ear pain')
    // "Blocked ear" (word prefix) comes before "Hearing loss" (substring only).
    expect(results.indexOf('Blocked ear')).toBeGreaterThan(-1)
    const all = searchCommonConditions('ear', 100)
    expect(all.indexOf('Blocked ear')).toBeLessThan(all.indexOf('Hearing loss'))
  })

  it('matches every query word against word starts', () => {
    expect(searchCommonConditions('thr pa')).toContain('Throat pain')
    expect(searchCommonConditions('sugar')).toEqual(['Diabetes (sugar)'])
  })

  it('honours the limit and returns nothing for an empty query', () => {
    expect(searchCommonConditions('a', 3)).toHaveLength(3)
    expect(searchCommonConditions('e').length).toBeLessThanOrEqual(10)
    expect(searchCommonConditions('')).toEqual([])
    expect(searchCommonConditions('   ')).toEqual([])
    expect(searchCommonConditions('zzzz')).toEqual([])
  })
})
