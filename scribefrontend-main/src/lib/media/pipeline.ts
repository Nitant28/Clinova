import { createServiceClient } from '@/lib/db/supabase/service'
import { resolveIntakeToken } from '@/lib/db/intake'
import { STAGING_TTL_MS } from '@/lib/media/limits'
import {
  contentSha256,
  hashIntakeToken,
  objectBelongsToClinic,
  patientObjectPath,
  stagingObjectPath,
} from '@/lib/media/paths'
import { createSupabaseObjectStore, uploadWithRollback, type ObjectStore } from '@/lib/media/storage'
import { assertValidMediaFile, documentTypeFor, MediaValidationError } from '@/lib/media/validate'
import type { ClinicContext } from '@/lib/security/auth'

export { MediaValidationError }

type Db = ReturnType<typeof createServiceClient>

export type MediaPipelineDeps = {
  db: Db
  store: ObjectStore
}

export function defaultMediaPipeline(): MediaPipelineDeps {
  return {
    db: createServiceClient(),
    store: createSupabaseObjectStore(),
  }
}

async function fileFromPart(file: File): Promise<{ bytes: Buffer; name: string; type: string }> {
  const buf = Buffer.from(await file.arrayBuffer())
  return { bytes: buf, name: file.name, type: file.type }
}

export async function stagePatientMedia(
  token: string,
  files: File[],
  deps: MediaPipelineDeps = defaultMediaPipeline(),
) {
  const resolved = await resolveIntakeToken(token)
  if (!resolved) {
    const err = new MediaValidationError('Invalid, expired, or revoked intake link')
    err.status = 403
    throw err
  }

  const results: Array<{ id: string; fileName: string; mimeType: string; documentType: string }> = []
  const tokenHash = hashIntakeToken(token)

  for (const file of files) {
    const { bytes, name, type } = await fileFromPart(file)
    const valid = assertValidMediaFile({ bytes, declaredMime: type, originalName: name })
    const hash = contentSha256(bytes)
    const documentType = documentTypeFor(valid.kind)

    const { data: existing } = await deps.db
      .from('patient_media_staging')
      .select('id, file_name, mime_type, document_type')
      .eq('intake_link_id', resolved.intakeLink.id)
      .eq('content_sha256', hash)
      .is('claimed_at', null)
      .maybeSingle()

    if (existing) {
      results.push({
        id: existing.id,
        fileName: existing.file_name,
        mimeType: existing.mime_type,
        documentType: existing.document_type,
      })
      continue
    }

    const storagePath = stagingObjectPath(resolved.clinic.id, resolved.intakeLink.id, valid.mime)
    const row = {
      clinic_id: resolved.clinic.id,
      intake_link_id: resolved.intakeLink.id,
      token_hash: tokenHash,
      storage_path: storagePath,
      file_name: valid.fileName,
      mime_type: valid.mime,
      file_size: bytes.length,
      document_type: documentType,
      content_sha256: hash,
      duration_seconds: valid.durationSeconds,
      expires_at: new Date(Date.now() + STAGING_TTL_MS).toISOString(),
    }

    await uploadWithRollback(deps.store, storagePath, bytes, valid.mime, async () => {
      const { data, error } = await deps.db.from('patient_media_staging').insert(row).select('id').single()
      if (error || !data) throw new Error(error?.message || 'Could not record staging metadata')
      results.push({
        id: data.id,
        fileName: valid.fileName,
        mimeType: valid.mime,
        documentType,
      })
    })
  }

  return results
}

export async function deleteStagedMedia(token: string, stagingId: string, deps: MediaPipelineDeps = defaultMediaPipeline()) {
  const resolved = await resolveIntakeToken(token)
  if (!resolved) {
    const err = new MediaValidationError('Invalid, expired, or revoked intake link')
    err.status = 403
    throw err
  }
  const { data: row } = await deps.db
    .from('patient_media_staging')
    .select('*')
    .eq('id', stagingId)
    .eq('clinic_id', resolved.clinic.id)
    .eq('intake_link_id', resolved.intakeLink.id)
    .is('claimed_at', null)
    .maybeSingle()
  if (!row) {
    const err = new MediaValidationError('Attachment not found')
    err.status = 404
    throw err
  }
  await deps.store.remove(row.storage_path)
  await deps.db.from('patient_media_staging').delete().eq('id', stagingId)
}

