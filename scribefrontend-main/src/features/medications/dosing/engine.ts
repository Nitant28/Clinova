/**
 * Dose calculation engine.
 *
 * MediKiosk ships NO dosing rules. Rules live in data/medications/dosing-rules.json and are only
 * used when they carry clinical governance metadata (approver, approval date, source). Every
 * calculated value is a suggestion the prescriber must verify; it is never written to the
 * prescription automatically.
 *
 * The engine refuses to calculate whenever an input the rule needs is missing, out of range,
 * or the result would exceed a limit — it never assumes a patient is suitable.
 */

export type DoseBasis =
  | { mode: 'mg_per_kg'; mgPerKg: number }
  | { mode: 'fixed_mg'; mg: number }

export type DosingRule = {
  id: string
  /** Normalized active ingredient(s) the rule applies to, e.g. ["paracetamol"]. Single-ingredient products only. */
  ingredients: string[]
  route: string
  /** Product strength. For liquids, strengthMg per perVolumeMl. For solids, strengthMg per unit. */
  formulation: { form: 'liquid' | 'solid'; strengthMg: number; perVolumeMl?: number; unitLabel?: string }
  dose: DoseBasis
  frequency: { timesPerDay: number; label: string }
  limits: {
    maxSingleDoseMg: number
    maxDailyDoseMg: number
    minAgeMonths?: number
    maxAgeMonths?: number
    minWeightKg?: number
    maxWeightKg?: number
  }
  rounding?: { volumeMl?: number; mg?: number }
  requires: Array<'weight' | 'age'>
  contraindicationNotes?: string[]
  governance: { approvedBy: string; approvedAt: string; source: string; reviewDue?: string }
}

export type DoseInputs = { weightKg?: number | null; ageMonths?: number | null }

export type DoseSuggestion =
  | {
      status: 'ok'
      ruleId: string
      doseMg: number
      volumeMl: number | null
      units: number | null
      frequencyLabel: string
      dailyDoseMg: number
      cappedBySingleMax: boolean
      warnings: string[]
      governance: DosingRule['governance']
      label: string
    }
  | { status: 'blocked'; reason: string }

function isPositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

/** A rule is usable only if its numbers are coherent and it is clinically approved. */
export function validateRule(rule: unknown): rule is DosingRule {
  if (!rule || typeof rule !== 'object') return false
  const r = rule as DosingRule
  if (typeof r.id !== 'string' || !Array.isArray(r.ingredients) || r.ingredients.length !== 1) return false
  if (!r.formulation || !isPositive(r.formulation.strengthMg)) return false
  if (r.formulation.form === 'liquid' && !isPositive(r.formulation.perVolumeMl)) return false
  if (!r.dose || (r.dose.mode === 'mg_per_kg' ? !isPositive(r.dose.mgPerKg) : r.dose.mode === 'fixed_mg' ? !isPositive(r.dose.mg) : true)) return false
  if (!r.frequency || !Number.isInteger(r.frequency.timesPerDay) || r.frequency.timesPerDay < 1 || r.frequency.timesPerDay > 24) return false
  if (!r.limits || !isPositive(r.limits.maxSingleDoseMg) || !isPositive(r.limits.maxDailyDoseMg)) return false
  if (!Array.isArray(r.requires)) return false
  if (r.dose.mode === 'mg_per_kg' && !r.requires.includes('weight')) return false
  const g = r.governance
  if (!g || !g.approvedBy?.trim() || !g.source?.trim() || Number.isNaN(Date.parse(g.approvedAt))) return false
  return true
}

function roundTo(value: number, step: number | undefined): number {
  if (!step || step <= 0) return Math.round(value * 100) / 100
  return Math.round(value / step) * step
}

