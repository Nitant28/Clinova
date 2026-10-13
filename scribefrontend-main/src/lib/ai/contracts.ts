export type SpeechToTextInput = {
  base64: string
  mimeType: string
  languageCode?: string
}

export type SpeechToTextSegment = {
  speakerId: string | null
  text: string
  startTimeSeconds?: number
  endTimeSeconds?: number
  reviewFlag?: string
}

export type SpeechToTextResult = {
  text: string
  model: string
  provider: string
  languageCode?: string
  diarizationAvailable?: boolean
  diarizationLimitation?: string
  segments?: SpeechToTextSegment[]
  transcriptDocument?: string
}

export interface SpeechToTextProvider {
  readonly id: string
  transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult>
}

export type ClinicalSummaryInput = {
  transcript?: string
  note?: string
  diagnosis?: string
  examination?: string
  medications?: string
  region?: string
  patientName?: string
  verified?: Array<{ symptom_id: string; evidence: string; details: Record<string, string | null> }>
}

export type ClinicalSummaryResult = {
  visitReport: string
  professionalBrief: string
  provider: string
  model: string
}

export interface ClinicalSummaryProvider {
  readonly id: string
  summarize(input: ClinicalSummaryInput): Promise<ClinicalSummaryResult>
}
