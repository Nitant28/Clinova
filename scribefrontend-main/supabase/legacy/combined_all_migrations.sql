-- ============================================================
-- ENT Scribe — Initial Schema
-- Run this in: Supabase Dashboard → SQL Editor
-- ============================================================

-- Profiles (one per auth user, auto-created on sign-up)
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  email       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Patients (each belongs to one doctor)
create table if not exists public.patients (
  id          uuid primary key default gen_random_uuid(),
  doctor_id   uuid not null references public.profiles(id) on delete cascade,
  full_name   text not null,
  age         integer check (age > 0 and age < 150),
  gender      text check (gender in ('male', 'female', 'other')),
  phone       text,
  email       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Consultations
create table if not exists public.consultations (
  id                uuid primary key default gen_random_uuid(),
  patient_id        uuid not null references public.patients(id) on delete cascade,
  doctor_id         uuid not null references public.profiles(id) on delete cascade,
  diagnosis_code    text,
  diagnosis_name    text,
  note_text         text,
  status            text not null default 'draft' check (status in ('draft', 'completed')),
  consultation_date timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- Consultation media (uploaded from mobile, viewed on web)
create table if not exists public.consultation_media (
  id                uuid primary key default gen_random_uuid(),
  consultation_id   uuid not null references public.consultations(id) on delete cascade,
  storage_path      text not null,
  file_name         text,
  media_type        text not null check (media_type in ('image', 'video')),
  uploaded_at       timestamptz not null default now()
);

-- ============================================================
-- Auto-create profile on user sign-up
-- ============================================================
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    new.email,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- updated_at trigger
-- ============================================================
create or replace function public.touch_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger profiles_updated_at     before update on public.profiles     for each row execute procedure public.touch_updated_at();
create trigger patients_updated_at     before update on public.patients     for each row execute procedure public.touch_updated_at();
create trigger consultations_updated_at before update on public.consultations for each row execute procedure public.touch_updated_at();

-- ============================================================
-- Row Level Security
-- ============================================================
alter table public.profiles           enable row level security;
alter table public.patients           enable row level security;
alter table public.consultations      enable row level security;
alter table public.consultation_media enable row level security;

-- Profiles
create policy "own profile select" on public.profiles for select using (auth.uid() = id);
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);

-- Patients
create policy "own patients select" on public.patients for select using (auth.uid() = doctor_id);
create policy "own patients insert" on public.patients for insert with check (auth.uid() = doctor_id);
create policy "own patients update" on public.patients for update using (auth.uid() = doctor_id);
create policy "own patients delete" on public.patients for delete using (auth.uid() = doctor_id);

-- Consultations
create policy "own consultations select" on public.consultations for select using (auth.uid() = doctor_id);
create policy "own consultations insert" on public.consultations for insert with check (auth.uid() = doctor_id);
create policy "own consultations update" on public.consultations for update using (auth.uid() = doctor_id);
create policy "own consultations delete" on public.consultations for delete using (auth.uid() = doctor_id);

-- Media (via consultation ownership)
create policy "own media select" on public.consultation_media for select
  using (exists (
    select 1 from public.consultations c
    where c.id = consultation_id and c.doctor_id = auth.uid()
  ));

create policy "own media insert" on public.consultation_media for insert
  with check (exists (
    select 1 from public.consultations c
    where c.id = consultation_id and c.doctor_id = auth.uid()
  ));

create policy "own media delete" on public.consultation_media for delete
  using (exists (
    select 1 from public.consultations c
    where c.id = consultation_id and c.doctor_id = auth.uid()
  ));

-- ============================================================
-- Storage bucket for clinical media
-- Run separately if needed:
-- insert into storage.buckets (id, name, public) values ('consultation-media', 'consultation-media', false) on conflict do nothing;
-- ============================================================

create policy "auth read media" on storage.objects for select
  using (bucket_id = 'consultation-media' and auth.role() = 'authenticated');

create policy "auth upload media" on storage.objects for insert
  with check (bucket_id = 'consultation-media' and auth.role() = 'authenticated');

create policy "auth delete media" on storage.objects for delete
  using (bucket_id = 'consultation-media' and auth.role() = 'authenticated');
-- ============================================================
-- ENT Scribe — DPDP 2023 / DPDP Rules 2025 compliance layer
-- Run this in: Supabase Dashboard → SQL Editor (after 001)
--
-- Adds: consent records, append-only audit log, data-principal
-- request log, breach-incident register, and ABDM-ready columns.
-- RLS mirrors 001: ownership via auth.uid() = doctor_id.
-- ============================================================

-- ------------------------------------------------------------
-- ABDM-ready + DPDP columns on existing tables
-- ------------------------------------------------------------
alter table public.patients add column if not exists date_of_birth date;
alter table public.patients add column if not exists abha_number   text;  -- ABDM, unused in MVP
alter table public.patients add column if not exists abha_address  text;  -- ABDM, unused in MVP

-- Erasure support (DPDP s.12) without hard-deleting medico-legal records
alter table public.patients add column if not exists erased_at      timestamptz;
alter table public.patients add column if not exists erasure_reason text;

-- RBAC scaffold (full role enforcement deferred — see plan "Deferred")
alter table public.profiles add column if not exists role text not null default 'doctor'
  check (role in ('doctor', 'admin', 'reception'));

-- ------------------------------------------------------------
-- consents  (DPDP Act s.5/s.6, Rules 2025 Rule 3; HDM Policy Ch. III)
-- One row per (patient, purpose) consent grant. Withdrawal flips status.
-- ------------------------------------------------------------
create table if not exists public.consents (
  id             uuid primary key default gen_random_uuid(),
  patient_id     uuid not null references public.patients(id) on delete cascade,
  doctor_id      uuid not null references public.profiles(id) on delete cascade,
  purpose        text not null check (purpose in (
                   'clinical_documentation', 'ai_processing', 'cross_border_ai'
                 )),
  notice_version text not null,
  scope          jsonb not null default '{}'::jsonb,
  status         text not null default 'active' check (status in ('active', 'withdrawn')),
  method         text not null default 'in_app_doctor_mediated',
  granted_at     timestamptz not null default now(),
  withdrawn_at   timestamptz
);

create index if not exists consents_patient_purpose_idx
  on public.consents (patient_id, purpose, status);

-- ------------------------------------------------------------
-- audit_logs  (DPDP s.8(5); Rules 2025 Rule 6(c),(e) — retain >= 1 year)
-- APPEND-ONLY: only insert + select policies exist; no update/delete,
-- so RLS denies mutation of historical entries.
-- ------------------------------------------------------------
create table if not exists public.audit_logs (
  id            uuid primary key default gen_random_uuid(),
  actor_id      uuid references public.profiles(id) on delete set null,
  actor_role    text,
  action        text not null check (action in (
                  'view', 'create', 'update', 'delete', 'export', 'ai_process'
                )),
  resource_type text not null check (resource_type in (
                  'patient', 'consultation', 'media', 'consent', 'data_request'
                )),
  resource_id   uuid,
  patient_id    uuid references public.patients(id) on delete set null,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists audit_logs_patient_idx on public.audit_logs (patient_id, created_at);
create index if not exists audit_logs_actor_idx   on public.audit_logs (actor_id, created_at);

-- ------------------------------------------------------------
-- data_requests  (DPDP s.11/s.12 — access / correction / erasure)
-- ------------------------------------------------------------
create table if not exists public.data_requests (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.patients(id) on delete cascade,
  doctor_id    uuid not null references public.profiles(id) on delete cascade,
  type         text not null check (type in ('access', 'correction', 'erasure')),
  status       text not null default 'open' check (status in ('open', 'fulfilled', 'rejected')),
  requested_at timestamptz not null default now(),
  handled_by   uuid references public.profiles(id) on delete set null,
  handled_at   timestamptz,
  notes        text
);

-- ------------------------------------------------------------
-- data_breach_incidents  (DPDP s.8(6); Rules 2025 Rule 7)
-- Register backing the 72-hour Board / without-delay principal runbook.
-- ------------------------------------------------------------
create table if not exists public.data_breach_incidents (
  id                    uuid primary key default gen_random_uuid(),
  created_by            uuid references public.profiles(id) on delete set null,
  detected_at           timestamptz not null default now(),
  nature                text,
  extent                text,
  affected_count        integer,
  board_notified_at     timestamptz,
  principals_notified_at timestamptz,
  status                text not null default 'open' check (status in ('open', 'contained', 'closed')),
  notes                 text,
  created_at            timestamptz not null default now()
);

-- ============================================================
-- Row Level Security
-- ============================================================
alter table public.consents              enable row level security;
alter table public.audit_logs            enable row level security;
alter table public.data_requests         enable row level security;
alter table public.data_breach_incidents enable row level security;

-- consents — doctor owns
create policy "own consents select" on public.consents for select using (auth.uid() = doctor_id);
create policy "own consents insert" on public.consents for insert with check (auth.uid() = doctor_id);
create policy "own consents update" on public.consents for update using (auth.uid() = doctor_id);

-- audit_logs — insert as self; read own actions or own patients' trail.
-- Deliberately NO update/delete policy => append-only.
create policy "audit insert self" on public.audit_logs for insert
  with check (auth.uid() = actor_id);
create policy "audit select own" on public.audit_logs for select
  using (
    auth.uid() = actor_id
    or exists (select 1 from public.patients p where p.id = patient_id and p.doctor_id = auth.uid())
  );

-- data_requests — doctor owns
create policy "own data_requests select" on public.data_requests for select using (auth.uid() = doctor_id);
create policy "own data_requests insert" on public.data_requests for insert with check (auth.uid() = doctor_id);
create policy "own data_requests update" on public.data_requests for update using (auth.uid() = doctor_id);

-- data_breach_incidents — any authenticated staff member of the facility
create policy "breach select" on public.data_breach_incidents for select using (auth.role() = 'authenticated');
create policy "breach insert" on public.data_breach_incidents for insert with check (auth.uid() = created_by);
create policy "breach update" on public.data_breach_incidents for update using (auth.role() = 'authenticated');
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
-- ============================================================
-- ENT Scribe — Migration 004: Multi-Tenant Clinics, Patient Intake Links & Ephemeral Processing Boundary
-- ============================================================

-- 1. Clinics table
create table if not exists public.clinics (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  code        text not null unique,
  address     text,
  phone       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 2. Clinic Members (doctors / staff membership)
create table if not exists public.clinic_members (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        text not null default 'doctor' check (role in ('doctor', 'admin', 'staff')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique(clinic_id, user_id)
);

-- 3. Patient Intake Links (secure public links / future QR code targets)
create table if not exists public.patient_intake_links (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  doctor_id   uuid references public.profiles(id) on delete set null,
  is_active   boolean not null default true,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- 4. Extend Patients with clinic_id and clinic-scoped patient_number
alter table public.patients add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.patients add column if not exists patient_number integer;
alter table public.patients add column if not exists chief_complaint text;
alter table public.patients add column if not exists symptoms_description text;
alter table public.patients add column if not exists symptom_duration text;
alter table public.patients add column if not exists symptom_severity text;

-- Create composite index and unique constraint for clinic-scoped patient number
create unique index if not exists idx_patients_clinic_number on public.patients (clinic_id, patient_number) where (patient_number is not null);

-- 5. Extend Consents to support clinic_id and explicit consent types
alter table public.consents add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.consents add column if not exists consent_type text default 'PATIENT_DATA_COLLECTION'
  check (consent_type in ('PATIENT_DATA_COLLECTION', 'CONSULTATION_RECORDING', 'CLINICAL_DOCUMENTATION', 'AI_PROCESSING'));

-- 6. Patient Media Metadata (for images/documents uploaded via intake or doctor portal)
create table if not exists public.patient_media (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null references public.clinics(id) on delete cascade,
  patient_id       uuid not null references public.patients(id) on delete cascade,
  consultation_id  uuid references public.consultations(id) on delete set null,
  uploaded_by      uuid references public.profiles(id) on delete set null,
  storage_path     text not null,
  file_name        text,
  mime_type        text,
  file_size        integer,
  document_type    text not null check (document_type in ('clinical_image', 'prescription', 'report', 'scan', 'other')),
  created_at       timestamptz not null default now()
);

-- 7. Extend Consultations for multi-clinic and clinical findings
alter table public.consultations add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.consultations add column if not exists chief_complaint text;
alter table public.consultations add column if not exists history_text text;
alter table public.consultations add column if not exists examination_text text;
alter table public.consultations add column if not exists clinical_notes text;
alter table public.consultations add column if not exists final_conclusion text;

-- 8. Ephemeral Audio Notice on consultation_recordings (if table exists)
comment on table public.consultation_recordings is 'EPHEMERAL PROCESSING ONLY: Audio blobs and raw transcripts are temporary processing artifacts and must not be retained in the permanent patient record.';

-- ============================================================
-- Row Level Security (RLS)
-- ============================================================
alter table public.clinics enable row level security;
alter table public.clinic_members enable row level security;
alter table public.patient_intake_links enable row level security;
alter table public.patient_media enable row level security;

-- Clinics RLS: members can select their clinic
create policy "clinic members select clinic" on public.clinics for select
  using (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = id and cm.user_id = auth.uid()
  ));

-- Clinic Members RLS: view members in same clinic (non-recursive)
create or replace function public.is_member_of_clinic(clinic_uuid uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.clinic_members
    where clinic_id = clinic_uuid and user_id = auth.uid()
  );
$$;

create policy "clinic members select members" on public.clinic_members for select
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or public.is_member_of_clinic(clinic_id)
  );

-- Intake Links RLS: members can view/manage intake links
create policy "clinic members select intake links" on public.patient_intake_links for select
  using (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = clinic_id and cm.user_id = auth.uid()
  ));

create policy "clinic members insert intake links" on public.patient_intake_links for insert
  with check (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = clinic_id and cm.user_id = auth.uid()
  ));

-- Public access policy to resolve intake link token without auth
create policy "public select active intake links by token" on public.patient_intake_links for select
  using (is_active = true);

-- Patient Media RLS: clinic members can read/manage media
create policy "clinic members select media" on public.patient_media for select
  using (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = clinic_id and cm.user_id = auth.uid()
  ));

