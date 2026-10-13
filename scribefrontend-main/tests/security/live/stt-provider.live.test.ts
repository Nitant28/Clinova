/**
 * Live STT against the configured provider. Never logs API keys or transcript PHI.
 * Run: LIVE_STT=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/stt-provider
 */

import path from 'path'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local') })
loadDotenv({ path: path.join(process.cwd(), '.env') })


function skipUnlessLive() {
  if (process.env.LIVE_STT !== '1') {
    throw new Error('LIVE_STT=1 required')
  }
}

function pcmWavSilence(durationMs = 400): Buffer {
  const sampleRate = 16000
  const samples = Math.floor((sampleRate * durationMs) / 1000)
  const dataSize = samples * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  return buf
}

describe('live STT provider', () => {
  const run = process.env.LIVE_STT === '1'

  it('uses an explicit configured provider key without revealing it', () => {
    if (!run) return
    skipUnlessLive()
    const provider = (process.env.AI_STT_PROVIDER || '').trim().toLowerCase() || 'sarvam-default'
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY?.trim())
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim())
    expect(hasSarvam || hasGemini).toBe(true)
    expect(provider.length).toBeGreaterThan(0)
  })

  it('calls the real Sarvam STT endpoint with synthetic audio when LIVE_STT=1', async () => {
    if (!run) return
    skipUnlessLive()
    const key = process.env.SARVAM_API_KEY?.trim()
    if (!key) {
      throw new Error('BLOCKED: SARVAM_API_KEY missing; cannot perform live STT')
    }
    const wav = pcmWavSilence(400)
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'synthetic.wav')
    form.append('model', process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4')
    form.append('mode', 'translit')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 60_000)
    const started = Date.now()
    let status = 0
    let ok = false
    let hasTranscriptField = false
    let hasDiarizationField = false
    try {
      const res = await fetch('https://api.sarvam.ai/speech-to-text', {
        method: 'POST',
        headers: { 'api-subscription-key': key },
        body: form,
        signal: controller.signal,
      })
      status = res.status
      ok = res.ok
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
      hasTranscriptField = typeof json.transcript === 'string' || typeof json.request_id === 'string'
      hasDiarizationField = Array.isArray(json.diarized_transcript) || Array.isArray(json.timestamps)
      const text = typeof json.transcript === 'string' ? json.transcript : ''
      const hasDevanagari = /[\u0900-\u097F]/.test(text)
      if (ok && text) {
        expect(hasDevanagari).toBe(false)
      }
    } finally {
      clearTimeout(timer)
    }
    console.log(
      JSON.stringify({
        liveStt: true,
        httpStatus: status,
        ok,
        elapsedMs: Date.now() - started,
        hasTranscriptField,
        hasDiarizationField,
        note: ok
          ? 'Provider accepted synthetic silence; speech-quality Hindi/English still needs consented spoken audio'
          : 'Provider rejected synthetic silence; credentials reached the network',
      }),
    )
    expect(status).toBeGreaterThan(0)
    expect(status).not.toBe(401)
    expect(status).not.toBe(403)
  }, 90_000)
})
