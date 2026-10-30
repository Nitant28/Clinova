/**
 * OPD analytics for one doctor: pure aggregation over consultation rows already scoped by the caller
 * (clinic + doctor). Days, weekdays and hours are bucketed in the clinic's time zone, not the server's.
 */

export type OpdPeriod = 'week' | 'month'

export const OPD_PERIODS = [
  { key: 'week', label: 'Weekly', days: 7 },
  { key: 'month', label: 'Monthly', days: 30 },
] as const satisfies ReadonlyArray<{ key: OpdPeriod; label: string; days: number }>

/** Clinics are in India; there is no per-clinic time zone yet. */
export const OPD_TIME_ZONE = 'Asia/Kolkata'

export const OPD_SIGNED_STATUSES = ['COMPLETED', 'completed']

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

type EmbeddedPatient = { created_at?: string | null; erased_at?: string | null }

export type OpdConsultationRow = {
  patient_id: string
  status: string
  consultation_date: string
  diagnosis_name?: string | null
  diagnosis_code?: string | null
  chief_complaint?: string | null
  /** PostgREST embed of `patients(created_at, erased_at)`; may arrive as an object or a one-item array. */
  patients?: EmbeddedPatient | EmbeddedPatient[] | null
}

export type OpdTotals = {
  consultations: number
  patients: number
  /** Patients registered inside the period — a visit cannot precede registration, so their first consultation is in it. */
  newPatients: number
  signed: number
  open: number
  /** Days in the period with at least one consultation. */
  workingDays: number
  avgPerWorkingDay: number
}

export type OpdReport = {
  period: OpdPeriod
  /** Day keys (YYYY-MM-DD, clinic time zone), oldest first; the last one is today. */
  days: string[]
  current: OpdTotals
  previous: OpdTotals
  daily: { date: string; count: number }[]
  /** Monday first. */
  weekdays: { label: (typeof WEEKDAY_LABELS)[number]; count: number }[]
  /** All 24 hours, 0–23. */
  hours: { hour: number; count: number }[]
  topDiagnoses: { name: string; code: string | null; count: number }[]
  topComplaints: { label: string; count: number }[]
}

export function parseOpdPeriod(value: unknown): OpdPeriod {
  return value === 'month' ? 'month' : 'week'
}

export function periodDays(period: OpdPeriod): number {
  return OPD_PERIODS.find((p) => p.key === period)?.days ?? 7
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function zonedParts(date: Date, timeZone: string) {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    formatters.set(timeZone, format)
  }
  const p: Record<string, string> = {}
  for (const part of format.formatToParts(date)) p[part.type] = part.value
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hour: Number(p.hour) % 24, minute: Number(p.minute) }
}

function dayKeyOf(y: number, m: number, d: number) {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10)
}

function shiftDay(dayKey: string, offset: number) {
  const [y, m, d] = dayKey.split('-').map(Number)
  return dayKeyOf(y, m, d + offset)
}

/** Monday = 0 … Sunday = 6 for a calendar day key. */
function weekdayOf(dayKey: string) {
  return (new Date(`${dayKey}T00:00:00Z`).getUTCDay() + 6) % 7
}

function offsetMs(date: Date, timeZone: string) {
  const p = zonedParts(date, timeZone)
  return Date.UTC(p.y, p.m - 1, p.d, p.hour, p.minute) - Math.floor(date.getTime() / 60_000) * 60_000
}

/** The instant a calendar day starts in the given time zone (re-checked once for DST transitions). */
function zonedMidnight(dayKey: string, timeZone: string) {
  const [y, m, d] = dayKey.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  let instant = guess - offsetMs(new Date(guess), timeZone)
  const corrected = guess - offsetMs(new Date(instant), timeZone)
  if (corrected !== instant) instant = corrected
  return new Date(instant)
}

/** Calendar-day window ending today: the current period and the equally long period before it. */
export function opdWindow(period: OpdPeriod, now = new Date(), timeZone = OPD_TIME_ZONE) {
  const n = periodDays(period)
  const t = zonedParts(now, timeZone)
  const today = dayKeyOf(t.y, t.m, t.d)
  const days = Array.from({ length: n }, (_, i) => shiftDay(today, i - n + 1))
  return {
    days,
    previousStart: zonedMidnight(shiftDay(days[0], -n), timeZone).toISOString(),
    start: zonedMidnight(days[0], timeZone).toISOString(),
    /** Exclusive: the start of tomorrow. */
    end: zonedMidnight(shiftDay(today, 1), timeZone).toISOString(),
  }
}

/** Whole-number % change; null when there is no baseline to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 100)
}

/** Chief complaints are stored as `;`-separated phrases. */
export function splitComplaints(text: string | null | undefined): string[] {
  if (!text) return []
  return text
    .split(';')
    .map((s) => s.replace(/\s+/g, ' ').replace(/[.,\s]+$/, '').trim())
    .filter(Boolean)
}

