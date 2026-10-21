/** Synthetic consultation audio for live provider tests: Sarvam TTS voices joined into one recording. */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

export type Wav = { sampleRate: number; channels: number; bitsPerSample: number; data: Buffer }

export function parseWav(buf: Buffer): Wav {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file')
  let offset = 12
  let fmt: Omit<Wav, 'data'> | null = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const body = offset + 8
    if (id === 'fmt ') fmt = { channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4), bitsPerSample: buf.readUInt16LE(body + 14) }
    else if (id === 'data' && fmt) return { ...fmt, data: buf.subarray(body, Math.min(buf.length, body + size)) }
    offset = body + size + (size % 2)
  }
  throw new Error('WAV has no data chunk')
}

export function wavSeconds(w: Wav) {
  return w.data.length / ((w.sampleRate * w.channels * w.bitsPerSample) / 8)
}

export function joinWavs(parts: Wav[], gapSeconds = 0.7): Buffer {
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

export async function speak(text: string, speaker: string): Promise<Wav> {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY!.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, target_language_code: 'hi-IN', model: 'bulbul:v3', speaker, speech_sample_rate: 16000 }),
  })
  const json = (await res.json()) as { audios?: string[] }
  if (!res.ok || !json.audios?.[0]) throw new Error(`BLOCKED: Sarvam TTS failed (${res.status})`)
  return parseWav(Buffer.from(json.audios[0], 'base64'))
}

/** Re-encodes WAV to WebM/Opus — the format Chrome's MediaRecorder actually uploads. */
export function toWebm(wav: Buffer): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-audio-'))
  const src = path.join(dir, 'in.wav')
  const out = path.join(dir, 'out.webm')
  fs.writeFileSync(src, wav)
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-c:a', 'libopus', '-b:a', '32k', out])
  const buf = fs.readFileSync(out)
  fs.rmSync(dir, { recursive: true, force: true })
  return buf
}
