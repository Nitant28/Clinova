import { parseProviderDiarization, SARVAM_REST_NO_DIARIZATION } from '@/lib/transcript/diarization'
import type { TranscriptSegment } from '@/lib/transcript/document'

const JOB_URL = 'https://api.sarvam.ai/speech-to-text/job/v1'
const POLL_MS = 3_000
const BATCH_TIMEOUT_MS = 90_000
const REQUEST_TIMEOUT_MS = 20_000

/** Per-request abort signal bounded by the overall batch deadline. */
function signalUntil(deadline: number): AbortSignal {
  const remaining = deadline - Date.now()
  if (remaining <= 0) throw new Error('SARVAM_BATCH_TIMEOUT: Batch diarization deadline reached')
  return AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, remaining))
}

/** Statuses worth one more try: rate limiting, gateway hiccups and server errors. */
const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])
const ATTEMPTS_PER_STEP = 3

/** Safe one-line cause for logs: error name and network code only, never bodies or URLs. */
export function networkCause(err: unknown): string {
  const e = err as { name?: string; message?: string; cause?: { code?: string; name?: string } } | null
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'timeout'
  return e?.cause?.code || e?.cause?.name || (e?.message === 'fetch failed' ? 'network' : e?.name) || 'error'
}

/**
 * One batch step with retries. Every step is safe to repeat (a retried create at worst leaves an unused job),
 * so a dropped connection or a 5xx no longer throws away diarization for the whole consultation.
 */
async function sarvamFetch(stage: string, url: string, init: RequestInit, deadline: number): Promise<Response> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < ATTEMPTS_PER_STEP; attempt++) {
    if (attempt > 0) {
      const wait = Math.min(500 * 2 ** (attempt - 1), deadline - Date.now() - 1_000)
      if (wait <= 0) break
      await new Promise((r) => setTimeout(r, wait))
    }
    try {
      const res = await fetch(url, { ...init, signal: signalUntil(deadline) })
      if (TRANSIENT_STATUS.has(res.status) && attempt < ATTEMPTS_PER_STEP - 1) {
        lastError = new Error(`HTTP ${res.status}`)
        continue
      }
      return res
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('SARVAM_BATCH_TIMEOUT')) throw err
      lastError = err
    }
  }
  throw new Error(`SARVAM_BATCH_NETWORK: ${stage} ${networkCause(lastError)}`)
}

/** Auth failures are not batch-specific; surface them so the caller does not retry with the same key. */
function batchHttpError(stage: string, status: number, body: string): Error {
  if (status === 401 || status === 403) return new Error('SARVAM_AUTH_FAILED: Invalid or missing Sarvam API key')
  if (status === 429) return new Error('SARVAM_RATE_LIMIT: Rate limit reached — please retry shortly')
  return new Error(`SARVAM_BATCH_${stage}: ${status} ${body.slice(0, 200)}`)
}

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

async function createJob(apiKey: string, languageCode: string | undefined, model: string, deadline: number): Promise<string> {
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

  const res = await sarvamFetch('CREATE', JOB_URL, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_parameters: jobParameters }),
  }, deadline)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw batchHttpError('CREATE', res.status, body)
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
  deadline: number,
): Promise<void> {
  const { ext, contentType } = extensionForMime(mimeType)
  const fileName = `consultation.${ext}`
  const res = await sarvamFetch('UPLOAD_URL', `${JOB_URL}/upload-files`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_id: jobId, files: [fileName] }),
  }, deadline)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw batchHttpError('UPLOAD_URL', res.status, body)
  }
  const json = (await res.json()) as { upload_urls?: Record<string, { file_url?: string } | string> }
  const slot = json.upload_urls?.[fileName]
  const uploadUrl = typeof slot === 'string' ? slot : slot?.file_url
  if (!uploadUrl) throw new Error('SARVAM_BATCH_UPLOAD_URL: missing file_url')

  const put = await sarvamFetch('UPLOAD', uploadUrl, {
    method: 'PUT',
    headers: {
      'x-ms-blob-type': 'BlockBlob',
      'Content-Type': contentType,
    },
    body: new Uint8Array(audio),
  }, deadline)
  if (!put.ok) {
    const body = await put.text().catch(() => '')
    throw batchHttpError('UPLOAD', put.status, body)
  }
}

async function startJob(apiKey: string, jobId: string, deadline: number): Promise<void> {
  const res = await sarvamFetch('START', `${JOB_URL}/${jobId}/start`, {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey },
  }, deadline)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw batchHttpError('START', res.status, body)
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