export async function claimStagedMedia(input: {
  token: string
  patientId: string
  clinicId: string
  stagingIds: string[]
  deps?: MediaPipelineDeps
}) {
  const deps = input.deps ?? defaultMediaPipeline()
  if (!input.stagingIds.length) return []
  const tokenHash = hashIntakeToken(input.token)
  const claimed: string[] = []

  const { data: rows, error } = await deps.db
    .from('patient_media_staging')
    .select('*')
    .in('id', input.stagingIds)
    .eq('clinic_id', input.clinicId)
    .eq('token_hash', tokenHash)
    .is('claimed_at', null)

  if (error) throw new Error(error.message)

  for (const row of rows ?? []) {
    if (!objectBelongsToClinic(row.storage_path, input.clinicId)) continue
    const { data: existing } = await deps.db
      .from('patient_media')
      .select('id')
      .eq('clinic_id', input.clinicId)
      .eq('content_sha256', row.content_sha256)
      .maybeSingle()

    if (!existing) {
      const { error: insertError } = await deps.db.from('patient_media').insert({
        clinic_id: input.clinicId,
        patient_id: input.patientId,
        consultation_id: null,
        uploaded_by: null,
        storage_path: row.storage_path,
        file_name: row.file_name,
        mime_type: row.mime_type,
        file_size: row.file_size,
        document_type: row.document_type,
        source: 'patient_intake',
        content_sha256: row.content_sha256,
        duration_seconds: row.duration_seconds,
      })
      if (insertError) throw new Error(insertError.message)
    }

    await deps.db
      .from('patient_media_staging')
      .update({ claimed_at: new Date().toISOString(), patient_id: input.patientId })
      .eq('id', row.id)
    claimed.push(row.id)
  }

  return claimed
}

export async function ingestDoctorMedia(input: {
  ctx: ClinicContext
  patientId: string
  consultationId?: string | null
  files: File[]
  deps?: MediaPipelineDeps
}) {
  const deps = input.deps ?? defaultMediaPipeline()
  const created: Array<{ id: string; fileName: string; mimeType: string; source: 'doctor' }> = []

  if (input.consultationId) {
    const { data: consult } = await deps.db
      .from('consultations')
      .select('id, patient_id, clinic_id')
      .eq('id', input.consultationId)
      .eq('clinic_id', input.ctx.clinicId)
      .eq('patient_id', input.patientId)
      .maybeSingle()
    if (!consult) {
      const err = new MediaValidationError('Consultation not found for this patient')
      err.status = 403
      throw err
    }
  }

  for (const file of input.files) {
    const { bytes, name, type } = await fileFromPart(file)
    const valid = assertValidMediaFile({ bytes, declaredMime: type, originalName: name })
    const hash = contentSha256(bytes)

    const { data: existing } = await deps.db
      .from('patient_media')
      .select('id, file_name, mime_type')
      .eq('clinic_id', input.ctx.clinicId)
      .eq('content_sha256', hash)
      .maybeSingle()
    if (existing) {
      created.push({
        id: existing.id,
        fileName: existing.file_name,
        mimeType: existing.mime_type,
        source: 'doctor',
      })
      continue
    }

    const storagePath = patientObjectPath(input.ctx.clinicId, input.patientId, valid.mime)
    await uploadWithRollback(deps.store, storagePath, bytes, valid.mime, async () => {
      const { data, error } = await deps.db
        .from('patient_media')
        .insert({
          clinic_id: input.ctx.clinicId,
          patient_id: input.patientId,
          consultation_id: input.consultationId || null,
          uploaded_by: input.ctx.userId,
          storage_path: storagePath,
          file_name: valid.fileName,
          mime_type: valid.mime,
          file_size: bytes.length,
          document_type: documentTypeFor(valid.kind),
          source: 'doctor',
          content_sha256: hash,
          duration_seconds: valid.durationSeconds,
        })
        .select('id')
        .single()
      if (error || !data) throw new Error(error?.message || 'Could not record media metadata')
      created.push({
        id: data.id,
        fileName: valid.fileName,
        mimeType: valid.mime,
        source: 'doctor',
      })
    })
  }

  return created
}

export async function loadAuthorizedMediaRow(clinicId: string, mediaId: string, deps: MediaPipelineDeps = defaultMediaPipeline()) {
  const { data, error } = await deps.db
    .from('patient_media')
    .select('*')
    .eq('id', mediaId)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  if (error || !data) return null
  if (!objectBelongsToClinic(data.storage_path, clinicId)) return null
  return data
}
