-- ============================================================
-- Migration 015: duplicate-file detection is per patient, not per clinic
-- ============================================================
-- Before: a unique index on (clinic_id, content_sha256) meant identical bytes could exist only once per
-- clinic, and the upload code reused whichever row matched — possibly another patient's. An upload for
-- patient B of a file already stored for patient A silently linked B's consultation to A's media.
--
-- After: the same file is reused only within the same patient's record.
-- Safe to apply: the new index is strictly looser, so every existing row already satisfies it.
-- Rollback: drop patient_media_patient_hash_idx and recreate patient_media_clinic_hash_idx
-- (only fails if two patients now hold identical bytes, which is the intended new behaviour).

create unique index if not exists patient_media_patient_hash_idx
  on public.patient_media (clinic_id, patient_id, content_sha256)
  where content_sha256 is not null;

drop index if exists public.patient_media_clinic_hash_idx;