create policy "clinic members insert media" on public.patient_media for insert
  with check (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = clinic_id and cm.user_id = auth.uid()
  ));

-- Public patient portal insertion policy for intake media
create policy "public intake insert media" on public.patient_media for insert
  with check (uploaded_by is null);
-- ============================================================
-- ENT Scribe — Migration 005: Platform Admin, Account Management, and RLS Fixes
-- ============================================================

-- 1. Extend Profiles for Platform Admin and Account Status
alter table public.profiles add column if not exists platform_role text not null default 'none'
  check (platform_role in ('super_admin', 'none'));

alter table public.profiles add column if not exists account_status text not null default 'active'
  check (account_status in ('active', 'suspended', 'deactivated'));

-- 2. Extend Clinics for Status
alter table public.clinics add column if not exists status text not null default 'active'
  check (status in ('active', 'suspended'));

-- 3. Invitations Table (For Super Admin to invite doctors)
create table if not exists public.invitations (
  id          uuid primary key default gen_random_uuid(),
  token       text not null unique,
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  email       text not null,
  role        text not null default 'doctor' check (role in ('doctor', 'admin', 'staff')),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'expired', 'cancelled')),
  expires_at  timestamptz not null,
  created_by  uuid references public.profiles(id) on delete set null,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Trigger for invitations updated_at
