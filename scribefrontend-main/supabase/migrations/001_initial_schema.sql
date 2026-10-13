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
