/**
 * Medical council registration number (e.g. "MMC 2014/05/1234", "2025/08/09413"). Printed in every signed
 * report's sign-off. Client- and server-safe; the database also enforces 3–40 characters (migration 017).
 */
export const REGISTRATION_PLACEHOLDER = 'e.g. MMC 2014/05/1234'

const ALLOWED = /^[A-Za-z0-9][A-Za-z0-9 ./\-]*$/

export type RegistrationCheck = { ok: true; value: string | null } | { ok: false; error: string }

export function normalizeRegistrationNumber(input: unknown, { required = false } = {}): RegistrationCheck {
  const value = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : ''
  if (!value) return required ? { ok: false, error: 'Medical registration number is required.' } : { ok: true, value: null }
  if (value.length < 3 || value.length > 40) return { ok: false, error: 'Registration number must be 3–40 characters.' }
  if (!ALLOWED.test(value)) return { ok: false, error: 'Use letters, numbers, spaces, "/", "-" or "." only.' }
  return { ok: true, value }
}
