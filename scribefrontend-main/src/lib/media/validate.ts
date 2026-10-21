import {
  ALLOWED_IMAGE_MIME,
  ALLOWED_PDF_MIME,
  ALLOWED_VIDEO_MIME,
  MAX_VIDEO_DURATION_SECONDS,
  maxBytesForKind,
  type DetectedKind,
} from '@/lib/media/limits'
import { readIsoBmffDurationSeconds } from '@/lib/media/video-duration'
import type { PatientMedia } from '@/types/database'

export class MediaValidationError extends Error {
  status = 400
  constructor(message: string) {
    super(message)
    this.name = 'MediaValidationError'
  }
}

function header(bytes: Buffer, n: number) {
  return bytes.subarray(0, Math.min(n, bytes.length))
}

export function sniffKind(bytes: Buffer): { kind: DetectedKind; mime: string } | null {
  if (bytes.length < 12) return null
  const b = header(bytes, 16)
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg' }
  }
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { kind: 'image', mime: 'image/png' }
  }
  if (
    b.toString('ascii', 0, 4) === 'RIFF' &&
    b.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { kind: 'image', mime: 'image/webp' }
  }
  if (b.toString('ascii', 0, 4) === '%PDF') {
    return { kind: 'pdf', mime: 'application/pdf' }
  }
  if (b.toString('ascii', 4, 8) === 'ftyp') {
    const brand = b.toString('ascii', 8, 12)
    if (brand.startsWith('qt')) return { kind: 'video', mime: 'video/quicktime' }
    return { kind: 'video', mime: 'video/mp4' }
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return { kind: 'video', mime: 'video/webm' }
  }
  return null
}

export function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg'
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'application/pdf':
      return 'pdf'
    case 'video/mp4':
      return 'mp4'
    case 'video/quicktime':
      return 'mov'
    case 'video/webm':
      return 'webm'
    default:
      return 'bin'
  }
}

export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() || 'attachment'
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, '_').slice(0, 180)
  return cleaned || 'attachment'
}

export function documentTypeFor(
  kind: DetectedKind,
  hint?: string | null,
): PatientMedia['document_type'] {
  if (kind === 'video') return 'clinical_video'
  if (kind === 'pdf') {
    if (hint === 'prescription') return 'prescription'
    return 'report'
  }
  if (hint === 'prescription') return 'prescription'
  return 'clinical_image'
}

export function assertDeclaredUpload(input: {
  fileName: string
  mime: string
  byteSize: number
}): { kind: DetectedKind; mime: string; fileName: string } {
  const declared = (input.mime || '').toLowerCase().split(';')[0].trim()
  let kind: DetectedKind | null = null
  let mime = declared
  if (declared === 'image/jpg' || declared === 'image/pjpeg') {
    kind = 'image'
    mime = 'image/jpeg'
  } else if (ALLOWED_IMAGE_MIME.has(declared)) kind = 'image'
  else if (ALLOWED_PDF_MIME.has(declared)) kind = 'pdf'
  else if (ALLOWED_VIDEO_MIME.has(declared)) kind = 'video'
  if (!kind) {
    throw new MediaValidationError(
      'Unsupported type. Use JPEG, PNG, WEBP, PDF, MP4, MOV, or WEBM.',
    )
  }
  if (!input.byteSize || input.byteSize <= 0) {
    throw new MediaValidationError('Empty file is not allowed.')
  }
  const limit = maxBytesForKind(kind)
  if (input.byteSize > limit) {
    const mb = Math.round(limit / (1024 * 1024))
    throw new MediaValidationError(`Each ${kind} file must be under ${mb} MB.`)
  }
  return { kind, mime, fileName: sanitizeFileName(input.fileName || `attachment.${extensionForMime(mime)}`) }
}

export function assertValidMediaFile(input: {
  bytes: Buffer
  declaredMime?: string | null
  originalName?: string | null
  claimedDurationSeconds?: number | null
}): { kind: DetectedKind; mime: string; fileName: string; durationSeconds: number | null } {
  const sniffed = sniffKind(input.bytes)
  if (!sniffed) {
    throw new MediaValidationError(
      'Unsupported or unreadable file. Use JPEG, PNG, WEBP, PDF, MP4, MOV, or WEBM.',
    )
  }

  const allowed =
    sniffed.kind === 'image'
      ? ALLOWED_IMAGE_MIME
      : sniffed.kind === 'pdf'
        ? ALLOWED_PDF_MIME
        : ALLOWED_VIDEO_MIME
  if (!allowed.has(sniffed.mime)) {
    throw new MediaValidationError(`File type ${sniffed.mime} is not allowed.`)
  }

  const declared = (input.declaredMime || '').toLowerCase().split(';')[0].trim()
  if (declared) {
    const compatible =
      declared === sniffed.mime ||
      (sniffed.mime === 'image/jpeg' && (declared === 'image/jpg' || declared === 'image/pjpeg')) ||
      (sniffed.mime === 'video/mp4' && declared === 'video/mpeg')
    if (!compatible) {
      throw new MediaValidationError(
        `Declared type ${declared} does not match file contents (${sniffed.mime}).`,
      )
    }
  }

  const limit = maxBytesForKind(sniffed.kind)
  if (input.bytes.length > limit) {
    const mb = Math.round(limit / (1024 * 1024))
    throw new MediaValidationError(`Each ${sniffed.kind} file must be under ${mb} MB.`)
  }

  const ext = extensionForMime(sniffed.mime)
  const name = sanitizeFileName(input.originalName || `attachment.${ext}`)
  const nameExt = name.split('.').pop()?.toLowerCase()
  const expected = new Set(
    sniffed.kind === 'image'
      ? ['jpg', 'jpeg', 'png', 'webp']
      : sniffed.kind === 'pdf'
        ? ['pdf']
        : ['mp4', 'mov', 'qt', 'webm'],
  )
  if (nameExt && !expected.has(nameExt)) {
    throw new MediaValidationError(
      `File extension .${nameExt} does not match detected type ${sniffed.mime}.`,
    )
  }

  let durationSeconds: number | null = null
  if (sniffed.kind === 'video') {
    durationSeconds = readIsoBmffDurationSeconds(input.bytes)
    if (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new MediaValidationError(
        'Could not determine video duration from the file. Client-supplied duration is not accepted.',
      )
    }
    if (durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
      throw new MediaValidationError(`Video must be ${MAX_VIDEO_DURATION_SECONDS} seconds or shorter.`)
    }
    if (
      input.claimedDurationSeconds != null &&
      Number.isFinite(input.claimedDurationSeconds) &&
      Math.abs(input.claimedDurationSeconds - durationSeconds) > 1
    ) {
      throw new MediaValidationError('Declared video duration does not match the file.')
    }
  }

  return { kind: sniffed.kind, mime: sniffed.mime, fileName: name, durationSeconds }
}
