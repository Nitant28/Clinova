import { validateBootstrapAdminEnv } from '@/lib/config/bootstrap-admin'

describe('Super Admin bootstrap env', () => {
  it('fails closed when email is missing', () => {
    const result = validateBootstrapAdminEnv({ BOOTSTRAP_ADMIN_PASSWORD: 'long-enough-secret' })
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.code).toBe('missing_email')
    }
  })

  it('fails closed when password is missing (no default)', () => {
    const result = validateBootstrapAdminEnv({ BOOTSTRAP_ADMIN_EMAIL: 'admin@clinic.example' })
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.code).toBe('missing_password')
    }
  })

  it('rejects short passwords without returning the secret', () => {
    const result = validateBootstrapAdminEnv({
      BOOTSTRAP_ADMIN_EMAIL: 'admin@clinic.example',
      BOOTSTRAP_ADMIN_PASSWORD: 'abc',
    })
    expect(result.ok).toBe(false)
    if (result.ok === false) {
      expect(result.code).toBe('password_too_short')
    }
    expect(JSON.stringify(result)).not.toContain('abc')
  })

  it('accepts configured credentials and never includes the password in the result', () => {
    const password = 'owner-chosen-passphrase'
    const result = validateBootstrapAdminEnv({
      BOOTSTRAP_ADMIN_EMAIL: 'Admin@Clinic.Example',
      BOOTSTRAP_ADMIN_PASSWORD: password,
    })
    expect(result.ok).toBe(true)
    expect(JSON.stringify(result)).not.toContain(password)
    if (result.ok) {
      expect(result.email).toBe('admin@clinic.example')
      expect(result.passwordLength).toBe(password.length)
    }
  })
})
