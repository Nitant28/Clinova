-- Fix: Infinite recursion on clinic_members RLS policy
-- ============================================================

-- Drop the recursive policy
drop policy if exists "clinic members select members" on public.clinic_members;

-- Helper security definer function to avoid RLS recursion when checking membership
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

-- Recreate policy using non-recursive direct user_id check + security definer function
create policy "clinic members select members" on public.clinic_members for select
  using (
    user_id = auth.uid()
    or public.is_super_admin()
    or public.is_member_of_clinic(clinic_id)
  );
