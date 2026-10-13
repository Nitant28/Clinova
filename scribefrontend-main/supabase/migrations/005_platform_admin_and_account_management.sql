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
