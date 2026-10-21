/**
 * LIVE provider verification (real Sarvam + real Gemini). Never runs in CI by default.
 *   LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/ai-pipeline
 *
 * Audio is SYNTHETIC: fictional sentences spoken by Sarvam TTS (bulbul:v3). No patient data is used.
 * Keys are read from .env.local and never printed. Output logs timings, providers and the synthetic
 * transcripts/questions as evidence.
 */
import path from 'path'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local') })

import { sarvamSpeechToText } from '@/lib/ai/providers/sarvam/stt'
import { completeJsonDetailed } from '@/lib/ai/json-llm'
import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'
import { validate } from '@/features/questionnaire/services/history-extraction'
import { EXTRACTION_SYSTEM_PROMPT, buildExtractionUserPrompt, groundDetected } from '@/features/questionnaire/services/extraction-prompt'
import {
  FOLLOW_UP_RESPONSE_SCHEMA,
  FOLLOW_UP_SYSTEM_PROMPT,
  buildFollowUpUserPrompt,
  validateFollowUpGeneration,
} from '@/features/followup/follow-up'
import { flattenTranscriptDocument, parseTranscriptDocument } from '@/lib/transcript/document'

const RUN = process.env.LIVE_AI === '1'
const live = RUN ? describe : describe.skip

// Fictional consultation snippets: Hindi in Devanagari + English words, as a real speaker would mix them.
const EAR_SPEECH = 'डॉक्टर साहब, मेरे left ear में तीन दिन से बहुत दर्द है, और कल रात से थोड़ा discharge भी आ रहा है।'
const THROAT_SPEECH = 'मेरा गला दो हफ्ते से खराब है, निगलने में दर्द होता है और आवाज़ भी बैठ गई है।'

async function synthesize(text: string): Promise<Buffer> {
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': process.env.SARVAM_API_KEY!.trim(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, target_language_code: 'hi-IN', model: 'bulbul:v3' }),
  })
  const json = (await res.json()) as { audios?: string[] }
  if (!res.ok || !json.audios?.[0]) throw new Error(`BLOCKED: Sarvam TTS failed (${res.status})`)
  return Buffer.from(json.audios[0], 'base64')
}

async function transcribe(text: string) {
  const wav = await synthesize(text)
  const t0 = Date.now()
  const result = await sarvamSpeechToText.transcribe({ base64: wav.toString('base64'), mimeType: 'audio/wav', languageCode: 'hi-IN' })
  const ms = Date.now() - t0
  const doc = parseTranscriptDocument(result.transcriptDocument)
  const flat = doc ? flattenTranscriptDocument(doc) : result.text
  return { result, flat, ms, bytes: wav.length }
}

async function followUps(region: 'ear' | 'throat', transcript: string) {
  const input = { region, transcript, verifiedHistory: [], intakeComplaint: null, answered: [] }
  const completion = await completeJsonDetailed(FOLLOW_UP_SYSTEM_PROMPT, buildFollowUpUserPrompt(input), {
    responseSchema: FOLLOW_UP_RESPONSE_SCHEMA,
    deadlineMs: 30_000,
    temperature: 0.2,
  })
  return { completion, generation: validateFollowUpGeneration(completion.data, transcript, []) }
}

live('LIVE AI pipeline (synthetic speech)', () => {
  const evidence: Record<string, unknown> = {}

  afterAll(() => {
    console.log(`LIVE_AI_EVIDENCE ${JSON.stringify(evidence, null, 2)}`)
  })

  let earTranscript = ''
  let throatTranscript = ''

  it('Sarvam STT transliterates Hindi to Roman script and keeps English words', async () => {
    if (!process.env.SARVAM_API_KEY?.trim()) throw new Error('BLOCKED: SARVAM_API_KEY missing')
    const ear = await transcribe(EAR_SPEECH)
    const throat = await transcribe(THROAT_SPEECH)
    earTranscript = ear.flat
    throatTranscript = throat.flat
    evidence.stt = {
      ear: { provider: ear.result.provider, model: ear.result.model, ms: ear.ms, audioBytes: ear.bytes, diarization: ear.result.diarizationAvailable, limitation: ear.result.diarizationLimitation ?? null, transcript: ear.flat },
      throat: { provider: throat.result.provider, model: throat.result.model, ms: throat.ms, diarization: throat.result.diarizationAvailable, transcript: throat.flat },
    }
    for (const t of [ear.flat, throat.flat]) {
      expect(t.trim().length).toBeGreaterThan(10)
      expect(/[ऀ-ॿ]/.test(t)).toBe(false) // no Devanagari: transliterated, not left in Hindi script
    }
    expect(ear.flat).toMatch(/dard/i) // Hindi kept as Hindi (romanized), not translated to "pain"
    expect(ear.flat).toMatch(/ear/i) // English word preserved
    expect(ear.flat).toMatch(/discharge/i)
    expect(throat.flat).toMatch(/gala|gale/i)
  }, 240_000)

  it('history extraction finds stated symptoms with verbatim evidence', async () => {
    if (!earTranscript) throw new Error('BLOCKED: no transcript from STT step')
    const schema = HISTORY_SCHEMAS.ear
    const t0 = Date.now()
    const completion = await completeJsonDetailed(EXTRACTION_SYSTEM_PROMPT, buildExtractionUserPrompt(schema, 'Consultation transcript', earTranscript), { deadlineMs: 30_000 })
    const raw = completion.data as { detected?: Array<Record<string, unknown>> }
    // Same normalisation the route applies for array-form details.
    const normalized = {
      detected: (raw.detected ?? []).map((d) =>
        Array.isArray(d.details)
          ? { ...d, details: Object.fromEntries((d.details as Array<{ field_id: string; value: string }>).map((x) => [x.field_id, x.value])) }
          : d,
      ),
    }
    const { grounded, dropped } = groundDetected(validate(normalized, schema), earTranscript)
    evidence.extraction = { provider: completion.provider, model: completion.model, ms: Date.now() - t0, grounded, dropped }
    const ids = grounded.map((g) => g.symptom_id)
    expect(ids).toContain('ear_pain')
    expect(ids).toContain('ear_discharge')
    expect(ids).not.toContain('tinnitus') // never stated
  }, 120_000)

  it('follow-up questions are derived from the transcript (different transcripts → different questions)', async () => {
    if (!earTranscript || !throatTranscript) throw new Error('BLOCKED: no transcripts from STT step')
    const t0 = Date.now()
    const ear = await followUps('ear', earTranscript)
    const t1 = Date.now()
    const throat = await followUps('throat', throatTranscript)
    const t2 = Date.now()
    evidence.followUps = {
      ear: { provider: ear.completion.provider, model: ear.completion.model, ms: t1 - t0, facts: ear.generation.statedFacts, gaps: ear.generation.gaps, questions: ear.generation.questions },
      throat: { provider: throat.completion.provider, model: throat.completion.model, ms: t2 - t1, facts: throat.generation.statedFacts, gaps: throat.generation.gaps, questions: throat.generation.questions },
    }
    expect(ear.generation.questions.length).toBeGreaterThan(0)
    expect(throat.generation.questions.length).toBeGreaterThan(0)
    const earTexts = new Set(ear.generation.questions.map((q) => q.text.toLowerCase()))
    const overlap = throat.generation.questions.filter((q) => earTexts.has(q.text.toLowerCase()))
    expect(overlap.length).toBeLessThan(Math.min(ear.generation.questions.length, throat.generation.questions.length))
    // Grounded facts quote the transcript they came from.
    expect(ear.generation.statedFacts.length).toBeGreaterThan(0)
  }, 120_000)
})