async function pollUntilComplete(apiKey: string, jobId: string, deadline: number): Promise<Record<string, unknown>> {
  while (Date.now() < deadline) {
    const res = await sarvamFetch('STATUS', `${JOB_URL}/${jobId}/status`, {
      headers: { 'api-subscription-key': apiKey },
    }, deadline)
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw batchHttpError('STATUS', res.status, body)
    }
    const json = (await res.json()) as Record<string, unknown>
    const state = String(json.job_state ?? json.state ?? '')
    if (/completed/i.test(state)) return json
    if (/failed/i.test(state)) {
      throw new Error('SARVAM_BATCH_FAILED: provider reported job failure')
    }
    await new Promise((r) => setTimeout(r, Math.min(POLL_MS, Math.max(0, deadline - Date.now()))))
  }
  throw new Error('SARVAM_BATCH_TIMEOUT: Batch diarization did not finish before the deadline')
}

async function downloadResult(
  apiKey: string,
  jobId: string,
  statusJson: Record<string, unknown>,
  deadline: number,
): Promise<Record<string, unknown>> {
  const files = collectOutputNames(statusJson)
  const res = await sarvamFetch('DOWNLOAD_URL', `${JOB_URL}/download-files`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify({ job_id: jobId, files }),
  }, deadline)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw batchHttpError('DOWNLOAD_URL', res.status, body)
  }
  const json = (await res.json()) as { download_urls?: Record<string, { file_url?: string } | string> }
  const first = files[0]
  const slot = json.download_urls?.[first]
  const url = typeof slot === 'string' ? slot : slot?.file_url
  if (!url) throw new Error('SARVAM_BATCH_DOWNLOAD_URL: missing file_url')
  const fileRes = await sarvamFetch('DOWNLOAD', url, {}, deadline)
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
  /** Absolute epoch-ms deadline for the whole batch job. Defaults to 90 s from now. */
  deadline?: number
}): Promise<SarvamStructuredResult> {
  const deadline = input.deadline ?? Date.now() + BATCH_TIMEOUT_MS
  const jobId = await createJob(input.apiKey, input.languageCode, input.model, deadline)
  await presignAndUpload(input.apiKey, jobId, input.audio, input.mimeType, deadline)
  await startJob(input.apiKey, jobId, deadline)
  const status = await pollUntilComplete(input.apiKey, jobId, deadline)
  const output = await downloadResult(input.apiKey, jobId, status, deadline)
  const parsed = resultFromSarvamJson(output, input.languageCode)
  return { ...parsed, usedBatch: true, diarizationLimitation: parsed.diarizationAvailable ? undefined : parsed.diarizationLimitation }
}

/**
 * Background mode for long consultations: create the job, upload the audio and start it, then return.
 * Each later status check is one short request, so recording length never meets a function time limit.
 */
export async function startSarvamBatchJob(input: {
  audio: Buffer
  mimeType: string
  languageCode?: string
  apiKey: string
  model: string
  deadline?: number
}): Promise<string> {
  const deadline = input.deadline ?? Date.now() + BATCH_TIMEOUT_MS
  const jobId = await createJob(input.apiKey, input.languageCode, input.model, deadline)
  await presignAndUpload(input.apiKey, jobId, input.audio, input.mimeType, deadline)
  await startJob(input.apiKey, jobId, deadline)
  return jobId
}

export type SarvamJobCheck =
  | { state: 'running' }
  | { state: 'completed'; result: SarvamStructuredResult }
  | { state: 'failed'; reason: string }

/** One status check; downloads and parses the result once the job has completed. */
export async function checkSarvamBatchJob(input: {
  apiKey: string
  jobId: string
  languageCode?: string
  deadline?: number
}): Promise<SarvamJobCheck> {
  const deadline = input.deadline ?? Date.now() + 45_000
  const res = await sarvamFetch('STATUS', `${JOB_URL}/${input.jobId}/status`, { headers: { 'api-subscription-key': input.apiKey } }, deadline)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw batchHttpError('STATUS', res.status, body)
  }
  const status = (await res.json()) as Record<string, unknown>
  const state = String(status.job_state ?? status.state ?? '')
  if (/failed/i.test(state)) return { state: 'failed', reason: 'provider reported job failure' }
  if (!/completed/i.test(state)) return { state: 'running' }
  const output = await downloadResult(input.apiKey, input.jobId, status, deadline)
  const parsed = resultFromSarvamJson(output, input.languageCode)
  return {
    state: 'completed',
    result: { ...parsed, usedBatch: true, diarizationLimitation: parsed.diarizationAvailable ? undefined : parsed.diarizationLimitation },
  }
}
