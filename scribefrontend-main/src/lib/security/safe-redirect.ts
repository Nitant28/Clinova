/**
 * Only same-origin relative paths are allowed as post-login / post-callback destinations.
 * Rejects absolute URLs, protocol-relative "//host", backslash tricks and "@host" userinfo tricks
 * (`${origin}${next}` with next="@evil.com" would otherwise become https://app@evil.com).
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || typeof next !== 'string') return fallback
  const value = next.trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  if (/[\u0000-\u001f\\]/.test(value)) return fallback
  return value
}
