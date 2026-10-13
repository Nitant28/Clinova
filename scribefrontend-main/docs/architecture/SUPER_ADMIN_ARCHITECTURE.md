# Super Admin and Multi-Tenant Architecture

## 1. Roles
- **Platform Admin (Super Admin)**: Identified via `profiles.platform_role = 'super_admin'`. Has global access to manage platform resources (clinics, users, memberships, invitations) but explicitly **no access** to clinical patient data.
- **Clinic Admin**: Identified via `clinic_members.role = 'admin'`. Can manage settings and staff for their specific clinic.
- **Doctor**: Identified via `clinic_members.role = 'doctor'`. Can access, create, and manage clinical records for patients within their clinic.
- **Staff**: Identified via `clinic_members.role = 'staff'`. Can handle intake, scheduling, but may have limited clinical capabilities.

## 2. Tenant Model
- The system is a logical multi-tenant database.
- A single PostgreSQL database contains all tenants.
- Tenants are strictly isolated by `clinic_id`.
- Every clinical table (`patients`, `consultations`, `consents`, `audit_logs`, `consultation_recordings`, `patient_media`) is explicitly tied to a `clinic_id`.

## 3. Authentication Model
- Standard Supabase Auth (GoTrue) is used for authentication.
- Users authenticate via Email/Password or other providers.
- A user's identity (`auth.users`) maps 1-to-1 with a `profiles` record.

## 4. Authorization Model
- Authorization is decoupled from Authentication.
- A user's capabilities are determined dynamically based on their `profiles.platform_role`, `profiles.account_status`, and `clinic_members` relationships.
- Both Server-side APIs (Next.js middleware / server actions) and Database RLS independently verify authorization.

## 5. Database Model
- `clinics`: Represents a tenant.
- `clinic_members`: The association table joining `profiles` (users) to `clinics` and assigning a clinic-scoped role.
- `invitations`: Platform administrators create invitations with unique tokens to onboard doctors to specific clinics.

## 6. Row Level Security (RLS) Strategy
- RLS policies use a strict `clinic_id` boundary via `clinic_members`.
- Example Patient Policy:
  ```sql
  create policy "tenant patients select" on public.patients for select 
  using (exists (select 1 from public.clinic_members cm where cm.clinic_id = patients.clinic_id and cm.user_id = auth.uid()));
  ```
- **Super Admin Isolation**: Super Admins explicitly do NOT have `clinic_members` associations for clinical tenants. The clinical tables do not grant exceptions for `super_admin`. This ensures Super Admins cannot browse patient records.

## 7. Storage Strategy
- Bucket RLS ensures that `patient_media` and `consultation_media` strictly enforce `clinic_members` checks.
- (Storage policies mirror database policies checking for clinic membership).

## 8. API Authorization Flow
- **Next.js API route / Server Action**:
  1. Retrieve Session via `@supabase/ssr`.
  2. Call `getAuthorizedClinicContext()`.
  3. Validate `account_status === 'active'`.
  4. Ensure `context.clinicId` matches the requested resource.
  5. If Admin API, ensure `context.platformRole === 'super_admin'`.

## 9. Super Admin Boundaries
- **Can**: Create Clinics, Suspend Clinics, Invite Doctors, View Platform Analytics, Read Audit Logs.
- **Cannot**: View Patients, View Consultations, View Audio/Transcripts, Prescribe.

## 10. Doctor Boundaries
- **Can**: View/Edit Patients in their clinic, Create Consultations, Record Audio, Upload Media.
- **Cannot**: View Platform Dashboard, Invite cross-clinic users, View patients from another clinic.

## 11. Clinic Admin Boundaries
- **Can**: View/Manage Clinic Members, Configure Intake Links.
- **Cannot**: Access Super Admin features, access other clinics.

## 12. Patient Boundaries
- **Can**: Submit intake forms securely via active token.
- **Cannot**: Access the application dashboard or any doctor tools.

## 13. Invitation Flow
1. Super Admin navigates to `/admin/invitations/new`.
2. Fills out email, selects clinic, selects role.
3. API generates 32-byte secure crypto token, expiring in 7 days.
4. Token link is shared securely with the user.
5. User clicks link, registers/authenticates, and is bound to the clinic.

## 14. Account Lifecycle
- Statuses: `active` -> `suspended` -> `deactivated`.
- Changing status immediately revokes application access in `getAuthorizedClinicContext()`.

## 15. Audit Logging
- High-level security events (e.g., `clinic_created`, `invitation_created`) are written to `audit_logs` with the actor's ID and role.
- RLS on `audit_logs` ensures append-only immutability.

## 16. Security Threats Mitigated
- **IDOR**: Prevented by RLS ensuring `clinic_id` matches user's `clinic_members`.
- **Privilege Escalation**: `platform_role` is enforced via backend check, cannot be modified by users.
- **Cross-Tenant Access**: Explicitly blocked at the database level.

## 17. Testing Strategy
- Core test cases defined in `tests/security/tenant_isolation.test.ts`.
- Validates cross-tenant injection and data retrieval attempts.

## 18. Scaling Strategy
- Indexes on `clinic_id` for all large clinical tables to ensure fast tenant scoping.

## 19. Known Limitations
- Email delivery for invitations requires external SMTP (currently exposes token directly in UI for manual secure sharing).
- Super Admin clinical support tooling (e.g., break-glass access) is intentionally omitted to maintain strict data privacy bounds unless explicitly requested by compliance teams.
