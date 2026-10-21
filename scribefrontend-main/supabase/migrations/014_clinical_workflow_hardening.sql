-- 014_clinical_workflow_hardening.sql
-- Apply only after 001–013, on an isolated/staging project first. Additive except where noted.
--
-- 1. Patient-reported history gets real columns (was concatenated into symptoms_description,
--    so allergies never reached the doctor workspace or drug-safety checks).
-- 2. Intake consent recorded by the patient portal has no mediating doctor.
-- 3. Consultation workflow fields: region, transcript-grounded follow-up Q&A,
--    diagnosis provenance/status, finalization metadata.
-- 4. Finalized consultations are immutable at the database layer.
-- 5. RLS corrections: no anon read of pending invitations or active intake-link tokens; users cannot
--    self-assign platform_role; clinic and intake-link policies actually compare tenant ids;
--    breach register restricted to platform administrators.
-- 6. Indexes for clinic-scoped list queries.
--
-- Rollback: drop triggers lock_finalized_consultation and guard_profile_privileges; the added
-- columns/indexes are unused by older code and can stay. Restoring the dropped anon policies is NOT
-- recommended (they expose tokens and invitee emails to anyone holding the public anon key).

-- 1. Patient-reported history ------------------------------------------------
alter table public.patients add column if not exists address text;
alter table public.patients add column if not exists emergency_contact text;
alter table public.patients add column if not exists prior_treatment text;
alter table public.patients add column if not exists reported_medications text;
alter table public.patients add column if not exists known_allergies text;

alter table public.patients drop constraint if exists patients_dob_lower_bound;
alter table public.patients add constraint patients_dob_lower_bound
  check (date_of_birth is null or date_of_birth >= date '1900-01-01') not valid;

-- 2. Patient self-service consent ---------------------------------------------
alter table public.consents alter column doctor_id drop not null;

create index if not exists consents_patient_type_idx
  on public.consents (patient_id, consent_type, status);

-- 3. Consultation workflow fields ---------------------------------------------
alter table public.consultations add column if not exists region text;
alter table public.consultations drop constraint if exists consultations_region_check;
alter table public.consultations add constraint consultations_region_check
  check (region is null or region in ('ear', 'nose', 'throat'));

-- follow_up: [{ id, text, gap, rationale, source:'ai', generated_at, answer, answer_source:'doctor', answered_by, answered_at }]
alter table public.consultations add column if not exists follow_up jsonb not null default '[]'::jsonb;
-- follow_up_meta: { input_hash, provider, model, generated_at, gaps:[...] }
alter table public.consultations add column if not exists follow_up_meta jsonb;

alter table public.consultations add column if not exists diagnosis_source text;
alter table public.consultations add column if not exists diagnosis_status text;
alter table public.consultations drop constraint if exists consultations_diagnosis_status_check;
alter table public.consultations add constraint consultations_diagnosis_status_check
  check (diagnosis_status is null or diagnosis_status in ('working', 'confirmed'));

alter table public.consultations add column if not exists finalized_at timestamptz;
alter table public.consultations add column if not exists finalized_by uuid references public.profiles(id);

-- 4. Finalized records are immutable -------------------------------------------
create or replace function public.lock_finalized_consultation()
returns trigger as $$
begin
  if old.status in ('COMPLETED', 'completed') then
    raise exception 'Consultation % is finalized and cannot be modified', old.id
      using errcode = 'P0001';
  end if;
  if new.status = 'COMPLETED' then
    new.finalized_at = coalesce(new.finalized_at, now());
    new.finalized_by = coalesce(new.finalized_by, auth.uid());
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists lock_finalized_consultation on public.consultations;
create trigger lock_finalized_consultation
  before update on public.consultations
  for each row execute procedure public.lock_finalized_consultation();

-- 5. Invitations: no anonymous enumeration -------------------------------------
drop policy if exists "public invitations select by token_hash" on public.invitations;
drop policy if exists "public invitations select by token" on public.invitations;

-- 5b. Profiles: users must not be able to grant themselves platform privileges.
-- 001 "own profile update" has no column restriction, so any signed-in user could set
-- platform_role = 'super_admin' through PostgREST. Privileged columns now change only via the
-- service role (server routes / bootstrap script) or a direct owner connection (no JWT claims).
create or replace function public.guard_profile_privileges()
returns trigger as $$
declare
  claims text := current_setting('request.jwt.claims', true);
  jwt_role text := coalesce(nullif(claims, '')::jsonb ->> 'role', '');
begin
  if claims is null or claims = '' or jwt_role = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.platform_role = 'none';
    return new;
  end if;
  if new.platform_role is distinct from old.platform_role then
    raise exception 'platform_role can only be changed by the platform service';
  end if;
  if (new.account_status is distinct from old.account_status or new.role is distinct from old.role)
     and not public.is_super_admin() then
    raise exception 'account_status and role can only be changed by a platform administrator';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists guard_profile_privileges on public.profiles;
create trigger guard_profile_privileges
  before insert or update on public.profiles
  for each row execute procedure public.guard_profile_privileges();

-- 5c. Clinics: 004 compared cm.clinic_id = id, which resolves to clinic_members.id, so members could
-- never read their own clinic (and suspended-clinic checks silently saw no status).
drop policy if exists "clinic members select clinic" on public.clinics;
create policy "clinic members select clinic" on public.clinics for select
  using (public.is_member_of_clinic(clinics.id));

-- 5d. Intake links: the unqualified clinic_id inside the 004 subqueries resolved to cm.clinic_id,
-- making them true for any clinic member; the anon policy exposed every active token.
-- The public intake flow resolves tokens with the service role, so anon access is not needed.
drop policy if exists "public select active intake links by token" on public.patient_intake_links;
drop policy if exists "clinic members select intake links" on public.patient_intake_links;
drop policy if exists "clinic members insert intake links" on public.patient_intake_links;
drop policy if exists "clinic members update intake links" on public.patient_intake_links;
create policy "clinic members select intake links" on public.patient_intake_links for select
  using (public.is_clinic_member(patient_intake_links.clinic_id));
create policy "clinic members insert intake links" on public.patient_intake_links for insert
  with check (public.is_clinic_member(patient_intake_links.clinic_id));
create policy "clinic members update intake links" on public.patient_intake_links for update
  using (public.is_clinic_member(patient_intake_links.clinic_id));

-- 5e. Breach register: readable/updatable by platform administrators only (was any authenticated user).
drop policy if exists "breach select" on public.data_breach_incidents;
drop policy if exists "breach update" on public.data_breach_incidents;
create policy "breach select" on public.data_breach_incidents for select using (public.is_super_admin());
create policy "breach update" on public.data_breach_incidents for update using (public.is_super_admin());

-- 6. Indexes for clinic-scoped lists -------------------------------------------
create index if not exists patients_clinic_created_idx
  on public.patients (clinic_id, created_at desc);
create index if not exists consultations_clinic_date_idx
  on public.consultations (clinic_id, consultation_date desc);
create index if not exists consultations_patient_idx
  on public.consultations (patient_id);
create index if not exists patient_media_patient_created_idx
  on public.patient_media (patient_id, created_at desc);
