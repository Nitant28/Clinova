import crypto from 'crypto'
import { extensionForMime } from '@/lib/media/validate'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function assertSafeUuid(value: string, label: string) {
  if (!UUID_RE.test(value)) {
    throw new Error(`Invalid ${label}`)
  }
}

export function hashIntakeToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex')
}

export function contentSha256(bytes: Buffer): string {
  return crypto.createHash('sha256').update(bytes).digest('hex')
}

export function stagingObjectPath(clinicId: string, intakeLinkId: string, mime: string): string {
  assertSafeUuid(clinicId, 'clinic')
  assertSafeUuid(intakeLinkId, 'intake link')
  return `${clinicId}/intake/${intakeLinkId}/${crypto.randomUUID()}.${extensionForMime(mime)}`
}

export function patientObjectPath(clinicId: string, patientId: string, mime: string): string {
  assertSafeUuid(clinicId, 'clinic')
  assertSafeUuid(patientId, 'patient')
  return `${clinicId}/${patientId}/${crypto.randomUUID()}.${extensionForMime(mime)}`
}

export function objectBelongsToClinic(storagePath: string, clinicId: string): boolean {
  if (storagePath.includes('..') || storagePath.startsWith('/') || storagePath.includes('\\')) {
    return false
  }
  return storagePath.startsWith(`${clinicId}/`)
}
