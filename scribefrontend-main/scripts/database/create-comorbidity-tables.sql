-- Run this in the Supabase SQL Editor (https://supabase.com/dashboard → SQL Editor)

create table if not exists public.drug_disease_rules (
  id uuid primary key default gen_random_uuid(),
  drug_class text not null,
  condition text not null,
  severity text not null check (severity in ('contraindicated','caution','monitor')),
  mechanism text not null,
  recommendation text,
  source text not null,
  created_at timestamptz default now()
);
create index if not exists ddr_class_condition_idx
  on public.drug_disease_rules (lower(drug_class), lower(condition));
alter table public.drug_disease_rules enable row level security;
create policy "authenticated_read_ddr" on public.drug_disease_rules
  for select to authenticated using (true);
create policy "service_role_all_ddr" on public.drug_disease_rules
  for all to service_role using (true) with check (true);

create table if not exists public.drug_class_cache (
  id uuid primary key default gen_random_uuid(),
  drug_name text not null unique,
  drug_classes text[] not null default '{}',
  rxcui text,
  source text not null default 'openfda',
  created_at timestamptz default now()
);
create index if not exists dcc_name_idx on public.drug_class_cache (lower(drug_name));
alter table public.drug_class_cache enable row level security;
create policy "authenticated_read_dcc" on public.drug_class_cache
  for select to authenticated using (true);
create policy "service_role_all_dcc" on public.drug_class_cache
  for all to service_role using (true) with check (true);
