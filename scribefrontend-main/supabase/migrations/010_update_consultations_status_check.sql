-- 010_update_consultations_status_check.sql
-- Expand consultations status check constraint to include full clinical lifecycle states

ALTER TABLE public.consultations DROP CONSTRAINT IF EXISTS consultations_status_check;
ALTER TABLE public.consultations ADD CONSTRAINT consultations_status_check CHECK (
  status IN (
    'CREATED',
    'CONSENT_PENDING',
    'CONSENT_GRANTED',
    'RECORDING',
    'PROCESSING',
    'AI_REVIEW',
    'DOCTOR_REVIEW',
    'CLINICAL_ENTRY',
    'COMPLETED',
    'CANCELLED',
    'TRANSCRIPTION_FAILED',
    'AI_PROCESSING_FAILED',
    'RECORDING_FAILED',
    'CONSENT_DECLINED',
    'draft',
    'completed'
  )
);
