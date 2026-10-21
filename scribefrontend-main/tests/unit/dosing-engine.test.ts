/**
 * Dosing engine arithmetic and safety gates.
 * The rule below is a FICTIONAL test fixture ("Testamol"), not clinical guidance.
 */
import { calculateDose, findRuleForComposition, validateRule, type DosingRule } from '@/features/medications/dosing/engine'
import { loadApprovedDosingRules } from '@/features/medications/dosing/rules'

const FIXTURE: DosingRule = {
  id: 'test-testamol-liquid',
  ingredients: ['Testamol'],
  route: 'oral',
  formulation: { form: 'liquid', strengthMg: 100, perVolumeMl: 5 },
  dose: { mode: 'mg_per_kg', mgPerKg: 10 },
  frequency: { timesPerDay: 4, label: 'four times a day' },
  limits: { maxSingleDoseMg: 500, maxDailyDoseMg: 2000, minAgeMonths: 3 },
  rounding: { volumeMl: 0.5 },
  requires: ['weight'],
  governance: { approvedBy: 'Test Fixture', approvedAt: '2026-01-01', source: 'unit-test fixture' },
}

describe('validateRule', () => {
  it('accepts a complete, approved rule', () => {
    expect(validateRule(FIXTURE)).toBe(true)
  })

  it('rejects rules without clinical governance', () => {
    expect(validateRule({ ...FIXTURE, governance: { approvedBy: '', approvedAt: '2026-01-01', source: 'x' } })).toBe(false)
    expect(validateRule({ ...FIXTURE, governance: undefined })).toBe(false)
  })

  it('rejects combination products and incoherent numbers', () => {
    expect(validateRule({ ...FIXTURE, ingredients: ['A', 'B'] })).toBe(false)
    expect(validateRule({ ...FIXTURE, formulation: { form: 'liquid', strengthMg: 100 } })).toBe(false)
    expect(validateRule({ ...FIXTURE, limits: { maxSingleDoseMg: 0, maxDailyDoseMg: 10 } })).toBe(false)
    expect(validateRule({ ...FIXTURE, requires: [] })).toBe(false)
  })
})

describe('calculateDose', () => {
  it('calculates mg/kg, converts to volume and rounds to the measurable step', () => {
    const r = calculateDose(FIXTURE, { weightKg: 12.3, ageMonths: 30 })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    // 123 mg → 6.15 ml → rounded to 6.0 ml → 120 mg
    expect(r.volumeMl).toBe(6)
    expect(r.doseMg).toBe(120)
    expect(r.dailyDoseMg).toBe(480)
    expect(r.label).toMatch(/verify/i)
  })

  it('caps at the maximum single dose and says so', () => {
    const r = calculateDose(FIXTURE, { weightKg: 80, ageMonths: 400 })
    expect(r.status).toBe('ok')
    if (r.status !== 'ok') return
    expect(r.doseMg).toBeLessThanOrEqual(500)
    expect(r.cappedBySingleMax).toBe(true)
  })

  it('blocks when the daily maximum would be exceeded', () => {
    const r = calculateDose({ ...FIXTURE, limits: { ...FIXTURE.limits, maxDailyDoseMg: 300 } }, { weightKg: 12, ageMonths: 30 })
    expect(r.status).toBe('blocked')
  })

  it('never assumes missing inputs', () => {
    expect(calculateDose(FIXTURE, { weightKg: null, ageMonths: 30 }).status).toBe('blocked')
    expect(calculateDose(FIXTURE, { weightKg: 12, ageMonths: null }).status).toBe('blocked') // rule has an age bound
  })

  it('enforces age bounds and implausible weights', () => {
    expect(calculateDose(FIXTURE, { weightKg: 5, ageMonths: 1 }).status).toBe('blocked')
    expect(calculateDose(FIXTURE, { weightKg: 900, ageMonths: 30 }).status).toBe('blocked')
  })

  it('refuses an unapproved rule even if the numbers are fine', () => {
    const r = calculateDose({ ...FIXTURE, governance: { approvedBy: '', approvedAt: '', source: '' } }, { weightKg: 12, ageMonths: 30 })
    expect(r.status).toBe('blocked')
  })
})

describe('findRuleForComposition', () => {
  it('matches the exact single-ingredient strength only', () => {
    expect(findRuleForComposition([FIXTURE], 'Testamol (100mg/5ml)')?.id).toBe(FIXTURE.id)
    expect(findRuleForComposition([FIXTURE], 'Testamol (250mg/5ml)')).toBeNull()
    expect(findRuleForComposition([FIXTURE], 'Testamol (100mg)')).toBeNull()
  })

  it('never matches combination products', () => {
    expect(findRuleForComposition([FIXTURE], 'Testamol (100mg/5ml) + Otherine (5mg/5ml)')).toBeNull()
  })
})

describe('shipped dosing rules', () => {
  it('ships with no clinical rules until a clinical owner approves them', async () => {
    const { rules } = await loadApprovedDosingRules()
    expect(rules).toEqual([])
  })
})
