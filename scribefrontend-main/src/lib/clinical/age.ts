/**
 * Date of birth is the source of truth. Age is always derived at read time so it never goes stale.
 * Legacy rows that only have `age` are shown as "recorded age" so the reader knows it may be outdated.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export const MIN_DOB = '1900-01-01'

function parseIsoDate(value: string): { y: number; m: number; d: number } | null {
  const match = ISO_DATE.exec(value.trim())
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null
  return { y, m, d }
}

function todayParts(now: Date) {
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() }
}

export function todayIsoDate(now = new Date()): string {
  const t = todayParts(now)
  return `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`
}

export type DobValidation = { ok: true; value: string } | { ok: false; error: string }

/** Validates a YYYY-MM-DD date of birth: real calendar date, not in the future, not before 1900. */
export function validateDateOfBirth(value: unknown, now = new Date()): DobValidation {
  if (typeof value !== 'string' || !value.trim()) return { ok: false, error: 'Date of birth is required' }
  const parts = parseIsoDate(value)
  if (!parts) return { ok: false, error: 'Date of birth must be a valid date (YYYY-MM-DD)' }
  const iso = value.trim()
  if (iso < MIN_DOB) return { ok: false, error: 'Date of birth cannot be before 1900' }
  if (iso > todayIsoDate(now)) return { ok: false, error: 'Date of birth cannot be in the future' }
  return { ok: true, value: iso }
}

/** Completed years and months between DOB and `now`. Returns null for invalid/future dates. */
export function ageFromDob(dob: string | null | undefined, now = new Date()): { years: number; months: number } | null {
  if (!dob) return null
  const parts = parseIsoDate(dob.slice(0, 10))
  if (!parts) return null
  const t = todayParts(now)
  let months = (t.y - parts.y) * 12 + (t.m - parts.m)
  if (t.d < parts.d) months -= 1
  if (months < 0) return null
  return { years: Math.floor(months / 12), months: months % 12 }
}

/** Short display label: "34 y", "8 mo" for infants, or "Age 40 (recorded)" for legacy rows without DOB. */
export function formatPatientAge(
  patient: { date_of_birth?: string | null; age?: number | null } | null | undefined,
  now = new Date(),
): string | null {
  if (!patient) return null
  const derived = ageFromDob(patient.date_of_birth, now)
  if (derived) return derived.years >= 2 ? `${derived.years} y` : `${derived.years * 12 + derived.months} mo`
  if (typeof patient.age === 'number' && patient.age > 0) return `${patient.age} y (recorded)`
  return null
}

export function formatDob(dob: string | null | undefined): string | null {
  if (!dob) return null
  const parts = parseIsoDate(dob.slice(0, 10))
  if (!parts) return null
  const date = new Date(Date.UTC(parts.y, parts.m - 1, parts.d))
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}