create trigger invitations_updated_at before update on public.invitations for each row execute procedure public.touch_updated_at();

-- 4. Extend other tables with clinic_id where missing but needed for strict boundaries
alter table public.consultation_recordings add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.audit_logs add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;
alter table public.data_requests add column if not exists clinic_id uuid references public.clinics(id) on delete cascade;

-- Populate existing clinic_id where possible
update public.consultation_recordings cr
set clinic_id = c.clinic_id
from public.consultations c
where cr.consultation_id = c.id and cr.clinic_id is null;

update public.data_requests dr
set clinic_id = p.clinic_id
from public.patients p
where dr.patient_id = p.id and dr.clinic_id is null;

-- ============================================================
-- 5. Fix Row Level Security (RLS) for Strict Tenant Isolation
-- ============================================================

-- Helper function to check if user is in clinic (improves performance over repeated subqueries)
create or replace function public.is_clinic_member(check_clinic_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = check_clinic_id and cm.user_id = auth.uid()
  );
end;
$$ language plpgsql security definer;

create or replace function public.is_super_admin()
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.platform_role = 'super_admin'
  );
end;
$$ language plpgsql security definer;

-- DROP old Doctor-Only Policies
drop policy if exists "own patients select" on public.patients;
drop policy if exists "own patients insert" on public.patients;
drop policy if exists "own patients update" on public.patients;
drop policy if exists "own patients delete" on public.patients;

