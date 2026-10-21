/** Measured 2026-10-21: gemini-3.5-flash (low thinking) ~1.4 s, gemini-flash-lite-latest ~0.8 s. */
export const DEFAULT_GEMINI_JSON_MODELS = ['gemini-3.5-flash', 'gemini-flash-lite-latest']

/**
 * Shared Gemini model selection for SDK-based callers (summary, analysis, clinical extraction, STT fallback).
 * The previous hard-coded first choice (gemini-3.7-flash) measured ~100 s per request on this account,
 * so every AI step timed out in serverless. Env overrides come first, then the measured fast defaults.
 */
export function geminiModelCandidates(...envNames: string[]): string[] {
  const configured = envNames
    .flatMap((name) => (process.env[name] || '').split(','))
    .map((m) => m.trim())
    .filter(Boolean)
  return Array.from(new Set([...configured, ...DEFAULT_GEMINI_JSON_MODELS]))
}

/** Low/zero thinking keeps latency in the 1–3 s range for documentation tasks. */
export function geminiThinkingConfig(model: string): Record<string, unknown> | undefined {
  if (/^gemini-2\.5/.test(model)) return { thinkingBudget: 0 }
  if (/^gemini-3/.test(model)) return { thinkingLevel: 'low' }
  return undefined
}

export const GEMINI_TEXT_TIMEOUT_MS = 25_000
export const GEMINI_MEDIA_TIMEOUT_MS = 45_000

/**
 * Runs `attempt` against each candidate model until one succeeds or the deadline passes.
 * The SDK timeout is per request; the deadline bounds the whole loop.
 */
export async function withGeminiModels<T>(
  models: string[],
  attempt: (model: string, timeoutMs: number) => Promise<T | null>,
  opts: { deadlineMs: number; perAttemptMs: number },
): Promise<{ value: T; model: string } | null> {
  const deadline = Date.now() + opts.deadlineMs
  for (const model of models) {
    const remaining = deadline - Date.now()
    if (remaining < 1_500) break
    try {
      const value = await attempt(model, Math.min(opts.perAttemptMs, remaining))
      if (value !== null && value !== undefined) return { value, model }
    } catch {
      // try the next model
    }
  }
  return null
}
