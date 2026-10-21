/**
 * Governance check: every clinic quick-pick diagnosis must exist in the bundled ICD-10-CM 2022
 * catalogue with exactly the stated description (previously several codes were wrong or missing,
 * e.g. "Sensorineural hearing loss" coded as H91.10 Presbycusis).
 */
import icd from '../../data/icd/icd10cm_codes_2022-2.json'
import { ENT_DIFFERENTIALS, differentialsFor } from '@/features/investigations/data/ent-differentials'

const catalogue = new Map((icd as Array<{ code: string; description: string }>).map((e) => [e.code, e.description]))

describe('ENT quick-pick diagnoses', () => {
  it.each(ENT_DIFFERENTIALS.map((d) => [d.id, d.icd10, d.icd10Name]))('%s → %s exists in ICD-10-CM 2022 with matching name', (_id, code, name) => {
    expect(catalogue.has(code)).toBe(true)
    expect(catalogue.get(code)).toBe(name)
  })

  it('has unique ids', () => {
    const ids = ENT_DIFFERENTIALS.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('offers throat diagnoses for the throat region', () => {
    const throat = differentialsFor('throat', [])
    expect(throat.length).toBeGreaterThan(0)
    expect(throat.every((d) => d.region === 'throat' || d.region === 'both')).toBe(true)
  })

  it('orders matches by confirmed symptoms without hiding the rest', () => {
    const all = differentialsFor('throat', [])
    const ordered = differentialsFor('throat', ['voice_change'])
    expect(ordered).toHaveLength(all.length)
    expect(ordered[0].symptoms).toContain('voice_change')
  })
})
