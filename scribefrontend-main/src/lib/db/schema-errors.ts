/**
 * A write that fails because the database is older than the code (a migration was not applied) must say so
 * clearly instead of a generic "try again": retrying cannot help, applying the migration does.
 */
type DbError = { code?: string | null; message?: string | null } | null | undefined

/** 42703 = undefined_column (Postgres); PGRST204 = column not in PostgREST's schema cache. */
export function isMissingColumnError(error: DbError): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204'
}

export const SCHEMA_OUTDATED = {
  code: 'schema_outdated',
  error: 'The database is missing a required update (migrations 017–018). Ask your administrator to apply them, then try again.',
} as const
