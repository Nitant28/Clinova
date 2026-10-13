/**
 * Consultation State Machine
 *
 * Enforces valid transitions for the consultation lifecycle.
 * No API should be able to arbitrarily jump from one state to another.
 * All transitions are validated server-side.
 *
 * Full lifecycle:
 * CREATED → CONSENT_PENDING → CONSENT_GRANTED → RECORDING → PROCESSING
 *   → AI_REVIEW → DOCTOR_REVIEW → CLINICAL_ENTRY → COMPLETED
 *
 * Failure states:
 *   CONSENT_DECLINED, RECORDING_FAILED, TRANSCRIPTION_FAILED,
 *   AI_PROCESSING_FAILED, CANCELLED
 *
 * Recovery transitions (failure → retry):
 *   TRANSCRIPTION_FAILED → RECORDING (retry recording)
 *   AI_PROCESSING_FAILED → PROCESSING (retry AI)
 */

import type { ConsultationState } from '@/types/database'

/**
 * Allowed forward (and recovery) transitions.
 * A state not present here has no valid next states.
 */
const ALLOWED_TRANSITIONS: Partial<Record<ConsultationState, ConsultationState[]>> = {
  CREATED: ['CONSENT_PENDING', 'CONSENT_GRANTED', 'RECORDING', 'CLINICAL_ENTRY', 'CANCELLED'],
  CONSENT_PENDING: ['CONSENT_GRANTED', 'RECORDING', 'CONSENT_DECLINED', 'CANCELLED'],
  CONSENT_GRANTED: ['RECORDING', 'CLINICAL_ENTRY', 'CANCELLED'],
  RECORDING: ['PROCESSING', 'RECORDING_FAILED', 'CLINICAL_ENTRY', 'CANCELLED'],
  PROCESSING: ['AI_REVIEW', 'RECORDING', 'TRANSCRIPTION_FAILED', 'AI_PROCESSING_FAILED', 'CLINICAL_ENTRY', 'CANCELLED'],
  AI_REVIEW: ['DOCTOR_REVIEW', 'CLINICAL_ENTRY', 'CANCELLED'],
  DOCTOR_REVIEW: ['CLINICAL_ENTRY', 'RECORDING', 'COMPLETED', 'CANCELLED'],
  CLINICAL_ENTRY: ['COMPLETED', 'DOCTOR_REVIEW', 'RECORDING', 'CANCELLED'],
  TRANSCRIPTION_FAILED: ['RECORDING', 'CLINICAL_ENTRY', 'CANCELLED'],
  AI_PROCESSING_FAILED: ['PROCESSING', 'DOCTOR_REVIEW', 'CLINICAL_ENTRY', 'CANCELLED'],
  RECORDING_FAILED: ['RECORDING', 'CONSENT_GRANTED', 'CLINICAL_ENTRY', 'CANCELLED'],
  CONSENT_DECLINED: ['CLINICAL_ENTRY', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  draft: ['CREATED', 'CLINICAL_ENTRY', 'COMPLETED', 'CANCELLED'],
}

/**
 * Returns true if the transition from `current` to `next` is valid.
 */
export function isValidStateTransition(
  current: ConsultationState,
  next: ConsultationState,
): boolean {
  if (current === next) return true
  const allowed = ALLOWED_TRANSITIONS[current]
  if (!allowed) return false
  return allowed.includes(next)
}

/**
 * Returns all valid next states for the given current state.
 */
export function getAllowedTransitions(current: ConsultationState): ConsultationState[] {
  return ALLOWED_TRANSITIONS[current] ?? []
}

/**
 * Returns true if the state is a terminal failure state.
 */
export function isFailureState(state: ConsultationState): boolean {
  return (
    state === 'CONSENT_DECLINED' ||
    state === 'RECORDING_FAILED' ||
    state === 'TRANSCRIPTION_FAILED' ||
    state === 'AI_PROCESSING_FAILED' ||
    state === 'CANCELLED'
  )
}

/**
 * Returns true if the consultation is in a retryable failure state.
 */
export function isRetryableFailure(state: ConsultationState): boolean {
  return (
    state === 'RECORDING_FAILED' ||
    state === 'TRANSCRIPTION_FAILED' ||
    state === 'AI_PROCESSING_FAILED'
  )
}

/**
 * Returns true if the consultation is complete (no further clinical action needed).
 */
export function isCompleted(state: ConsultationState): boolean {
  return state === 'COMPLETED'
}

export function isCompletedConsultation(status?: string | null) {
  return (status ?? '').toUpperCase() === 'COMPLETED'
}

export function consultationStatusLabel(status?: string | null) {
  if (!status) return 'Draft'
  if (isCompletedConsultation(status)) return 'Completed'
  return getStateLabel(status as ConsultationState)
}

/**
 * Returns a human-readable label for the consultation state.
 */
export function getStateLabel(state: ConsultationState): string {
  const labels: Record<ConsultationState, string> = {
    CREATED: 'Created',
    CONSENT_PENDING: 'Awaiting Consent',
    CONSENT_GRANTED: 'Consent Granted',
    RECORDING: 'Recording',
    PROCESSING: 'Processing Audio',
    AI_REVIEW: 'AI Analysis',
    DOCTOR_REVIEW: 'Doctor Review Required',
    CLINICAL_ENTRY: 'Clinical Entry',
    COMPLETED: 'Completed',
    CONSENT_DECLINED: 'Consent Declined',
    RECORDING_FAILED: 'Recording Failed',
    TRANSCRIPTION_FAILED: 'Transcription Failed — Retry Available',
    AI_PROCESSING_FAILED: 'AI Processing Failed — Retry Available',
    CANCELLED: 'Cancelled',
    draft: 'Draft',
  }
  return labels[state] ?? state
}
