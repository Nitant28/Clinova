export const PATIENT_MEDIA_BUCKET = 'patient-media'
export const CONSULTATION_MEDIA_BUCKET = 'consultation-media'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_PDF_BYTES = 15 * 1024 * 1024
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024
export const MAX_VIDEO_DURATION_SECONDS = 180
export const MAX_FILES_PER_REQUEST = 6
/** Stay under Vercel serverless request body (~4.5 MB). Larger files use signed direct upload. */
export const SERVERLESS_SAFE_UPLOAD_BYTES = 3 * 1024 * 1024
export const STAGING_TTL_MS = 6 * 60 * 60 * 1000
export const SIGNED_URL_TTL_SECONDS = 120

export const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])

export const ALLOWED_PDF_MIME = new Set(['application/pdf'])

export const ALLOWED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
])

export type DetectedKind = 'image' | 'pdf' | 'video'

export function maxBytesForKind(kind: DetectedKind): number {
  if (kind === 'pdf') return MAX_PDF_BYTES
  if (kind === 'video') return MAX_VIDEO_BYTES
  return MAX_IMAGE_BYTES
}
