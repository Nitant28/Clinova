import { getGeminiApiKey } from '@/lib/ai/gemini-stt'
import { DEFAULT_GEMINI_JSON_MODELS, geminiThinkingConfig } from '@/lib/ai/gemini-models'

/**
 * Bounded JSON completion for clinical-documentation helpers (history extraction, follow-up questions).
 *
 * Measured 2026-10-21 with this project's key (fictional input): gemini-3.7-flash took ~100 s per call —
 * longer than any serverless function limit, which is why extraction "never worked" in the browser.
 * gemini-3.5-flash with low thinking answered in ~1.4 s and gemini-flash-lite-latest in ~0.8 s.
 * Every attempt has a timeout and the whole call has a deadline, so a slow provider becomes a clear
 * error instead of a hung request.
 */

export type JsonCompletion = { data: unknown; provider: 'gemini' | 'groq'; model: string; ms: number }

export type LlmErrorCode = 'llm_not_configured' | 'llm_timeout' | 'llm_unavailable' | 'llm_malformed'

export class LlmError extends Error {
  constructor(readonly code: LlmErrorCode, message: string) {
    super(message)
    this.name = 'LlmError'
  }
}

export type JsonCompletionOptions = {
  /** Overall budget for all attempts. */
  deadlineMs?: number
  /** Per-attempt timeout. */
  attemptTimeoutMs?: number
  /** Gemini responseSchema (OpenAPI subset). Enforces shape server-side at the provider. */
  responseSchema?: Record<string, unknown>
  temperature?: number
}

function parseJsonContent(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim()
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    throw new LlmError('llm_malformed', 'AI response was not valid JSON')
  }
}

function geminiModels(): string[] {
  const configured = (process.env.GEMINI_JSON_MODEL || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
  return Array.from(new Set([...configured, ...DEFAULT_GEMINI_JSON_MODELS]))
}

function isTimeout(err: unknown) {
  const name = (err as Error)?.name
  return name === 'TimeoutError' || name === 'AbortError'
}

async function completeWithGemini(system: string, user: string, opts: JsonCompletionOptions): Promise<JsonCompletion> {
  const key = getGeminiApiKey()
  if (!key) throw new LlmError('llm_not_configured', 'No AI key configured (GEMINI_API_KEY)')

  const started = Date.now()
  const deadline = started + (opts.deadlineMs ?? 30_000)
  const attemptTimeout = opts.attemptTimeoutMs ?? 20_000
  let lastError: LlmError = new LlmError('llm_unavailable', 'AI service unavailable')

  for (const model of geminiModels()) {
    const remaining = deadline - Date.now()
    if (remaining < 1_500) {
      lastError = new LlmError('llm_timeout', 'AI service did not respond in time')
      break
    }
    const generationConfig: Record<string, unknown> = {
      temperature: opts.temperature ?? 0,
      responseMimeType: 'application/json',
    }
    if (opts.responseSchema) generationConfig.responseSchema = opts.responseSchema
    const thinking = geminiThinkingConfig(model)
    if (thinking) generationConfig.thinkingConfig = thinking

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(Math.min(attemptTimeout, remaining)),
        },
      )
      if (!res.ok) {
        // 404 = model retired for this key, 429/503 = capacity: try the next model.
        lastError = new LlmError(res.status === 401 || res.status === 403 ? 'llm_not_configured' : 'llm_unavailable', `AI service error (${res.status})`)
        if (res.status === 401 || res.status === 403) throw lastError
        continue
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
      }
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
      if (!text.trim()) {
        lastError = new LlmError('llm_malformed', 'AI service returned an empty response')
        continue
      }
      return { data: parseJsonContent(text), provider: 'gemini', model, ms: Date.now() - started }
    } catch (err) {
      if (err instanceof LlmError && err.code === 'llm_not_configured') throw err
      lastError = isTimeout(err)
        ? new LlmError('llm_timeout', 'AI service did not respond in time')
        : err instanceof LlmError
          ? err
          : new LlmError('llm_unavailable', 'AI service request failed')
    }
  }
  throw lastError
}

async function completeWithGroq(system: string, user: string, opts: JsonCompletionOptions): Promise<JsonCompletion> {
  const key = process.env.GROQ_API_KEY?.trim()
  if (!key) throw new LlmError('llm_not_configured', 'GROQ_API_KEY is not set')
  const started = Date.now()
  const model = process.env.GROQ_MODEL?.trim() || 'llama-3.1-8b-instant'
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: opts.temperature ?? 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: AbortSignal.timeout(opts.attemptTimeoutMs ?? 20_000),
    })
    if (!res.ok) throw new LlmError('llm_unavailable', `AI service error (${res.status})`)
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
    const content = json.choices?.[0]?.message?.content
    if (!content) throw new LlmError('llm_malformed', 'AI service returned an empty response')
    return { data: parseJsonContent(content), provider: 'groq', model, ms: Date.now() - started }
  } catch (err) {
    if (err instanceof LlmError) throw err
    throw isTimeout(err) ? new LlmError('llm_timeout', 'AI service did not respond in time') : new LlmError('llm_unavailable', 'AI service request failed')
  }
}

/** Provider selection: Groq only when explicitly configured, otherwise Gemini. */
export async function completeJsonDetailed(
  system: string,
  user: string,
  opts: JsonCompletionOptions = {},
): Promise<JsonCompletion> {
  if (process.env.GROQ_API_KEY?.trim()) return completeWithGroq(system, user, opts)
  return completeWithGemini(system, user, opts)
}

export async function completeJson(system: string, user: string, opts: JsonCompletionOptions = {}): Promise<unknown> {
  return (await completeJsonDetailed(system, user, opts)).data
}
