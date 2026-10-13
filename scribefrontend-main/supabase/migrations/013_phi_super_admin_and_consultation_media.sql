-- Gate 1b: Super Admin must not inherit PHI via clinic membership.
-- consultation_media rows must match their consultation and patient tenant.

create or replace function public.is_clinic_member(check_clinic_id uuid)
returns boolean as $$
begin
  return exists (
    select 1
    from public.clinic_members cm
    join public.profiles p on p.id = cm.user_id
    where cm.clinic_id = check_clinic_id
      and cm.user_id = auth.uid()
      and coalesce(p.platform_role, 'none') <> 'super_admin'
      and coalesce(p.account_status, 'active') = 'active'
  );
end;
$$ language plpgsql security definer;

create or replace function public.check_consultation_media_tenant()
returns trigger as $$
declare
  consult_clinic uuid;
  consult_patient uuid;
  patient_clinic uuid;
begin
  select clinic_id, patient_id into consult_clinic, consult_patient
    from public.consultations where id = new.consultation_id;
  if new.patient_id is not null then
    select clinic_id into patient_clinic from public.patients where id = new.patient_id;
  end if;

  if new.clinic_id is null then
    new.clinic_id = consult_clinic;
  elsif consult_clinic is not null and new.clinic_id is distinct from consult_clinic then
    raise exception 'consultation_media clinic_id must match consultation clinic_id';
  end if;

  if new.patient_id is null then
    new.patient_id = consult_patient;
  elsif consult_patient is not null and new.patient_id is distinct from consult_patient then
    raise exception 'consultation_media patient_id must match consultation patient_id';
  end if;

  if patient_clinic is not null and new.clinic_id is not null
     and patient_clinic is distinct from new.clinic_id then
    raise exception 'consultation_media clinic_id must match patient clinic_id';
  end if;

  return new;
end;
$$ language plpgsql;

drop trigger if exists ensure_consultation_media_tenant on public.consultation_media;
create trigger ensure_consultation_media_tenant
  before insert or update on public.consultation_media
  for each row execute procedure public.check_consultation_media_tenant();
