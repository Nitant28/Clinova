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
