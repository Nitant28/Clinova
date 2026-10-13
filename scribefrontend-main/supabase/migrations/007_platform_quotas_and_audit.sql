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
