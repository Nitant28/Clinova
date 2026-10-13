-- Synthetic Gate 1 rows only. Apply to local or isolated hosted test DB after 001–012.
-- Do not run against the application/production project.
-- Do not put a doctor in two clinics (maybeSingle tenancy defect — recorded, not fixed here).

insert into public.clinics (id, name, code, status)
values
  ('11111111-1111-4111-8111-111111111111', 'Test Clinic A', 'TESTA', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'Test Clinic B', 'TESTB', 'active')
on conflict (id) do nothing;

-- clinic_members / patients / intake links require auth.users IDs created by
-- `supabase auth` or Admin API on the isolated target, then linked here.
-- Placeholders only; seed script on the isolated target must fill user UUIDs.
