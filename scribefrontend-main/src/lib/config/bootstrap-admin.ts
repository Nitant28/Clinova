export type BootstrapAdminResult =
  | { ok: true; email: string; passwordLength: number }
  | { ok: false; code: 'missing_email' | 'missing_password' | 'password_too_short' }

/**
 * Validates Super Admin bootstrap env. Never returns the password.
 */
export function validateBootstrapAdminEnv(
  env: NodeJS.Dict<string | undefined> = process.env,
): BootstrapAdminResult {
  const email = env.BOOTSTRAP_ADMIN_EMAIL?.trim() ?? ''
  const password = env.BOOTSTRAP_ADMIN_PASSWORD?.trim() ?? ''
  if (!email) return { ok: false, code: 'missing_email' }
  if (!password) return { ok: false, code: 'missing_password' }
  if (password.length < 8) return { ok: false, code: 'password_too_short' }
  return { ok: true, email: email.toLowerCase(), passwordLength: password.length }
}