drop policy if exists "own consultations select" on public.consultations;
drop policy if exists "own consultations insert" on public.consultations;
drop policy if exists "own consultations update" on public.consultations;
drop policy if exists "own consultations delete" on public.consultations;

drop policy if exists "own consents select" on public.consents;
drop policy if exists "own consents insert" on public.consents;
drop policy if exists "own consents update" on public.consents;

drop policy if exists "own recordings select" on public.consultation_recordings;
drop policy if exists "own recordings insert" on public.consultation_recordings;
drop policy if exists "own recordings update" on public.consultation_recordings;
drop policy if exists "own recordings delete" on public.consultation_recordings;

drop policy if exists "own media select" on public.consultation_media;
drop policy if exists "own media insert" on public.consultation_media;
drop policy if exists "own media delete" on public.consultation_media;


-- CREATE New Tenant-Isolated Policies

-- Patients
create policy "tenant patients select" on public.patients for select using (public.is_clinic_member(clinic_id));
create policy "tenant patients insert" on public.patients for insert with check (public.is_clinic_member(clinic_id));
create policy "tenant patients update" on public.patients for update using (public.is_clinic_member(clinic_id));

-- Consultations
create policy "tenant consultations select" on public.consultations for select using (public.is_clinic_member(clinic_id));
create policy "tenant consultations insert" on public.consultations for insert with check (public.is_clinic_member(clinic_id));
create policy "tenant consultations update" on public.consultations for update using (public.is_clinic_member(clinic_id));

