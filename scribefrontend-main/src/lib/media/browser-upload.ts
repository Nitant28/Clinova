import { SERVERLESS_SAFE_UPLOAD_BYTES } from '@/lib/media/limits'

async function putToSignedUrl(signedUrl: string, token: string, file: File, mime: string) {
  const res = await fetch(signedUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': mime,
      'x-upsert': 'false',
    },
    body: file,
  })
  if (!res.ok) {
    throw new Error('Direct storage upload failed')
  }
}

export async function uploadDoctorFile(input: {
  patientId: string
  consultationId?: string
  file: File
}): Promise<{ id: string; fileName: string; mimeType: string; source: 'doctor' }> {
  if (input.file.size <= SERVERLESS_SAFE_UPLOAD_BYTES) {
    const form = new FormData()
    form.append('files', input.file)
    if (input.consultationId) form.append('consultationId', input.consultationId)
    const res = await fetch(`/api/patients/${input.patientId}/media`, { method: 'POST', body: form })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || 'Upload failed')
    const item = json.media?.[0]
    if (!item) throw new Error('Upload did not return media')
    return item
  }

  const signRes = await fetch(`/api/patients/${input.patientId}/media/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: input.file.name,
      mime: input.file.type,
      byteSize: input.file.size,
      consultationId: input.consultationId,
    }),
  })
  const signed = await signRes.json().catch(() => ({}))
  if (!signRes.ok) throw new Error(signed.error || 'Could not authorize upload')
  await putToSignedUrl(signed.signedUrl, signed.token, input.file, signed.mime || input.file.type)
  const done = await fetch(`/api/patients/${input.patientId}/media/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      storagePath: signed.storagePath,
      fileName: input.file.name,
      mime: signed.mime || input.file.type,
      consultationId: input.consultationId,
    }),
  })
  const json = await done.json().catch(() => ({}))
  if (!done.ok) throw new Error(json.error || 'Could not finalize upload')
  const item = json.media?.[0]
  if (!item) throw new Error('Upload did not return media')
  return item
}

export async function uploadIntakeFile(input: { token: string; file: File }): Promise<string> {
  if (input.file.size <= SERVERLESS_SAFE_UPLOAD_BYTES) {
    const payload = new FormData()
    payload.set('token', input.token)
    payload.append('files', input.file)
    const mediaRes = await fetch('/api/patient/media', { method: 'POST', body: payload })
    const mediaJson = await mediaRes.json().catch(() => ({}))
    if (!mediaRes.ok) throw new Error(mediaJson.error || 'Attachment could not be saved')
    const stagingId = mediaJson.media?.[0]?.id as string | undefined
    if (!stagingId) throw new Error('Upload did not return an attachment id')
    return stagingId
  }

  const signRes = await fetch('/api/patient/media/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: input.token,
      fileName: input.file.name,
      mime: input.file.type,
      byteSize: input.file.size,
    }),
  })
  const signed = await signRes.json().catch(() => ({}))
  if (!signRes.ok) throw new Error(signed.error || 'Could not authorize upload')
  await putToSignedUrl(signed.signedUrl, signed.token, input.file, signed.mime || input.file.type)
  const done = await fetch('/api/patient/media/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: input.token,
      storagePath: signed.storagePath,
      fileName: input.file.name,
      mime: signed.mime || input.file.type,
    }),
  })
  const json = await done.json().catch(() => ({}))
  if (!done.ok) throw new Error(json.error || 'Could not finalize upload')
  const stagingId = json.media?.[0]?.id as string | undefined
  if (!stagingId) throw new Error('Upload did not return an attachment id')
  return stagingId
}
