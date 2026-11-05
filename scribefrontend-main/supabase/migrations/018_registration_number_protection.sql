-- ============================================================
-- Migration 018: registration number is entered once by the doctor; afterwards only an administrator
-- can change it. Administration audit events are accepted.
-- ============================================================
-- The doctor enters their medical registration number once, when they accept their invitation
-- (the server saves it with the service role). It is printed on every report they sign and never asked
-- again. Doctors cannot change it afterwards; a platform administrator can correct it (Clinicians page).
--
-- 1. guard_profile_privileges (014) also protects profiles.registration_number: only the service role
--    (server routes) or a platform administrator may change it.
-- 2. audit_logs: the 002 check constraints only allowed the original patient-data events, so every
--    administration audit entry (invite, invitation accepted/revoked/resent, password-reset email,
--    registration number changes) was silently rejected. They now accept those events.
-- 3. An earlier draft of this migration added invitations.registration_number; it is not used, so it is
--    removed if present (the migration converges whichever draft was run).
-- Requires 017 (profiles.registration_number). Re-runnable.
-- Rollback: re-run the 014 version of guard_profile_privileges; re-create the 002 audit_logs checks
-- (only if no rows use the new values).

alter table public.invitations drop constraint if exists invitations_registration_number_len;
alter table public.invitations drop column if exists registration_number;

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
    new.registration_number = null;
    return new;
  end if;
  if new.platform_role is distinct from old.platform_role then
    raise exception 'platform_role can only be changed by the platform service';
  end if;
  if (new.account_status is distinct from old.account_status
      or new.role is distinct from old.role
      or new.registration_number is distinct from old.registration_number)
     and not public.is_super_admin() then
    raise exception 'account_status, role and registration_number can only be changed by a platform administrator';
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

alter table public.audit_logs drop constraint if exists audit_logs_action_check;
alter table public.audit_logs add constraint audit_logs_action_check check (action in (
  'view', 'create', 'update', 'delete', 'export', 'ai_process', 'login', 'logout', 'suspend', 'activate',
  'invite', 'invitation_accepted', 'resend_invitation', 'revoke_invitation', 'send_password_reset'
));
alter table public.audit_logs drop constraint if exists audit_logs_resource_type_check;
alter table public.audit_logs add constraint audit_logs_resource_type_check check (resource_type in (
  'patient', 'consultation', 'media', 'consent', 'data_request', 'clinic', 'invitation', 'profile', 'system'
));
