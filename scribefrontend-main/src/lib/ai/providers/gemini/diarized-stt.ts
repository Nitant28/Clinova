import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from '@google/generative-ai'
import { GEMINI_MEDIA_TIMEOUT_MS, geminiModelCandidates, geminiThinkingConfig } from '@/lib/ai/gemini-models'
import { getGeminiApiKey, normalizeTranscript } from '@/lib/ai/gemini-stt'
import type { TranscriptSegment } from '@/lib/transcript/document'

/**
 * Gemini transcription with speaker turns. Speakers are told apart by voice, never by what they say,
 * and are only labelled A/B/C — the doctor assigns Doctor/Patient roles in the UI.
 */
export const DIARIZED_STT_PROMPT = `You are a medical consultation speech-to-text engine with speaker diarization.

Transcribe the entire audio faithfully, split into speaker turns.
- Tell speakers apart by their VOICE only. Label them "A", "B", "C"… in the order they first speak.
- Start a new segment whenever the speaker changes.
- Do not assign Doctor or Patient labels and do not guess roles from the wording.
- Do not summarize, omit, or add anything. Do not write a medical note.
- Do not translate. Write Hindi and other Indic speech in Latin/Roman letters, keeping the original words
  ("mere kaan mein dard hai", not "my ear hurts"). English words stay in English.
- start_seconds is when the segment begins in the audio.
- Transcribe the WHOLE recording to the very end, however long it is, even if phrases repeat.
- If a word is unclear, write [review] after it instead of guessing.`

const SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    segments: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          speaker: { type: SchemaType.STRING },
          start_seconds: { type: SchemaType.NUMBER },
          text: { type: SchemaType.STRING },
        },
        required: ['speaker', 'text'],
      },
    },
  },
  required: ['segments'],
}

type RawSegment = { speaker?: unknown; start_seconds?: unknown; text?: unknown }

/** Normalizes model output into transcript segments with stable "0", "1"… speaker ids. */
export function segmentsFromGemini(raw: unknown): TranscriptSegment[] {
  const list = (raw && typeof raw === 'object' ? (raw as { segments?: unknown }).segments : null) as RawSegment[] | null
  if (!Array.isArray(list)) return []
  const ids = new Map<string, string>()
  const out: TranscriptSegment[] = []
  for (const seg of list) {
    const text = typeof seg?.text === 'string' ? seg.text.trim() : ''
    if (!text) continue
    const label = typeof seg.speaker === 'string' && seg.speaker.trim() ? seg.speaker.trim().toUpperCase() : '?'
    if (!ids.has(label)) ids.set(label, String(ids.size))
    const prev = out[out.length - 1]
    // Merge consecutive pieces from the same speaker into one turn.
    if (prev && prev.speakerId === ids.get(label)) {
      prev.text = `${prev.text} ${text}`
      continue
    }
    // Gemini's start_seconds are not reliable (e.g. "2.36" meaning 2 min 36 s), so no timestamps are stored.
    out.push({ speakerId: ids.get(label)!, text })
  }
  return out
}

export async function transcribeWithGeminiDiarized(input: {
  base64: string
  mimeType: string
  languageCode?: string
  deadlineMs?: number
}): Promise<{ segments: TranscriptSegment[]; model: string }> {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('GEMINI_NOT_CONFIGURED: GEMINI_API_KEY is not set')
  const mimeType = (input.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm'
  const hint = input.languageCode ? `\nSpoken language hint: ${input.languageCode}.` : ''
  const genAI = new GoogleGenerativeAI(apiKey)
  const deadline = Date.now() + (input.deadlineMs ?? 60_000)
  let lastError: Error | null = null

  for (const modelName of geminiModelCandidates('GEMINI_STT_MODEL')) {
    const remaining = deadline - Date.now()
    if (remaining < 2_000) break
    try {
      const model = genAI.getGenerativeModel(
        {
          model: modelName,
          generationConfig: {
            temperature: 0,
            // Long consultations produce hundreds of segments; the default cap can cut the JSON short.
            maxOutputTokens: 65_536,
            responseMimeType: 'application/json',
            responseSchema: SCHEMA,
            ...({ thinkingConfig: geminiThinkingConfig(modelName) } as Record<string, unknown>),
          },
        },
        { timeout: Math.min(GEMINI_MEDIA_TIMEOUT_MS, remaining) },
      )
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: DIARIZED_STT_PROMPT + hint }, { inlineData: { mimeType, data: input.base64 } }] }],
      })
      const segments = segmentsFromGemini(JSON.parse(normalizeTranscript(result.response.text() ?? '{}')))
      if (segments.length) return { segments, model: modelName }
      lastError = new Error('GEMINI_EMPTY: no speech segments returned')
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }
  throw lastError ?? new Error('GEMINI_STT_FAILED: Gemini diarized transcription failed')
}

/**
 * Guards against a silently truncated transcript (seen with long audio): for recordings over 3 minutes,
 * fewer than ~0.8 transcribed characters per second of audio is treated as incomplete. Normal
 * consultation speech measured ~11 chars/s; a truncated 15-minute result measured 0.3.
 */
export function looksIncomplete(segments: TranscriptSegment[], durationSeconds: number | null | undefined): boolean {
  if (!durationSeconds || durationSeconds < 180) return false
  const chars = segments.reduce((n, s) => n + s.text.length, 0)
  return chars / durationSeconds < 0.8
}
