import crypto from 'crypto'
import type { FollowUpInput } from './follow-up'

/** Stable hash of everything that can change the questions. Same hash → reuse stored questions. */
export function followUpInputHash(input: FollowUpInput): string {
  const canonical = JSON.stringify({
    v: 1,
    region: input.region ?? null,
    transcript: input.transcript.trim(),
    history: input.verifiedHistory.map((h) => [h.label, Object.entries(h.details).sort()]),
    intake: input.intakeComplaint?.trim() ?? '',
    answered: input.answered.map((a) => [a.question.trim(), a.answer.trim()]),
  })
  return crypto.createHash('sha256').update(canonical).digest('hex')
}
