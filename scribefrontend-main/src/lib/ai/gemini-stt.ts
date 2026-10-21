import { GoogleGenerativeAI } from '@google/generative-ai'
import { GEMINI_MEDIA_TIMEOUT_MS, geminiModelCandidates, geminiThinkingConfig } from '@/lib/ai/gemini-models'

export const STT_PROMPT = `You are a medical consultation speech-to-text engine.

Transcribe the entire audio faithfully.
- Do not summarize.
- Do not omit clinically relevant statements.
- Do not add information that was not spoken.
- Do not generate a medical note or diagnosis.
- Do not translate into English.
- Write Hindi and other Indic-language speech in Latin/Roman characters (transliteration), keeping the original words: "mere kaan mein dard hai", not "my ear hurts".
- English speech stays in English.
- Keep mixed Hindi-English wording; do not drop English words.
- Do not assign Doctor or Patient labels. Do not guess speakers from the wording.
- Return a single chronological transcript in Roman script only.
- If a word or language is uncertain, write [review] after that span instead of inventing a translation.

Return ONLY the transcript text.`

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || ''
  return key || null
}

export function normalizeTranscript(raw: string): string {
  let text = raw.trim()
  if (text.startsWith('```')) {
    text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim()
  }
  return text
}

export async function transcribeAudioWithGemini(input: {
  base64: string
  mimeType: string
  languageCode?: string
}): Promise<{ text: string; model: string }> {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set')

  const mimeType = (input.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm'
  const languageHint = input.languageCode
    ? `\nSpoken language hint: ${input.languageCode}. Transliterate Indic speech to Roman script; do not translate.`
    : ''

  const genAI = new GoogleGenerativeAI(apiKey)
  let lastError: Error | null = null
  const deadline = Date.now() + 60_000

  for (const modelName of geminiModelCandidates('GEMINI_STT_MODEL')) {
    const remaining = deadline - Date.now()
    if (remaining < 2_000) break
    try {
      const model = genAI.getGenerativeModel(
        {
          model: modelName,
          generationConfig: {
            temperature: 0,
            ...({ thinkingConfig: geminiThinkingConfig(modelName) } as Record<string, unknown>),
          },
        },
        { timeout: Math.min(GEMINI_MEDIA_TIMEOUT_MS, remaining) },
      )
      const result = await model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [
              { text: STT_PROMPT + languageHint },
              { inlineData: { mimeType, data: input.base64 } },
            ],
          },
        ],
      })
      const text = normalizeTranscript(result.response.text() ?? '')
      return { text, model: modelName }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }

  throw lastError ?? new Error('Gemini transcription failed')
}
