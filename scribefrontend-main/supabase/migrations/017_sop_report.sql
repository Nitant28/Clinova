-- ============================================================
-- Migration 017: SOP consultation report + clinician registration number
-- ============================================================
-- consultations.report holds the structured OPD report (chief complaints, history, examination, diagnosis,
-- investigations, procedures, medication reconciliation, prescription, advice, follow-up, red flags),
-- drafted from the recording and completed by the doctor. Existing columns (diagnosis_*, current_medications,
-- chief_complaint, examination_text, note_text) stay in sync for lists and older readers.
-- profiles.registration_number is printed in the report's sign-off and required to sign.
-- Additive only. Rollback: drop the two columns.

alter table public.consultations add column if not exists report jsonb;

alter table public.profiles add column if not exists registration_number text;
alter table public.profiles drop constraint if exists profiles_registration_number_len;
alter table public.profiles add constraint profiles_registration_number_len
  check (registration_number is null or char_length(registration_number) between 3 and 40);
