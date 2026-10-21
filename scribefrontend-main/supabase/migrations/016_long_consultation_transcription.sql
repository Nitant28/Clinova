-- ============================================================
-- Migration 016: background transcription for long consultations (15–30+ min)
-- ============================================================
-- Recordings above the serverless request-body limit (~4.5 MB ≈ 18 min) upload straight to a private
-- bucket with a one-time signed URL; the server runs the Sarvam Batch job in the background and the
-- browser polls. The audio object is deleted as soon as the transcript is saved (or the job fails).
--
-- No storage.objects policies are created: only the service role (server) can read or list this bucket,
-- and clients can write only through a short-lived signed upload URL for one exact path.
-- Rollback: drop column consultations.stt_job; delete bucket 'consultation-audio' once empty.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'consultation-audio',
  'consultation-audio',
  false,
  15728640, -- 15 MiB: ~60 min at the recorder's 32 kbps Opus
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- In-flight job: { provider, job_id, audio_path, mime_type, language_code, duration_seconds, bytes, started_at, state }
alter table public.consultations add column if not exists stt_job jsonb;