type Bucketed = { row: OpdConsultationRow; dayKey: string; hour: number; registeredAt: number | null }

function embeddedPatient(row: OpdConsultationRow): EmbeddedPatient | null {
  return (Array.isArray(row.patients) ? row.patients[0] : row.patients) ?? null
}

function totals(rows: Bucketed[], periodStart: number, periodEnd: number): OpdTotals {
  const patients = new Set<string>()
  const newPatients = new Set<string>()
  const days = new Set<string>()
  let signed = 0
  for (const b of rows) {
    patients.add(b.row.patient_id)
    days.add(b.dayKey)
    if (b.registeredAt !== null && b.registeredAt >= periodStart && b.registeredAt < periodEnd) newPatients.add(b.row.patient_id)
    if (OPD_SIGNED_STATUSES.includes(b.row.status)) signed++
  }
  return {
    consultations: rows.length,
    patients: patients.size,
    newPatients: newPatients.size,
    signed,
    open: rows.length - signed,
    workingDays: days.size,
    avgPerWorkingDay: days.size ? Math.round((rows.length / days.size) * 10) / 10 : 0,
  }
}

function top<T extends { count: number }>(map: Map<string, T>, limit: number, label: (item: T) => string): T[] {
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || label(a).localeCompare(label(b)))
    .slice(0, limit)
}

/**
 * Aggregates the doctor's consultations into the current period (ending today) and the one before it.
 * Rows of erased patients and rows outside both windows are ignored.
 */
export function buildOpdReport({
  period,
  rows,
  now = new Date(),
  timeZone = OPD_TIME_ZONE,
  topLimit = 8,
}: {
  period: OpdPeriod
  rows: OpdConsultationRow[]
  now?: Date
  timeZone?: string
  topLimit?: number
}): OpdReport {
  const window = opdWindow(period, now, timeZone)
  const previousStart = Date.parse(window.previousStart)
  const start = Date.parse(window.start)
  const end = Date.parse(window.end)

  const current: Bucketed[] = []
  const previous: Bucketed[] = []
  for (const row of rows) {
    const at = Date.parse(row.consultation_date)
    const patient = embeddedPatient(row)
    if (Number.isNaN(at) || at < previousStart || at >= end || patient?.erased_at) continue
    const p = zonedParts(new Date(at), timeZone)
    const registeredAt = patient?.created_at ? Date.parse(patient.created_at) : NaN
    const bucketed = { row, dayKey: dayKeyOf(p.y, p.m, p.d), hour: p.hour, registeredAt: Number.isNaN(registeredAt) ? null : registeredAt }
    if (at >= start) current.push(bucketed)
    else previous.push(bucketed)
  }

  const perDay = new Map(window.days.map((d) => [d, 0]))
  const weekdays = WEEKDAY_LABELS.map((label) => ({ label, count: 0 }))
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))
  const diagnoses = new Map<string, { name: string; code: string | null; count: number; named: boolean }>()
  const complaints = new Map<string, { label: string; count: number }>()

  for (const b of current) {
    perDay.set(b.dayKey, (perDay.get(b.dayKey) ?? 0) + 1)
    weekdays[weekdayOf(b.dayKey)].count++
    hours[b.hour].count++

    const name = b.row.diagnosis_name?.trim() || null
    const code = b.row.diagnosis_code?.trim().toUpperCase() || null
    const label = name ?? code
    if (label) {
      // One ICD code is one diagnosis even when its free-text name varies; uncoded ones group by name.
      const key = code ? `code:${code.replace(/[.\s]/g, '')}` : `name:${label.toLowerCase()}`
      const entry = diagnoses.get(key)
      if (entry) {
        entry.count++
        if (!entry.named && name) Object.assign(entry, { name, named: true })
      } else diagnoses.set(key, { name: label, code, count: 1, named: Boolean(name) })
    }

    // A complaint repeated within one visit counts once for that visit.
    const seen = new Set<string>()
    for (const phrase of splitComplaints(b.row.chief_complaint)) {
      const key = phrase.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      const entry = complaints.get(key)
      if (entry) entry.count++
      else complaints.set(key, { label: phrase.charAt(0).toUpperCase() + phrase.slice(1), count: 1 })
    }
  }

  return {
    period,
    days: window.days,
    current: totals(current, start, end),
    previous: totals(previous, previousStart, start),
    daily: window.days.map((date) => ({ date, count: perDay.get(date) ?? 0 })),
    weekdays,
    hours,
    topDiagnoses: top(diagnoses, topLimit, (d) => d.name).map(({ name, code, count }) => ({ name, code, count })),
    topComplaints: top(complaints, topLimit, (c) => c.label),
  }
}