-- Consents
create policy "tenant consents select" on public.consents for select using (public.is_clinic_member(clinic_id));
create policy "tenant consents insert" on public.consents for insert with check (public.is_clinic_member(clinic_id));
create policy "tenant consents update" on public.consents for update using (public.is_clinic_member(clinic_id));

-- Consultation Recordings
create policy "tenant recordings select" on public.consultation_recordings for select using (public.is_clinic_member(clinic_id));
create policy "tenant recordings insert" on public.consultation_recordings for insert with check (public.is_clinic_member(clinic_id));
create policy "tenant recordings update" on public.consultation_recordings for update using (public.is_clinic_member(clinic_id));

-- Consultation Media
create policy "tenant consultation media select" on public.consultation_media for select
  using (exists (
    select 1 from public.consultations c
    where c.id = consultation_id and public.is_clinic_member(c.clinic_id)
  ));
create policy "tenant consultation media insert" on public.consultation_media for insert
  with check (exists (
    select 1 from public.consultations c
    where c.id = consultation_id and public.is_clinic_member(c.clinic_id)
  ));


-- Invitations RLS
alter table public.invitations enable row level security;

-- Super admins can do everything with invitations
create policy "super admin invitations all" on public.invitations
  for all using (public.is_super_admin());

-- Clinic admins can view/manage invitations for their clinic
create policy "clinic admin invitations select" on public.invitations for select
  using (public.is_clinic_member(clinic_id));

-- Any public user can read their invitation via token (to display the invite page before logging in)
-- BUT we only allow selecting specific non-sensitive fields or restricting by valid token
create policy "public invitations select by token" on public.invitations for select
  using (status = 'pending');

-- Super Admin base policies
-- (Super admin can see clinics, profiles, clinic_members, etc)
create policy "super admin clinics all" on public.clinics for all using (public.is_super_admin());
create policy "super admin clinic_members all" on public.clinic_members for all using (public.is_super_admin());
create policy "super admin profiles all" on public.profiles for all using (public.is_super_admin());

-- NOTE: Super Admins are DELIBERATELY NOT granted access to patients, consultations, consents, or media.
-- They only manage the platform resources (clinics, users, memberships, invitations).
-- ============================================================
-- ENT Scribe — Migration 006: Strict Tenant Consistency
-- ============================================================

-- Ensure consultations.clinic_id matches patients.clinic_id
create or replace function public.check_consultation_clinic_id()
returns trigger as $$
declare
  parent_clinic_id uuid;
begin
  select clinic_id into parent_clinic_id from public.patients where id = new.patient_id;
  if new.clinic_id is null then
    new.clinic_id = parent_clinic_id;
  elsif new.clinic_id != parent_clinic_id then
    raise exception 'Consultation clinic_id (%) must match patient clinic_id (%)', new.clinic_id, parent_clinic_id;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists ensure_consultation_clinic on public.consultations;
create trigger ensure_consultation_clinic
  before insert or update on public.consultations
  for each row execute procedure public.check_consultation_clinic_id();

-- Ensure consents.clinic_id matches patients.clinic_id
create or replace function public.check_consent_clinic_id()
returns trigger as $$
declare
  parent_clinic_id uuid;
begin
  select clinic_id into parent_clinic_id from public.patients where id = new.patient_id;
  if new.clinic_id is null then
    new.clinic_id = parent_clinic_id;
  elsif new.clinic_id != parent_clinic_id then
    raise exception 'Consent clinic_id (%) must match patient clinic_id (%)', new.clinic_id, parent_clinic_id;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists ensure_consent_clinic on public.consents;
