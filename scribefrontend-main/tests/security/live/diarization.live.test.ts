/**
 * LIVE diarization check (real Sarvam TTS + real Sarvam Batch STT). Never runs in CI by default.
 *   LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/diarization
 *
 * A fictional doctor–patient exchange is spoken by two different synthetic voices and joined into one
 * recording, then sent through the same transcription path the app uses. No patient data is used.
 */
import path from 'path'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local') })

import { sarvamSpeechToText } from '@/lib/ai/providers/sarvam/stt'
import { orderedSpeakerIds, parseTranscriptDocument } from '@/lib/transcript/document'

const RUN = process.env.LIVE_AI === '1'
const live = RUN ? describe : describe.skip

// Doctor (male voice) and patient (female voice), Hindi with English clinical words.
const TURNS: { who: 'doctor' | 'patient'; text: string }[] = [
  { who: 'doctor', text: 'नमस्ते, बताइए क्या तकलीफ है?' },
  { who: 'patient', text: 'डॉक्टर साहब, मेरे left ear में तीन दिन से बहुत दर्द है।' },
  { who: 'doctor', text: 'क्या कान से कुछ discharge या पानी आ रहा है? बुखार है?' },
  { who: 'patient', text: 'हाँ, कल रात से थोड़ा पानी आ रहा है, और हल्का बुखार भी है।' },
]

const VOICES = { doctor: 'rahul', patient: 'priya' } as const

type Wav = { sampleRate: number; channels: number; bitsPerSample: number; data: Buffer }

function parseWav(buf: Buffer): Wav {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file')
  let offset = 12
  let fmt: Omit<Wav, 'data'> | null = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ') {
      fmt = { channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bitsPerSample: buf.readUInt16LE(body + 14) }
    } else if (id === 'data' && fmt) {
      return { ...fmt, data: buf.subarray(body, Math.min(buf.length, body + size)) }
    }
    offset = body + size + (size % 2)
  }
  throw new Error('WAV has no data chunk')
}

function joinWavs(parts: Wav[], gapSeconds = 0.7): Buffer {
  const { sampleRate, channels, bitsPerSample } = parts[0]
  for (const p of parts) {
    if (p.sampleRate !== sampleRate || p.channels !== channels || p.bitsPerSample !== bitsPerSample) throw new Error('voices returned different WAV formats')
  }
  const blockAlign = (channels * bitsPerSample) / 8
  const gap = Buffer.alloc(Math.round(sampleRate * gapSeconds) * blockAlign)
  const data = Buffer.concat(parts.flatMap((p, i) => (i ? [gap, p.data] : [p.data])))
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * blockAlign, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

async function speak(text: string, speaker: string): Promise<Wav> {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY!.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, target_language_code: 'hi-IN', model: 'bulbul:v3', speaker, speech_sample_rate: 16000 }),
  })
  const json = (await res.json()) as { audios?: string[] }
  if (!res.ok || !json.audios?.[0]) throw new Error(`BLOCKED: Sarvam TTS failed (${res.status})`)
  return parseWav(Buffer.from(json.audios[0], 'base64'))
}

live('LIVE diarization (two synthetic voices)', () => {
  jest.setTimeout(180_000)

  it('separates doctor and patient into two speakers, in conversation order', async () => {
    const clips = []
    for (const turn of TURNS) clips.push(await speak(turn.text, VOICES[turn.who]))
    const wav = joinWavs(clips)

    const started = Date.now()
    const result = await sarvamSpeechToText.transcribe({ base64: wav.toString('base64'), mimeType: 'audio/wav', languageCode: 'hi-IN' })
    const ms = Date.now() - started
    const doc = parseTranscriptDocument(result.transcriptDocument)!
    const speakers = orderedSpeakerIds(doc.segments)

    console.log(
      `LIVE_DIARIZATION_EVIDENCE ${JSON.stringify(
        {
          ms,
          audioSeconds: Math.round(clips.reduce((s, c) => s + c.data.length / ((c.sampleRate * c.channels * c.bitsPerSample) / 8), 0)),
          diarizationAvailable: result.diarizationAvailable,
          limitation: result.diarizationLimitation ?? null,
          speakers,
          segments: doc.segments.map((s) => ({ speaker: s.speakerId, start: s.startTimeSeconds, text: s.text })),
        },
        null,
        2,
      )}`,
    )

    expect(result.diarizationAvailable).toBe(true)
    expect(speakers.length).toBeGreaterThanOrEqual(2)
    // Turns alternate doctor → patient → doctor → patient, so the speaker label must change at least 3 times.
    const labels = doc.segments.map((s) => s.speakerId).filter(Boolean)
    const changes = labels.filter((l, i) => i > 0 && l !== labels[i - 1]).length
    expect(changes).toBeGreaterThanOrEqual(3)
    // Content survives: romanized Hindi plus the English clinical words.
    const text = doc.segments.map((s) => s.text).join(' ')
    expect(text).toMatch(/ear/i)
    expect(text).toMatch(/discharge/i)
    expect(/[ऀ-ॿ]/.test(text)).toBe(false)
  })
})