export function calculateDose(rule: DosingRule, inputs: DoseInputs): DoseSuggestion {
  if (!validateRule(rule)) return { status: 'blocked', reason: 'The dosing rule is incomplete or not clinically approved.' }

  const { weightKg, ageMonths } = inputs
  if (rule.requires.includes('weight') && !isPositive(weightKg)) {
    return { status: 'blocked', reason: 'Enter the patient’s current weight (kg) to calculate a dose.' }
  }
  if (rule.requires.includes('age') && (typeof ageMonths !== 'number' || ageMonths < 0)) {
    return { status: 'blocked', reason: 'Patient date of birth is required to calculate a dose.' }
  }
  if (isPositive(weightKg) && weightKg > 350) return { status: 'blocked', reason: 'Weight looks implausible — check the value.' }

  const l = rule.limits
  if (typeof ageMonths === 'number') {
    if (l.minAgeMonths !== undefined && ageMonths < l.minAgeMonths) return { status: 'blocked', reason: 'Patient is below the minimum age for this rule.' }
    if (l.maxAgeMonths !== undefined && ageMonths > l.maxAgeMonths) return { status: 'blocked', reason: 'Patient is above the maximum age for this rule.' }
  } else if (l.minAgeMonths !== undefined || l.maxAgeMonths !== undefined) {
    return { status: 'blocked', reason: 'This rule has an age range; patient date of birth is required.' }
  }
  if (isPositive(weightKg)) {
    if (l.minWeightKg !== undefined && weightKg < l.minWeightKg) return { status: 'blocked', reason: 'Patient is below the minimum weight for this rule.' }
    if (l.maxWeightKg !== undefined && weightKg > l.maxWeightKg) return { status: 'blocked', reason: 'Patient is above the maximum weight for this rule.' }
  }

  const warnings: string[] = []
  let doseMg = rule.dose.mode === 'mg_per_kg' ? rule.dose.mgPerKg * (weightKg as number) : rule.dose.mg
  let cappedBySingleMax = false
  if (doseMg > l.maxSingleDoseMg) {
    doseMg = l.maxSingleDoseMg
    cappedBySingleMax = true
    warnings.push(`Capped at the maximum single dose of ${l.maxSingleDoseMg} mg.`)
  }

  let volumeMl: number | null = null
  let units: number | null = null
  if (rule.formulation.form === 'liquid') {
    volumeMl = roundTo((doseMg / rule.formulation.strengthMg) * (rule.formulation.perVolumeMl as number), rule.rounding?.volumeMl)
    if (volumeMl <= 0) return { status: 'blocked', reason: 'Calculated volume rounds to zero — check the inputs.' }
    doseMg = (volumeMl / (rule.formulation.perVolumeMl as number)) * rule.formulation.strengthMg
  } else {
    units = doseMg / rule.formulation.strengthMg
    const rounded = roundTo(units, 0.5)
    if (rounded <= 0) return { status: 'blocked', reason: 'Calculated dose is below half a unit for this strength.' }
    units = rounded
    doseMg = units * rule.formulation.strengthMg
  }
  doseMg = roundTo(doseMg, rule.rounding?.mg)

  // Rounding up must not push a dose above the single-dose ceiling.
  if (doseMg > l.maxSingleDoseMg + 1e-9) return { status: 'blocked', reason: 'Rounded dose would exceed the maximum single dose.' }

  const dailyDoseMg = doseMg * rule.frequency.timesPerDay
  if (dailyDoseMg > l.maxDailyDoseMg + 1e-9) {
    return { status: 'blocked', reason: `Daily total (${dailyDoseMg} mg) would exceed the maximum of ${l.maxDailyDoseMg} mg.` }
  }
  warnings.push(...(rule.contraindicationNotes ?? []))

  const amount =
    volumeMl !== null ? `${volumeMl} ml (${doseMg} mg)` : `${units} ${rule.formulation.unitLabel ?? 'unit(s)'} (${doseMg} mg)`
  return {
    status: 'ok',
    ruleId: rule.id,
    doseMg,
    volumeMl,
    units,
    frequencyLabel: rule.frequency.label,
    dailyDoseMg,
    cappedBySingleMax,
    warnings,
    governance: rule.governance,
    label: `${amount} ${rule.frequency.label} — suggestion, verify before prescribing`,
  }
}

export function normalizeIngredient(name: string): string {
  return name.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z]+/g, ' ').trim()
}

/** Only single-ingredient products are matched; combination products always need manual dosing. */
export function findRuleForComposition(rules: DosingRule[], composition: string | null | undefined): DosingRule | null {
  if (!composition) return null
  const ingredients = composition.split('+').map(normalizeIngredient).filter(Boolean)
  if (ingredients.length !== 1) return null
  const strengthMatch = /\(([\d.]+)\s*mg(?:\s*\/\s*([\d.]+)\s*ml)?\)/i.exec(composition)
  return (
    rules.find((r) => {
      if (normalizeIngredient(r.ingredients[0]) !== ingredients[0]) return false
      if (!strengthMatch) return false
      const mg = Number(strengthMatch[1])
      const ml = strengthMatch[2] ? Number(strengthMatch[2]) : undefined
      if (r.formulation.strengthMg !== mg) return false
      return r.formulation.form === 'liquid' ? r.formulation.perVolumeMl === ml : ml === undefined
    }) ?? null
  )
}
