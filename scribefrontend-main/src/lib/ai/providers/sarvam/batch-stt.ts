import { parseProviderDiarization, SARVAM_REST_NO_DIARIZATION } from '@/lib/transcript/diarization'
import type { TranscriptSegment } from '@/lib/transcript/document'

const JOB_URL = 'https://api.sarvam.ai/speech-to-text/job/v1'
const POLL_MS = 4_000
const BATCH_TIMEOUT_MS = 90_000

export type SarvamStructuredResult = {
  transcript: string
  language_code: string
  request_id?: string
  segments: TranscriptSegment[]
  diarizationAvailable: boolean
  diarizationLimitation?: string
  usedBatch: boolean
}

function headers(apiKey: string): Record<string, string> {
  return { 'api-subscription-key': apiKey, 'Content-Type': 'application/json' }
}

function extensionForMime(mimeType: string): { ext: string; contentType: string } {
  if (mimeType.includes('mp4')) return { ext: 'mp4', contentType: 'audio/mp4' }
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return { ext: 'mp3', contentType: 'audio/mpeg' }
  if (mimeType.includes('wav')) return { ext: 'wav', contentType: 'audio/wav' }
  if (mimeType.includes('ogg')) return { ext: 'ogg', contentType: 'audio/ogg' }
  return { ext: 'webm', contentType: 'audio/webm' }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

export function resultFromSarvamJson(json: Record<string, unknown>, languageFallback?: string): SarvamStructuredResult {
  const transcript = typeof json.transcript === 'string' ? json.transcript.trim() : ''
  const language = typeof json.language_code === 'string' ? json.language_code : languageFallback || 'unknown'
  const segments = parseProviderDiarization(json)
  if (segments) {
    return {
      transcript: transcript || segments.map((s) => s.text).join(' '),
      language_code: language,
      segments,
      diarizationAvailable: true,
      usedBatch: true,
    }
  }
  return {
    transcript,
    language_code: language,
    segments: transcript ? [{ speakerId: null, text: transcript }] : [],
    diarizationAvailable: false,
    diarizationLimitation: SARVAM_REST_NO_DIARIZATION,
    usedBatch: false,
  }
}

async function createJob(apiKey: string, languageCode: string | undefined, model: string): Promise<string> {
  const jobParameters: Record<string, unknown> = {
    model,
    mode: 'translit',
    with_diarization: true,
    with_timestamps: true,
    num_speakers: 2,
  }
  if (languageCode && languageCode !== 'unknown') {
    jobParameters.language_code = languageCode
  }

  const res = await fetch(JOB_URL, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_parameters: jobParameters }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`SARVAM_BATCH_CREATE: ${res.status} ${body}`)
  }
  const json = (await res.json()) as { job_id?: string; jobId?: string }
  const jobId = json.job_id || json.jobId
  if (!jobId) throw new Error('SARVAM_BATCH_CREATE: missing job_id')
  return jobId
}

async function presignAndUpload(
  apiKey: string,
  jobId: string,
  audio: Buffer,
  mimeType: string,
): Promise<void> {
  const { ext, contentType } = extensionForMime(mimeType)
  const fileName = `consultation.${ext}`
  const res = await fetch(`${JOB_URL}/upload-files`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_id: jobId, files: [fileName] }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`SARVAM_BATCH_UPLOAD_URL: ${res.status} ${body}`)
  }
  const json = (await res.json()) as { upload_urls?: Record<string, { file_url?: string } | string> }
  const slot = json.upload_urls?.[fileName]
  const uploadUrl = typeof slot === 'string' ? slot : slot?.file_url
  if (!uploadUrl) throw new Error('SARVAM_BATCH_UPLOAD_URL: missing file_url')

  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'x-ms-blob-type': 'BlockBlob',
      'Content-Type': contentType,
    },
    body: new Uint8Array(audio),
  })
  if (!put.ok) {
    const body = await put.text().catch(() => '')
    throw new Error(`SARVAM_BATCH_UPLOAD: ${put.status} ${body}`)
  }
}

async function startJob(apiKey: string, jobId: string): Promise<void> {
  const res = await fetch(`${JOB_URL}/${jobId}/start`, {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`SARVAM_BATCH_START: ${res.status} ${body}`)
  }
}

function collectOutputNames(statusJson: Record<string, unknown>): string[] {
  const names: string[] = []
  const details = statusJson.job_details
  if (Array.isArray(details)) {
    for (const item of details) {
      const rec = asRecord(item)
      const outputs = rec?.outputs
      if (Array.isArray(outputs)) {
        for (const out of outputs) {
          const fileName = asRecord(out)?.file_name
          if (typeof fileName === 'string') names.push(fileName)
        }
      }
    }
  }
  if (names.length === 0) names.push('0.json')
  return names
}

async function pollUntilComplete(apiKey: string, jobId: string): Promise<Record<string, unknown>> {
  const deadline = Date.now() + BATCH_TIMEOUT_MS
  while (Date.now() < deadline) {
    const res = await fetch(`${JOB_URL}/${jobId}/status`, {
      headers: { 'api-subscription-key': apiKey },
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`SARVAM_BATCH_STATUS: ${res.status} ${body}`)
    }
    const json = (await res.json()) as Record<string, unknown>
    const state = String(json.job_state ?? json.state ?? '')
    if (/completed/i.test(state)) return json
    if (/failed/i.test(state)) {
      throw new Error(`SARVAM_BATCH_FAILED: ${JSON.stringify(json.error ?? json)}`)
    }
    await new Promise((r) => setTimeout(r, POLL_MS))
  }
  throw new Error('SARVAM_BATCH_TIMEOUT: Batch diarization did not finish within 90 seconds')
}

async function downloadResult(apiKey: string, jobId: string, statusJson: Record<string, unknown>): Promise<Record<string, unknown>> {
  const files = collectOutputNames(statusJson)
  const res = await fetch(`${JOB_URL}/download-files`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_id: jobId, files }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`SARVAM_BATCH_DOWNLOAD_URL: ${res.status} ${body}`)
  }
  const json = (await res.json()) as { download_urls?: Record<string, { file_url?: string } | string> }
  const first = files[0]
  const slot = json.download_urls?.[first]
  const url = typeof slot === 'string' ? slot : slot?.file_url
  if (!url) throw new Error('SARVAM_BATCH_DOWNLOAD_URL: missing file_url')
  const fileRes = await fetch(url)
  if (!fileRes.ok) throw new Error(`SARVAM_BATCH_DOWNLOAD: ${fileRes.status}`)
  const payload = await fileRes.json()
  if (Array.isArray(payload)) {
    const firstObj = asRecord(payload[0])
    if (firstObj) return firstObj
  }
  const rec = asRecord(payload)
  if (!rec) throw new Error('SARVAM_BATCH_DOWNLOAD: unexpected JSON')
  return rec
}

export async function transcribeWithSarvamBatch(input: {
  audio: Buffer
  mimeType: string
  languageCode?: string
  apiKey: string
  model: string
}): Promise<SarvamStructuredResult> {
  const jobId = await createJob(input.apiKey, input.languageCode, input.model)
  await presignAndUpload(input.apiKey, jobId, input.audio, input.mimeType)
  await startJob(input.apiKey, jobId)
  const status = await pollUntilComplete(input.apiKey, jobId)
  const output = await downloadResult(input.apiKey, jobId, status)
  const parsed = resultFromSarvamJson(output, input.languageCode)
  return { ...parsed, usedBatch: true, diarizationLimitation: parsed.diarizationAvailable ? undefined : parsed.diarizationLimitation }
}
