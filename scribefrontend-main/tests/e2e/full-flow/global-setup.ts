/**
 * Builds the synthetic inputs for the full clinical-flow E2E, once:
 *  - consult.wav: a fictional doctor–patient exchange in two Sarvam TTS voices, fed to Chrome as the microphone
 *  - ear-photo.png / otoscopy.mp4: generated test-pattern media for upload
 * Nothing here is patient data.
 */
import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import { config as loadDotenv } from 'dotenv'
import { assertLocalTarget, GENERATED_DIR, MEDIA, loadFullFlowEnv } from './env'

const TURNS: { voice: string; text: string }[] = [
  { voice: 'rahul', text: 'नमस्ते, बताइए क्या तकलीफ है?' },
  { voice: 'priya', text: 'डॉक्टर साहब, मेरे left ear में तीन दिन से बहुत दर्द है।' },
  { voice: 'rahul', text: 'क्या कान से कुछ discharge या पानी आ रहा है? बुखार है?' },
  { voice: 'priya', text: 'हाँ, कल रात से थोड़ा पानी आ रहा है, और हल्का बुखार भी है।' },
]

async function speak(text: string, speaker: string): Promise<Buffer> {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY!.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, target_language_code: 'hi-IN', model: 'bulbul:v3', speaker, speech_sample_rate: 16000 }),
  })
  const json = (await res.json()) as { audios?: string[] }
  if (!res.ok || !json.audios?.[0]) throw new Error(`Sarvam TTS failed (${res.status})`)
  return Buffer.from(json.audios[0], 'base64')
}

function ffmpeg(args: string[]) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
}

export default async function globalSetup() {
  loadDotenv({ path: path.join(process.cwd(), '.env.local'), quiet: true })
  assertLocalTarget(loadFullFlowEnv())
  if (!process.env.SARVAM_API_KEY?.trim()) throw new Error('SARVAM_API_KEY is required (synthetic audio + transcription)')
  fs.mkdirSync(GENERATED_DIR, { recursive: true })

  if (!fs.existsSync(MEDIA.audio)) {
    const parts: string[] = []
    for (const [i, turn] of TURNS.entries()) {
      const file = path.join(GENERATED_DIR, `turn-${i}.wav`)
      fs.writeFileSync(file, await speak(turn.text, turn.voice))
      parts.push(file)
    }
    // Join with short pauses and resample to 48 kHz mono PCM, which Chrome's fake microphone plays reliably.
    const inputs = parts.flatMap((p) => ['-i', p])
    const filter =
      parts.map((_, i) => `[${i}:a]aresample=48000,apad=pad_dur=0.8[a${i}]`).join(';') +
      ';' +
      parts.map((_, i) => `[a${i}]`).join('') +
      `concat=n=${parts.length}:v=0:a=1[out]`
    ffmpeg([...inputs, '-filter_complex', filter, '-map', '[out]', '-ac', '1', '-c:a', 'pcm_s16le', MEDIA.audio])
    parts.forEach((p) => fs.rmSync(p, { force: true }))
  }
  if (!fs.existsSync(MEDIA.image)) ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=640x480:rate=1', '-frames:v', '1', MEDIA.image])
  if (!fs.existsSync(MEDIA.consultImage)) ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=640x480:rate=1', '-frames:v', '1', MEDIA.consultImage])
  if (!fs.existsSync(MEDIA.video)) {
    ffmpeg(['-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24', '-t', '2', '-pix_fmt', 'yuv420p', '-c:v', 'mpeg4', '-movflags', '+faststart', MEDIA.video])
  }
}
