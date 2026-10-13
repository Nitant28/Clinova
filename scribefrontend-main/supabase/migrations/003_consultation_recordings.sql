-- Prototype: recording metadata + transcript (no binary audio).
-- Raw audio object storage is a later production step.

alter table public.consultations
  add column if not exists transcript_text text;

create table if not exists public.consultation_recordings (
  id                 uuid primary key default gen_random_uuid(),
  consultation_id    uuid not null references public.consultations(id) on delete cascade,
  patient_id         uuid not null references public.patients(id) on delete cascade,
  doctor_id          uuid not null references public.profiles(id) on delete cascade,
  mime_type          text,
  duration_seconds   integer,
  byte_size          integer,
  transcript         text not null,
  status             text not null default 'completed' check (status in ('completed', 'failed')),
  created_at         timestamptz not null default now()
);

alter table public.consultation_recordings enable row level security;

create policy "own recordings select" on public.consultation_recordings
  for select using (auth.uid() = doctor_id);

create policy "own recordings insert" on public.consultation_recordings
  for insert with check (auth.uid() = doctor_id);

create policy "own recordings update" on public.consultation_recordings
  for update using (auth.uid() = doctor_id);

create policy "own recordings delete" on public.consultation_recordings
  for delete using (auth.uid() = doctor_id);
