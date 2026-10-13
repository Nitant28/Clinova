/**
 * AI Provider Registry
 *
 * Single source of truth for AI provider selection.
 * Route handlers call these getters only.
 * Vendor SDKs stay in src/lib/ai/providers/<name>/.
 *
 * Production default:
 *   AI_STT_PROVIDER=sarvam (Sarvam saaras:v4 Batch translit + diarization; REST has no diarization)
 *   AI_SUMMARY_PROVIDER=gemini (Gemini for clinical extraction and summary)
 */

import type { ClinicalSummaryProvider, SpeechToTextProvider } from '@/lib/ai/contracts'
import { geminiSpeechToText } from '@/lib/ai/providers/gemini/stt-adapter'
import { geminiClinicalSummary } from '@/lib/ai/providers/gemini/summary'
import { sarvamSpeechToText } from '@/lib/ai/providers/sarvam/stt'

const STT_PROVIDERS: Record<string, SpeechToTextProvider> = {
  sarvam: sarvamSpeechToText,
  gemini: geminiSpeechToText,
}

const SUMMARY_PROVIDERS: Record<string, ClinicalSummaryProvider> = {
  gemini: geminiClinicalSummary,
}

/**
 * Returns the configured production STT provider.
 * Respects explicit AI_STT_PROVIDER if set, otherwise defaults to Sarvam,
 * falling back to Gemini if only Gemini key is available.
 */
export function getSpeechToTextProvider(): SpeechToTextProvider {
  const explicit = (process.env.AI_STT_PROVIDER?.trim() || '').toLowerCase()
  if (explicit && STT_PROVIDERS[explicit]) {
    return STT_PROVIDERS[explicit]
  }

  if (process.env.SARVAM_API_KEY?.trim()) {
    return sarvamSpeechToText
  }
  if (process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()) {
    return geminiSpeechToText
  }

  // Fail fast in production if no STT provider is configured
  return sarvamSpeechToText
}

/**
 * Returns the clinical summary and note generation provider.
 */
export function getClinicalSummaryProvider(): ClinicalSummaryProvider {
  const explicit = (process.env.AI_SUMMARY_PROVIDER?.trim() || '').toLowerCase()
  if (explicit && SUMMARY_PROVIDERS[explicit]) {
    return SUMMARY_PROVIDERS[explicit]
  }
  return geminiClinicalSummary
}
