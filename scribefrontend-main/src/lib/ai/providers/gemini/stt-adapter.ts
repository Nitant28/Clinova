import { transcribeAudioWithGemini } from '@/lib/ai/gemini-stt'
import type { SpeechToTextProvider } from '@/lib/ai/contracts'
import {
  documentFromPlainText,
  flattenTranscriptDocument,
  serializeTranscriptDocument,
} from '@/lib/transcript/document'
import { GEMINI_NO_DIARIZATION } from '@/lib/transcript/diarization'

export const geminiSpeechToText: SpeechToTextProvider = {
  id: 'gemini',
  async transcribe(input) {
    const result = await transcribeAudioWithGemini(input)
    const document = documentFromPlainText(result.text, {
      diarizationAvailable: false,
      diarizationLimitation: GEMINI_NO_DIARIZATION,
      languageCode: input.languageCode,
    })
    return {
      text: flattenTranscriptDocument(document),
      model: result.model,
      provider: 'gemini',
      languageCode: input.languageCode,
      diarizationAvailable: false,
      diarizationLimitation: GEMINI_NO_DIARIZATION,
      segments: document.segments,
      transcriptDocument: serializeTranscriptDocument(document),
    }
  },
}
