/**
 * LIVE long-consultation check: does diarized transcription hold up on a multi-minute visit?
 *   LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/stt-long
 *
 * Fictional two-voice consultation (~3 min) from Sarvam TTS, encoded as WebM/Opus like the browser.
 * Measures each path the app can take: Sarvam Batch (diarized), Sarvam REST (no speakers), Gemini (diarized).
 */
import path from 'path'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local'), quiet: true })

import { transcribeWithSarvamBatch } from '@/lib/ai/providers/sarvam/batch-stt'
import { transcribeWithSarvam } from '@/lib/ai/providers/sarvam/stt'
import { transcribeWithGeminiDiarized } from '@/lib/ai/providers/gemini/diarized-stt'
import type { TranscriptSegment } from '@/lib/transcript/document'
import { joinWavs, speak, toWebm, wavSeconds } from './synthetic-audio'

const RUN = process.env.LIVE_AI === '1'
const live = RUN ? describe : describe.skip

const LINES: Array<['D' | 'P', string]> = [
  ['D', 'नमस्ते, बैठिए। बताइए आज क्या तकलीफ है?'],
  ['P', 'डॉक्टर साहब, पिछले एक हफ्ते से मेरे left ear में दर्द है और सुनाई भी कम दे रहा है।'],
  ['D', 'दर्द लगातार रहता है या बीच बीच में आता है?'],
  ['P', 'ज़्यादातर रात को बढ़ जाता है, दिन में थोड़ा कम रहता है।'],
  ['D', 'कान से कोई discharge या पानी निकला है?'],
  ['P', 'हाँ, परसों से पीला सा पानी आ रहा है, थोड़ी बदबू भी है।'],
  ['D', 'बुखार या सिर दर्द?'],
  ['P', 'हल्का बुखार था दो दिन, अब नहीं है। सिर दर्द कभी कभी होता है।'],
  ['D', 'चक्कर आते हैं? या कान में सीटी जैसी आवाज़?'],
  ['P', 'चक्कर नहीं, लेकिन कभी कभी भन भन की आवाज़ आती है।'],
  ['D', 'पहले कभी ऐसा हुआ है? बचपन में कान बहता था?'],
  ['P', 'बचपन में एक बार हुआ था, पर फिर ठीक हो गया।'],
  ['D', 'नहाते समय कान में पानी जाता है? swimming करते हैं?'],
  ['P', 'नहीं, swimming नहीं करता। नहाते समय ध्यान रखता हूँ।'],
  ['D', 'अभी कोई दवा ले रहे हैं? कोई ear drops डाले?'],
  ['P', 'chemist से एक drop लिया था, नाम याद नहीं, दो दिन डाला।'],
  ['D', 'किसी दवा से allergy है?'],
  ['P', 'हाँ, penicillin से rash हो जाता है।'],
  ['D', 'ठीक है, ये important है। sugar या BP की problem?'],
  ['P', 'sugar नहीं है, BP थोड़ा high रहता है, उसकी गोली लेता हूँ।'],
  ['D', 'अच्छा, अब मैं कान देखता हूँ। सिर थोड़ा उस तरफ कीजिए।'],
  ['P', 'ठीक है।'],
  ['D', 'Eardrum में छेद दिख रहा है और infection है। मैं drops और दवा लिख रहा हूँ।'],
  ['P', 'कितने दिन में ठीक होगा डॉक्टर साहब?'],
]

const VOICES = { D: 'rahul', P: 'amit' } // same-gender voices: the harder case

function speakerChanges(segs: TranscriptSegment[]) {
  const labels = segs.map((s) => s.speakerId).filter(Boolean)
  return labels.filter((l, i) => i > 0 && l !== labels[i - 1]).length
}

live('LIVE long consultation (~3 min, two male voices)', () => {
  jest.setTimeout(20 * 60_000)
  let webm: Buffer
  let seconds = 0
  const evidence: Record<string, unknown> = {}

  beforeAll(async () => {
    const clips = []
    for (const [who, text] of LINES) clips.push(await speak(text, VOICES[who]))
    const wav = joinWavs(clips, 0.9)
    seconds = Math.round(clips.reduce((s, c) => s + wavSeconds(c), 0) + 0.9 * (clips.length - 1))
    webm = toWebm(wav)
    evidence.audio = { seconds, webmKB: Math.round(webm.length / 1024), turns: LINES.length }
  })

  afterAll(() => console.log(`STT_LONG_EVIDENCE ${JSON.stringify(evidence, null, 2)}`))

  it('Sarvam Batch (diarized) handles the full visit', async () => {
    const t = Date.now()
    try {
      const r = await transcribeWithSarvamBatch({
        audio: webm,
        mimeType: 'audio/webm',
        languageCode: 'hi-IN',
        apiKey: process.env.SARVAM_API_KEY!.trim(),
        model: process.env.SARVAM_STT_MODEL?.trim() || 'saaras:v4',
        deadline: Date.now() + 300_000,
      })
      evidence.sarvamBatch = { ms: Date.now() - t, diarized: r.diarizationAvailable, segments: r.segments.length, speakerChanges: speakerChanges(r.segments), sample: r.segments.slice(-3).map((s) => `[${s.speakerId}] ${s.text}`) }
    } catch (e) {
      evidence.sarvamBatch = { ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 160) : String(e) }
    }
  })

  it('Sarvam REST (no diarization) on the same audio', async () => {
    const prev = process.env.SARVAM_DIARIZATION
    process.env.SARVAM_DIARIZATION = 'off'
    const t = Date.now()
    try {
      const r = await transcribeWithSarvam({ base64: webm.toString('base64'), mimeType: 'audio/webm', languageCode: 'hi-IN' })
      evidence.sarvamRest = { ms: Date.now() - t, chars: r.transcript.length, tail: r.transcript.slice(-120) }
    } catch (e) {
      evidence.sarvamRest = { ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 200) : String(e) }
    } finally {
      if (prev === undefined) delete process.env.SARVAM_DIARIZATION
      else process.env.SARVAM_DIARIZATION = prev
    }
  })

  it('Gemini (diarized) on the same audio', async () => {
    const t = Date.now()
    try {
      const r = await transcribeWithGeminiDiarized({ base64: webm.toString('base64'), mimeType: 'audio/webm', languageCode: 'hi-IN', deadlineMs: 180_000 })
      evidence.gemini = { ms: Date.now() - t, model: r.model, segments: r.segments.length, speakerChanges: speakerChanges(r.segments), sample: r.segments.slice(-3).map((s) => `[${s.speakerId}] ${s.text}`) }
    } catch (e) {
      evidence.gemini = { ms: Date.now() - t, error: e instanceof Error ? e.message.slice(0, 160) : String(e) }
    }
  })
})