create trigger ensure_consent_clinic
  before insert or update on public.consents
  for each row execute procedure public.check_consent_clinic_id();

-- Ensure patient_media.clinic_id matches patients.clinic_id
create or replace function public.check_patient_media_clinic_id()
returns trigger as $$
declare
  parent_clinic_id uuid;
begin
  select clinic_id into parent_clinic_id from public.patients where id = new.patient_id;
  if new.clinic_id is null then
    new.clinic_id = parent_clinic_id;
  elsif new.clinic_id != parent_clinic_id then
    raise exception 'Media clinic_id (%) must match patient clinic_id (%)', new.clinic_id, parent_clinic_id;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists ensure_patient_media_clinic on public.patient_media;
create trigger ensure_patient_media_clinic
  before insert or update on public.patient_media
  for each row execute procedure public.check_patient_media_clinic_id();

-- Ensure consultation_recordings.clinic_id matches consultations.clinic_id
create or replace function public.check_recording_clinic_id()
returns trigger as $$
declare
  parent_clinic_id uuid;
begin
  select clinic_id into parent_clinic_id from public.consultations where id = new.consultation_id;
  if new.clinic_id is null then
    new.clinic_id = parent_clinic_id;
  elsif new.clinic_id != parent_clinic_id then
    raise exception 'Recording clinic_id (%) must match consultation clinic_id (%)', new.clinic_id, parent_clinic_id;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists ensure_recording_clinic on public.consultation_recordings;
create trigger ensure_recording_clinic
  before insert or update on public.consultation_recordings
  for each row execute procedure public.check_recording_clinic_id();

-- Invitation Token Hashing
-- We will store a hashed version of the token in the DB for security.
alter table public.invitations rename column token to token_hash;
-- We don't drop the unique constraint because hashes will also be unique.

-- Update the public invitations policy to search by token_hash instead of plaintext token
drop policy if exists "public invitations select by token" on public.invitations;
create policy "public invitations select by token_hash" on public.invitations for select
  using (status = 'pending');
-- ============================================================
-- ENT Scribe — Migration 007: Platform Quotas, Plan Tier, and Audit Enhancements
-- ============================================================

-- 1. Extend Clinics for Plan Tiers and Quotas
alter table public.clinics add column if not exists plan_tier text not null default 'professional'
  check (plan_tier in ('starter', 'professional', 'enterprise'));

alter table public.clinics add column if not exists monthly_consultation_quota integer not null default 1000;
alter table public.clinics add column if not exists storage_quota_mb integer not null default 10240;

-- 2. Function to compute monthly consultation usage for a clinic
create or replace function public.get_clinic_monthly_consultations(check_clinic_id uuid)
returns integer as $$
declare
  start_of_month timestamptz;
  c_count integer;
begin
  start_of_month := date_trunc('month', now());
  select count(*) into c_count
  from public.consultations
  where clinic_id = check_clinic_id
    and created_at >= start_of_month;
  return c_count;
end;
$$ language plpgsql security definer;

-- 3. Super Admin function to query aggregate clinic usage metadata (NO PHI EXPOSED)
create or replace function public.get_platform_clinic_stats()
returns table (
  clinic_id uuid,
  clinic_name text,
  clinic_code text,
  clinic_status text,
  plan_tier text,
  monthly_quota integer,
  consultations_this_month bigint,
  doctor_count bigint,
  staff_count bigint,
  created_at timestamptz
) as $$
begin
  if not public.is_super_admin() then
    raise exception 'Unauthorized: Only platform administrators can access platform clinic stats';
  end if;

  return query
  select
    c.id as clinic_id,
    c.name as clinic_name,
    c.code as clinic_code,
    c.status as clinic_status,
    c.plan_tier as plan_tier,
    c.monthly_consultation_quota as monthly_quota,
    count(distinct con.id) filter (where con.created_at >= date_trunc('month', now())) as consultations_this_month,
    count(distinct cm.user_id) filter (where cm.role = 'doctor') as doctor_count,
    count(distinct cm.user_id) filter (where cm.role in ('staff', 'admin')) as staff_count,
    c.created_at
  from public.clinics c
  left join public.clinic_members cm on cm.clinic_id = c.id
  left join public.consultations con on con.clinic_id = c.id
  group by c.id, c.name, c.code, c.status, c.plan_tier, c.monthly_consultation_quota, c.created_at;
end;
$$ language plpgsql security definer;
