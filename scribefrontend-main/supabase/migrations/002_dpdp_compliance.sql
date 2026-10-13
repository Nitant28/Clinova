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
