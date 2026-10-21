/** Recording limits shared by the browser and the server. */

/** ~58 min at the recorder's 32 kbps Opus; also keeps the Gemini backup inside its 20 MB inline-request limit. */
export const MAX_JOB_AUDIO_BYTES = 14 * 1024 * 1024

/** Recording stops itself here so the upload always fits; well above the 30-minute target. */
export const MAX_RECORDING_SECONDS = 55 * 60

/**
 * Recordings at or below this size use the single-request route (fast, proven for short clips).
 * Larger ones upload straight to storage and run as a background job. ~1.9 MB ≈ 8 minutes at 32 kbps.
 * NEXT_PUBLIC_STT_SYNC_MAX_BYTES=0 forces background jobs for every recording (used by the E2E build).
 */
export const SYNC_MAX_BYTES = (() => {
  const raw = process.env.NEXT_PUBLIC_STT_SYNC_MAX_BYTES
  const n = raw === undefined || raw === '' ? NaN : Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : 2_000_000
})()

/** How often the browser asks whether a background job has finished, and how long it keeps asking. */
export const JOB_POLL_INTERVAL_MS = 3_000
export const JOB_CLIENT_TIMEOUT_MS = 25 * 60_000
