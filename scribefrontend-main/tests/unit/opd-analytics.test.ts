import { buildOpdReport, opdWindow, parseOpdPeriod, percentChange, splitComplaints, type OpdConsultationRow } from '@/features/analytics/opd-analytics'

// Tue 27 Oct 2026, 11:30 IST.
const NOW = new Date('2026-10-27T06:00:00Z')

const ist = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`).toISOString()

function row(patient_id: string, status: string, date: string, time: string, extra: Partial<OpdConsultationRow> = {}): OpdConsultationRow {
  return { patient_id, status, consultation_date: ist(date, time), patients: { created_at: '2025-01-01T00:00:00Z', erased_at: null }, ...extra }
}

describe('parseOpdPeriod', () => {
  it.each([
    [undefined, 'week'],
    ['week', 'week'],
    ['month', 'month'],
    ['year', 'week'],
    [['month'], 'week'],
  ])('%p → %p', (value, expected) => {
    expect(parseOpdPeriod(value)).toBe(expected)
  })
})

describe('opdWindow', () => {
  it('covers the last 7 calendar days in IST, ending today, plus the 7 before', () => {
    const w = opdWindow('week', NOW)
    expect(w.days).toEqual(['2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27'])
    expect(w.start).toBe('2026-10-20T18:30:00.000Z')
    expect(w.end).toBe('2026-10-27T18:30:00.000Z')
    expect(w.previousStart).toBe('2026-10-13T18:30:00.000Z')
  })

  it('covers 30 days for the monthly view', () => {
    const w = opdWindow('month', NOW)
    expect(w.days).toHaveLength(30)
    expect(w.days[0]).toBe('2026-09-28')
    expect(w.start).toBe('2026-09-27T18:30:00.000Z')
    expect(w.previousStart).toBe('2026-08-28T18:30:00.000Z')
  })

  it('uses the clinic date, not the server (UTC) date, just after IST midnight', () => {
    expect(opdWindow('week', new Date('2026-10-26T19:00:00Z')).days[6]).toBe('2026-10-27')
  })

  it('finds local midnight across a DST change', () => {
    const w = opdWindow('week', new Date('2026-03-30T12:00:00Z'), 'Europe/London')
    expect(w.start).toBe('2026-03-24T00:00:00.000Z')
    expect(w.end).toBe('2026-03-30T23:00:00.000Z')
  })
})

describe('percentChange', () => {
  it.each([
    [12, 10, 20],
    [8, 10, -20],
    [1, 3, -67],
    [5, 0, null],
    [0, 0, null],
  ])('%p vs %p → %p', (current, previous, expected) => {
    expect(percentChange(current, previous)).toBe(expected)
  })
})

describe('splitComplaints', () => {
  it('splits on semicolons and tidies each phrase', () => {
    expect(splitComplaints('Ear pain;  ear   discharge. ; ')).toEqual(['Ear pain', 'ear discharge'])
    expect(splitComplaints(null)).toEqual([])
  })
})

describe('buildOpdReport', () => {
  const rows: OpdConsultationRow[] = [
    // Current period (21–27 Oct).
    row('p1', 'COMPLETED', '2026-10-27', '10:15', {
      diagnosis_name: 'Acute otitis media',
      diagnosis_code: 'H6690',
      chief_complaint: 'Ear pain; Ear discharge',
      patients: { created_at: ist('2026-10-27', '10:00'), erased_at: null },
    }),
    row('p2', 'CLINICAL_ENTRY', '2026-10-27', '10:45', { diagnosis_name: 'Acute otitis media, left ear', diagnosis_code: 'h6690', chief_complaint: 'ear pain' }),
    row('p3', 'completed', '2026-10-21', '00:10', {
      diagnosis_name: 'Allergic rhinitis',
      chief_complaint: 'Sneezing; sneezing.',
      // Registered just before the window opened: not new this week.
      patients: [{ created_at: ist('2026-10-20', '23:00'), erased_at: null }],
    }),
    row('p4', 'CLINICAL_ENTRY', '2026-10-26', '18:20', { patients: { created_at: ist('2026-10-26', '18:00'), erased_at: null } }),
    row('p5', 'COMPLETED', '2026-10-25', '11:00', { patients: { created_at: ist('2026-10-25', '10:00'), erased_at: '2026-10-26T00:00:00Z' } }),
    // Previous period (14–20 Oct).
    row('p2', 'COMPLETED', '2026-10-15', '11:00'),
    row('p6', 'COMPLETED', '2026-10-20', '23:59', { patients: { created_at: ist('2026-10-14', '09:00'), erased_at: null } }),
    // Outside both windows.
    row('p7', 'COMPLETED', '2026-10-13', '23:00'),
    row('p8', 'COMPLETED', '2026-10-28', '09:00'),
  ]
  const report = buildOpdReport({ period: 'week', rows, now: NOW })

  it('totals the current period, excluding erased patients and out-of-window rows', () => {
    expect(report.current).toEqual({ consultations: 4, patients: 4, newPatients: 2, signed: 2, open: 2, workingDays: 3, avgPerWorkingDay: 1.3 })
  })

  it('totals the previous period for comparison', () => {
    expect(report.previous).toEqual({ consultations: 2, patients: 2, newPatients: 1, signed: 2, open: 0, workingDays: 2, avgPerWorkingDay: 1 })
  })

  it('buckets days, weekdays and hours in IST', () => {
    expect(report.daily).toEqual([
      { date: '2026-10-21', count: 1 },
      { date: '2026-10-22', count: 0 },
      { date: '2026-10-23', count: 0 },
      { date: '2026-10-24', count: 0 },
      { date: '2026-10-25', count: 0 },
      { date: '2026-10-26', count: 1 },
      { date: '2026-10-27', count: 2 },
    ])
    expect(report.weekdays.map((w) => w.count)).toEqual([1, 2, 1, 0, 0, 0, 0]) // Mon 26, Tue 27, Wed 21
    expect(report.hours).toHaveLength(24)
    expect(report.hours.filter((h) => h.count).map((h) => [h.hour, h.count])).toEqual([
      [0, 1],
      [10, 2],
      [18, 1],
    ])
  })

  it('groups diagnoses by ICD code and falls back to the name when uncoded', () => {
    expect(report.topDiagnoses).toEqual([
      { name: 'Acute otitis media', code: 'H6690', count: 2 },
      { name: 'Allergic rhinitis', code: null, count: 1 },
    ])
  })

  it('counts chief complaints per phrase, case-insensitively and once per visit', () => {
    expect(report.topComplaints).toEqual([
      { label: 'Ear pain', count: 2 },
      { label: 'Ear discharge', count: 1 },
      { label: 'Sneezing', count: 1 },
    ])
  })

  it('returns an empty report when there are no rows', () => {
    const empty = buildOpdReport({ period: 'month', rows: [], now: NOW })
    expect(empty.current.consultations).toBe(0)
    expect(empty.current.avgPerWorkingDay).toBe(0)
    expect(empty.daily).toHaveLength(30)
    expect(empty.topDiagnoses).toEqual([])
  })
})
