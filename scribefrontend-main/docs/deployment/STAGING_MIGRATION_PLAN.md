# Staging migration plan (not applied)

**Do not run this against any hosted project until the owner names the exact Supabase project ref and authorizes the operation.**

## Canonical source

Apply versioned files in order:

`scribefrontend-main/supabase/migrations/001_initial_schema.sql`  
through  
`013_phi_super_admin_and_consultation_media.sql`

Do **not** apply `supabase/legacy/combined_all_migrations.sql` on a database that already has 001–012. That file is a legacy combined dump and can conflict.

Do **not** use `supabase db reset` on a database that contains real or shared data.

## Target

| Field | Value |
|---|---|
| Target project ref | **OWNER MUST FILL** |
| Environment | Staging only (never production in this task) |
| Expected current state | Unknown until `supabase_migrations.schema_migrations` (or equivalent) is inspected on the authorized target |
| Local verification | Isolated Docker project `medikiosk-local-test` / containers named `*_MediKiosk` — already used for live RLS; not a substitute for staging |

## Ordered apply

1. Snapshot/backup the authorized staging project (Supabase dashboard backup or `pg_dump` authorized by owner).
2. Confirm 001–012 applied or apply missing ones in numeric order on an **empty** staging project.
3. Apply **013** only after 012 (`patient_media` RLS, private buckets) exists.
4. 013 replaces `is_clinic_member` so `platform_role = super_admin` does not count as a clinic member for PHI RLS, and adds `check_consultation_media_tenant` trigger.

## Preconditions

- Staging project ≠ production.
- `SUPABASE_SERVICE_ROLE_KEY` for staging is distinct from local app keys used in `.env.local`.
- Storage buckets `patient-media` and `consultation-media` remain **private**.
- No public policies on those buckets.

## Verification (run only on authorized staging)

- Super Admin JWT cannot `SELECT` `patients` / `patient_media` for a clinic.
- Clinic A doctor cannot read Clinic B media paths.
- Insert `consultation_media` with mismatched `clinic_id` / `patient_id` fails.
- Signed URL for Clinic A object fails for Clinic B session.

Do not paste query results that contain PHI.

## Rollback

013 is **not safely reversible** without restoring a backup:

- Restoring the previous `is_clinic_member` definition would re-open Super Admin PHI via membership.
- Dropping the tenant trigger would re-allow cross-tenant `consultation_media` rows.

**Forward-fix:** keep 013. If a legitimate Super Admin operational query is required, add an explicit audited path — do not weaken `is_clinic_member`.

If apply fails mid-file, restore from the pre-apply backup. Do not hand-edit production catalogs.

## Owner authorization checklist

- [ ] Staging project ref written here
- [ ] Backup confirmed
- [ ] Apply 001–013 authorized
- [ ] Verification queries authorized
- [ ] Production project explicitly out of scope
