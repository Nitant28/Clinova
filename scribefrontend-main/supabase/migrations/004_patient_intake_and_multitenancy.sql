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

-- Clinic Members RLS: view members in same clinic
create policy "clinic members select members" on public.clinic_members for select
  using (exists (
    select 1 from public.clinic_members cm
    where cm.clinic_id = clinic_id and cm.user_id = auth.uid()
  ));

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
