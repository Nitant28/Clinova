-- Phase 01: private clinical media, tenant isolation, no anonymous inserts.
-- Forward-only. Does not drop tables or patient rows.

-- 1. Private buckets (public access disabled)
insert into storage.buckets (id, name, public)
values ('patient-media', 'patient-media', false)
on conflict (id) do update set public = false;

insert into storage.buckets (id, name, public)
values ('consultation-media', 'consultation-media', false)
on conflict (id) do update set public = false;

-- 2. Remove unrestricted authenticated Storage policies
drop policy if exists "auth read media" on storage.objects;
drop policy if exists "auth upload media" on storage.objects;
drop policy if exists "auth delete media" on storage.objects;
drop policy if exists "authenticated read patient-media" on storage.objects;
drop policy if exists "authenticated write patient-media" on storage.objects;
drop policy if exists "public read patient-media" on storage.objects;
drop policy if exists "public write patient-media" on storage.objects;

-- Clients must not read/write clinical objects. All access is via service-role
-- server endpoints after authorization. No replacement "authenticated" policies.

-- 3. patient_media: no public insert; members only for their clinic
drop policy if exists "public intake insert media" on public.patient_media;
drop policy if exists "clinic members select media" on public.patient_media;
drop policy if exists "clinic members insert media" on public.patient_media;
drop policy if exists "clinic members update media" on public.patient_media;
drop policy if exists "clinic members delete media" on public.patient_media;

create policy "clinic members select patient media"
  on public.patient_media for select
  using (
    exists (
      select 1 from public.clinic_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.clinic_id = patient_media.clinic_id
        and cm.user_id = auth.uid()
        and coalesce(p.platform_role, 'none') <> 'super_admin'
        and coalesce(p.account_status, 'active') = 'active'
    )
  );

create policy "clinic members insert patient media"
  on public.patient_media for insert
  with check (
    exists (
      select 1 from public.clinic_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.clinic_id = patient_media.clinic_id
        and cm.user_id = auth.uid()
        and coalesce(p.platform_role, 'none') <> 'super_admin'
        and coalesce(p.account_status, 'active') = 'active'
    )
    and uploaded_by = auth.uid()
  );

-- 4. Source / hash / duration (reuse table; no Base64 columns)
alter table public.patient_media
  add column if not exists source text not null default 'doctor'
    check (source in ('patient_intake', 'doctor'));

alter table public.patient_media
  add column if not exists content_sha256 text;

alter table public.patient_media
  add column if not exists duration_seconds integer;

alter table public.patient_media drop constraint if exists patient_media_document_type_check;
alter table public.patient_media
  add constraint patient_media_document_type_check
  check (document_type in ('clinical_image', 'prescription', 'report', 'scan', 'clinical_video', 'other'));

create unique index if not exists patient_media_clinic_hash_idx
  on public.patient_media (clinic_id, content_sha256)
  where content_sha256 is not null;

-- 5. Staging: service-role only (RLS on, no grants to anon/authenticated)
create table if not exists public.patient_media_staging (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null references public.clinics(id) on delete cascade,
  intake_link_id   uuid not null references public.patient_intake_links(id) on delete cascade,
  token_hash       text not null,
  storage_path     text not null unique,
  file_name        text,
  mime_type        text,
  file_size        integer,
  document_type    text not null,
  content_sha256   text,
  duration_seconds integer,
  created_at       timestamptz not null default now(),
  expires_at       timestamptz not null,
  claimed_at       timestamptz,
  patient_id       uuid references public.patients(id) on delete set null
);

alter table public.patient_media_staging enable row level security;
-- Intentionally no policies: anon and authenticated cannot select/insert.
-- Service role bypasses RLS for the intake API.

create unique index if not exists patient_media_staging_link_hash_idx
  on public.patient_media_staging (intake_link_id, content_sha256)
  where content_sha256 is not null and claimed_at is null;

create index if not exists patient_media_staging_expiry_idx
  on public.patient_media_staging (expires_at)
  where claimed_at is null;

-- 6. consultation_media tenant columns + policies
alter table public.consultation_media
  add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.consultation_media
  add column if not exists patient_id uuid references public.patients(id) on delete cascade;
alter table public.consultation_media
  add column if not exists uploaded_by uuid references public.profiles(id) on delete set null;

drop policy if exists "own media select" on public.consultation_media;
drop policy if exists "own media insert" on public.consultation_media;
drop policy if exists "own media delete" on public.consultation_media;
drop policy if exists "tenant consultation media select" on public.consultation_media;
drop policy if exists "tenant consultation media insert" on public.consultation_media;

create policy "clinic members select consultation media"
  on public.consultation_media for select
  using (
    clinic_id is not null
    and exists (
      select 1 from public.clinic_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.clinic_id = consultation_media.clinic_id
        and cm.user_id = auth.uid()
        and coalesce(p.platform_role, 'none') <> 'super_admin'
        and coalesce(p.account_status, 'active') = 'active'
    )
  );

create policy "clinic members insert consultation media"
  on public.consultation_media for insert
  with check (
    clinic_id is not null
    and uploaded_by = auth.uid()
    and exists (
      select 1 from public.clinic_members cm
      join public.profiles p on p.id = cm.user_id
      where cm.clinic_id = consultation_media.clinic_id
        and cm.user_id = auth.uid()
        and coalesce(p.platform_role, 'none') <> 'super_admin'
        and coalesce(p.account_status, 'active') = 'active'
    )
  );

revoke all on public.patient_media_staging from anon, authenticated;
grant all on public.patient_media_staging to service_role;
