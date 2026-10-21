import { ageFromDob, formatDob, formatPatientAge, todayIsoDate, validateDateOfBirth } from '@/lib/clinical/age'

const NOW = new Date(2026, 9, 21) // 21 Oct 2026 (local time)

describe('validateDateOfBirth', () => {
  it('accepts a real past date', () => {
    expect(validateDateOfBirth('1990-05-12', NOW)).toEqual({ ok: true, value: '1990-05-12' })
  })

  it.each([
    ['', 'required'],
    [undefined, 'required'],
    ['12/05/1990', 'valid date'],
    ['1990-02-30', 'valid date'],
    ['2026-10-22', 'future'],
    ['1899-12-31', 'before 1900'],
  ])('rejects %p', (value, message) => {
    const result = validateDateOfBirth(value, NOW)
    expect(result.ok).toBe(false)
    if (result.ok === false) expect(result.error).toMatch(new RegExp(message, 'i'))
  })

  it('accepts today (newborn)', () => {
    expect(validateDateOfBirth(todayIsoDate(NOW), NOW).ok).toBe(true)
  })
})

describe('ageFromDob', () => {
  it('counts completed years — not before the birthday', () => {
    expect(ageFromDob('1990-10-22', NOW)).toEqual({ years: 35, months: 11 })
    expect(ageFromDob('1990-10-21', NOW)).toEqual({ years: 36, months: 0 })
  })

  it('handles infants in months', () => {
    expect(ageFromDob('2026-03-01', NOW)).toEqual({ years: 0, months: 7 })
  })

  it('returns null for invalid or future dates', () => {
    expect(ageFromDob('not-a-date', NOW)).toBeNull()
    expect(ageFromDob('2027-01-01', NOW)).toBeNull()
    expect(ageFromDob(null, NOW)).toBeNull()
  })
})

describe('formatPatientAge', () => {
  it('derives age from DOB instead of the stored age column', () => {
    expect(formatPatientAge({ date_of_birth: '1990-10-21', age: 20 }, NOW)).toBe('36 y')
  })

  it('shows infants in months', () => {
    expect(formatPatientAge({ date_of_birth: '2025-12-01' }, NOW)).toBe('10 mo')
  })

  it('labels legacy stored age as recorded (may be stale)', () => {
    expect(formatPatientAge({ date_of_birth: null, age: 41 }, NOW)).toBe('41 y (recorded)')
  })

  it('returns null when nothing is known', () => {
    expect(formatPatientAge({ date_of_birth: null, age: null }, NOW)).toBeNull()
  })
})

describe('formatDob', () => {
  it('formats without timezone shifts', () => {
    expect(formatDob('1990-01-01')).toMatch(/1990/)
    expect(formatDob('1990-01-01')).toMatch(/Jan/)
  })
})
