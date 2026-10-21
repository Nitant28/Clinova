/**
 * LIVE 10- and 15-minute consultation check (timing, completeness, speaker labels).
 *   LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/stt-very-long
 *
 * A fictional two-voice exchange is looped to the target length and encoded as 32 kbps Opus/WebM — the
 * exact format and bitrate of the in-app recorder — so upload size and provider timing match production.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local'), quiet: true })

import { checkSarvamBatchJob, startSarvamBatchJob } from '@/lib/ai/providers/sarvam/batch-stt'
import { transcribeWithGeminiDiarized } from '@/lib/ai/providers/gemini/diarized-stt'
import type { TranscriptSegment } from '@/lib/transcript/document'
import { joinWavs, speak } from './synthetic-audio'

const RUN = process.env.LIVE_AI === '1'
const live = RUN ? describe : describe.skip
const MINUTES = (process.env.STT_LONG_MINUTES || '10,15').split(',').map(Number)

const LINES: Array<['D' | 'P', string]> = [
  ['D', 'नमस्ते, बताइए आज क्या तकलीफ है?'],
  ['P', 'डॉक्टर साहब, एक हफ्ते से left ear में दर्द है और सुनाई कम दे रहा है।'],
  ['D', 'कान से कोई discharge या पानी निकला है?'],
  ['P', 'हाँ, परसों से पीला सा पानी आ रहा है।'],
  ['D', 'बुखार या चक्कर?'],
  ['P', 'हल्का बुखार था, चक्कर नहीं।'],
  ['D', 'किसी दवा से allergy है?'],
  ['P', 'हाँ, penicillin से rash हो जाता है।'],
]

function speakerChanges(segs: TranscriptSegment[]) {
  const labels = segs.map((s) => s.speakerId).filter(Boolean)
  return labels.filter((l, i) => i > 0 && l !== labels[i - 1]).length
}

live('LIVE 10/15-minute consultations', () => {
  jest.setTimeout(60 * 60_000)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-long-'))
  const base = path.join(dir, 'base.wav')
  const evidence: Record<string, unknown> = {}
  let baseSeconds = 0

  beforeAll(async () => {
    const clips = []
    for (const [who, text] of LINES) clips.push(await speak(text, who === 'D' ? 'rahul' : 'priya'))
    fs.writeFileSync(base, joinWavs(clips, 0.9))
    baseSeconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', base]).toString().trim())
  })

  afterAll(() => {
    console.log(`STT_VERY_LONG_EVIDENCE ${JSON.stringify(evidence, null, 2)}`)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  for (const minutes of MINUTES) {
    it(`${minutes}-minute recording`, async () => {
      const out = path.join(dir, `${minutes}min.webm`)
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-stream_loop', '-1', '-i', base, '-t', String(minutes * 60), '-c:a', 'libopus', '-b:a', '32k', out])
      const webm = fs.readFileSync(out)
      const expectedTurns = Math.floor((minutes * 60) / (baseSeconds + 0.0001)) * LINES.length
      const row: Record<string, unknown> = { sizeMB: Number((webm.length / 1024 / 1024).toFixed(2)), expectedTurnsApprox: expectedTurns }

      // The app's background path: start the job, then one status check every 3 s.
      let t = Date.now()
      try {
        const apiKey = process.env.SARVAM_API_KEY!.trim()
        const jobId = await startSarvamBatchJob({ audio: webm, mimeType: 'audio/webm', languageCode: 'hi-IN', apiKey, model: process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4' })
        const startedMs = Date.now() - t
        let checks = 0
        for (;;) {
          await new Promise((r) => setTimeout(r, 3_000))
          checks++
          const c = await checkSarvamBatchJob({ apiKey, jobId, languageCode: 'hi-IN' })
          if (c.state === 'running') {
            if (Date.now() - t > 20 * 60_000) throw new Error('job exceeded 20 min')
            continue
          }
          if (c.state === 'failed') throw new Error(`job failed: ${c.reason}`)
          const r = c.result
          row.sarvam = { ms: Date.now() - t, startMs: startedMs, statusChecks: checks, diarized: r.diarizationAvailable, segments: r.segments.length, speakerChanges: speakerChanges(r.segments), lastSegmentStart: r.segments.at(-1)?.startTimeSeconds ?? null, chars: r.transcript.length }
          break
        }
      } catch (e) {
        row.sarvam = { ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 160) : String(e) }
      }

      if (process.env.STT_LONG_SKIP_GEMINI === '1') {
        evidence[`${minutes}min`] = row
        return
      }
      t = Date.now()
      try {
        const r = await transcribeWithGeminiDiarized({ base64: webm.toString('base64'), mimeType: 'audio/webm', languageCode: 'hi-IN', deadlineMs: 400_000 })
        row.gemini = { ms: Date.now() - t, model: r.model, segments: r.segments.length, speakerChanges: speakerChanges(r.segments), lastSegmentStart: r.segments.at(-1)?.startTimeSeconds ?? null, chars: r.segments.reduce((n, s) => n + s.text.length, 0) }
      } catch (e) {
        row.gemini = { ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 160) : String(e) }
      }
      evidence[`${minutes}min`] = row
    })
  }
})
