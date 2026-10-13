# Super Admin and Tenancy Audit

## 1. Current Architecture
The application is a Next.js (React) web app with a Supabase PostgreSQL backend. It uses a modular monolith architecture.
Currently, multitenancy is supported via a `clinic_id` foreign key on core tables, but it seems to have evolved from a single-doctor model to a clinic model.
Supabase SSR is used for authentication, with a middleware protecting private routes and resolving user sessions.

## 2. Existing Tables
- `profiles` (1-to-1 with `auth.users`)
- `patients`
- `consultations`
- `consultation_media`
- `consents`
- `audit_logs`
- `data_requests`
- `data_breach_incidents`
- `consultation_recordings`
- `clinics`
- `clinic_members` (joins `profiles` to `clinics`)
- `patient_intake_links`
- `patient_media`

## 3. Existing Relationships
- `patients` have both `doctor_id` and `clinic_id`.
- `consultations` have `patient_id`, `doctor_id`, and `clinic_id`.
- `clinic_members` maps `user_id` to `clinic_id` with a specific `role`.

## 4. Existing Roles
- `profiles` has a `role` column (`doctor`, `admin`, `reception`).
- `clinic_members` has a `role` column (`doctor`, `admin`, `staff`).
- Currently, there is NO platform-wide "Super Admin" or "Platform Admin" role to manage clinics.

## 5. Existing RLS
- The original RLS (Migrations 001-003) relies on `auth.uid() = doctor_id` for `patients`, `consultations`, `consents`, and `consultation_recordings`.
- Migration 004 added RLS for `clinics`, `clinic_members`, and `patient_media` that properly uses `exists (select 1 from public.clinic_members cm where cm.clinic_id = id and cm.user_id = auth.uid())`.
- **CRITICAL GAP**: The RLS for `patients`, `consultations`, and `consents` was **NOT updated** to allow any doctor in a clinic to access that clinic's patients. It still uses strict doctor ownership. It must be updated to enforce tenant (clinic) isolation rather than just strict creator isolation, while maintaining security.

## 6. Existing Authentication
- Next.js middleware handles session checks via `@supabase/ssr`.
- A fallback "demo session" mechanism exists.

## 7. Existing Authorization
- `src/lib/security/auth.ts` provides `getAuthorizedClinicContext()`, `verifyPatientAccess()`, and `verifyConsultationAccess()`.
- These helper functions do verify `clinic_id` match.

## 8. Existing Security Problems
- **Cross-tenant / Same-tenant Access**: RLS on `patients` and `consultations` strictly checks `auth.uid() = doctor_id`. This prevents doctors in the same clinic from collaborating.
- **Platform Admin is Missing**: No role exists to create clinics and invite doctors securely across the platform.
- **No Invitations**: There is no table to securely invite doctors to join a clinic.
- **Role Confusion**: `profiles.role` vs `clinic_members.role`. We need to delineate Platform Admin (at the user/profile level) from Clinic Admin (at the membership level).

## 9. Required Changes
- Create `invitations` table.
- Create platform-level role on `profiles` (e.g., `is_platform_admin` boolean or `platform_role`).
- Add `account_status` to profiles/memberships.
- Update RLS policies on all tenant-owned tables (`patients`, `consultations`, `consents`, `audit_logs`, `consultation_recordings`, `consultation_media`) to allow access based on `clinic_id` via `clinic_members`.
- Ensure server-side APIs strictly enforce `clinic_id`.
- Build the Super Admin UI under `/admin/...`.

## 10. Files that will be modified
- `supabase/migrations/005_platform_admin_and_account_management.sql` (to be created)
- `src/lib/security/auth.ts`
- `src/types/database.ts`
- `src/middleware.ts`

## 11. Files that will be created
- Super Admin UI (`src/app/(admin)/...`)
- Invitation / Account Activation pages
- Secure backend API routes for admin operations (`src/app/api/admin/...`)

## 12. Migration Plan
- Create `005_platform_admin_and_account_management.sql`.
- Drop old strict `auth.uid() = doctor_id` RLS policies on `patients`, `consultations`, `consents`, etc.
- Create new RLS policies that check `auth.uid()` against `clinic_members` for the row's `clinic_id`.
- Add `invitations` table with unique tokens.
- Add `platform_role` and `account_status` to `profiles`.

## 13. Testing Plan
- Create test file `tests/security/tenant_isolation.test.ts`.
- Simulate Super Admin actions.
- Simulate Clinic A doctor attempting to read/write Clinic B data (IDOR).
- Verify RLS correctly blocks cross-tenant reads and inserts.
