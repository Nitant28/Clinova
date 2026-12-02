# MediKiosk — Production ENT Scribe & Digital Patient Kiosk

## Enterprise Multi-Tenant Clinical System Architecture

MediKiosk is a production-grade, multi-tenant digital clinic intake and AI-powered clinical scribe platform tailored specifically for ENT (Otolaryngology) practices.

MediKiosk uses **real Supabase authentication**, **PostgreSQL**, **Row-Level Security (RLS)**, and **Supabase Storage**.
- **There are NO hardcoded demo accounts** (`doctor@demo.com`, `admin@demo.com`, `Demo@123`, `Admin@123` have been completely purged).
- **Doctors are onboarded through secure invitations** (`/invite/[token]` with SHA-256 token verification and self-created passwords).
- **Patients enter through clinic-scoped intake links** (`/intake/[token]` generating human-friendly atomic queue tokens like `A-045`).
- **Clinical data is tenant-isolated using PostgreSQL RLS** (Clinic A doctors cannot access Clinic B records).
- **Super Admin has platform-management access but NO clinical PHI access** (strictly isolated at both database and API layers).

---

## 1. System Architecture

```
┌────────────────────────────────────────────────────────┐
│                   SUPER ADMIN PORTAL                   │
│                                                        │
│  Clinics • Doctors • Invitations • Quotas • Audit Logs │
│                                                        │
│             STRICTLY NO PATIENT PHI ACCESS             │
└───────────────────────────┬────────────────────────────┘
                            │
                            │ Creates Clinic & Invites Doctor
                            ▼
┌────────────────────────────────────────────────────────┐
│                     DOCTOR PORTAL                      │
│                                                        │
│  Patient Queue • Consultations • AI Scribe             │
│  Diarized STT • Formulary • Drug Safety • Final Signoff│
│                                                        │
│        ISOLATED TO AUTHORIZED CLINIC TENANT ONLY       │
└───────────────────────────▲────────────────────────────┘
                            │
                            │ Generates Clinic Intake Link
                            ▼
┌────────────────────────────────────────────────────────┐
│                     PATIENT PORTAL                     │
│                                                        │
│  Intake Link • Demographics • Symptoms • Consent       │
│  Private Supabase Storage Uploads • Queue Token (A-045)│
│                                                        │
│           SCOPED ONLY TO PATIENT INTAKE SESSION        │
└────────────────────────────────────────────────────────┘
```

---

## 2. Production Setup Workflow

Follow this sequence to deploy or run MediKiosk against a Supabase project:

### Step 1: Create Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a project.
2. Note your **Project URL**, **anon/publishable key**, **service_role secret key**, and **Database connection string**.

### Step 2: Apply Database Migrations
Apply every numbered migration in `supabase/migrations/` (`001` through `018`, in numerical order):
- **Option A (SQL Editor):** Navigate to **Supabase Dashboard &rarr; SQL Editor** and run each file `001_*.sql` &rarr; `018_*.sql` in order. *(Do not use `supabase/legacy/combined_all_migrations.sql`, which is an older snapshot that stops at `008`.)*
- **Option B (CLI script):** Set `DATABASE_URL` in `.env.local` and run `node scripts/run-migrations.js`.

This creates all tables, indexes, constraints, trigger functions, and RLS policies:
- `clinics`, `profiles`, `clinic_members`, `invitations`
- `patients`, `patient_intake_links`, `consents`, `patient_media`
- `consultations`, `consultation_recordings`, `consultation_media`
- `audit_logs`

### Step 3: Create Private Storage Buckets
In **Supabase Dashboard &rarr; Storage**, create two private buckets:
1. `patient-media` (Private: disabled public access)
2. `consultation-media` (Private: disabled public access)

### Step 4: Configure Environment Variables
Create `.env.local` in the project root:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-id>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret-key>
NEXT_PUBLIC_APP_URL=http://localhost:3000

# AI Provider Keys
SARVAM_API_KEY=<your-sarvam-api-key>
GEMINI_API_KEY=<your-gemini-api-key>

# Super Admin Deployment Secrets
BOOTSTRAP_ADMIN_EMAIL=<your-bootstrap-admin-email>
BOOTSTRAP_ADMIN_PASSWORD=<choose-a-unique-password>
```

> **Startup Validation:** MediKiosk validates all required keys at startup and fails fast if missing. There is no silent fallback to demo or in-memory mode.

### Step 5: Bootstrap the Super Admin Account
Choose your own email and password. Put them only in gitignored `.env.local` — never in source, README, or git.

```bash
# in scribefrontend-main/.env.local
BOOTSTRAP_ADMIN_EMAIL=you@your-clinic.example
BOOTSTRAP_ADMIN_PASSWORD=  # a unique password you choose, at least 8 characters
```

Then:

```bash
npm run bootstrap:admin
```

The script fails if those variables are missing. There is no default password. If this account already exists, the script sets the password from the environment (use this to rotate after a leak).

This performs a server-side operation:
1. Creates or updates the user in Supabase Auth via Admin API with confirmed email.
2. Creates the profile in `profiles` with `platform_role = 'super_admin'`.
3. Records the event in `audit_logs` (email only, not the password).

### Step 6: Create Clinic & Invite Doctor
1. Sign in to the Super Admin Portal at `/admin/login` using your bootstrap admin credentials.
2. Navigate to **Clinics &rarr; New Clinic**. Fill in clinic details.
3. Navigate to **Invitations &rarr; Invite Doctor**. Fill in doctor name, email, and select clinic.
4. Copy the generated invitation link: `http://localhost:3000/invite/<token>`.
5. The doctor opens the link, sets their own secure password, activates their account, and signs in to the Doctor Portal.

---

## 3. End-to-End Clinical Lifecycle

1. **Intake Link Generation:** The authorized doctor generates a cryptographically secure intake link (`/intake/<token>`) for walk-in or appointment patients.
2. **Patient Intake & Consent:** The patient registers demographics, symptoms, past medical history, and grants explicit consent. Uploaded medical reports/images are saved to the private `patient-media` bucket.
3. **Atomic Queue Token:** An atomic, race-condition-safe daily queue token (`A-001`, `A-002`, ...) is assigned.
4. **Doctor Queue & Consultation:** The doctor selects the patient from the live PostgreSQL queue and initiates a consultation encounter.
5. **Speech-to-Text & Diarization:** Batch audio is transcribed with speaker diarization via Sarvam/Gemini STT.
6. **Gemini Clinical Extraction:** Clinical analysis and structured history notes are drafted under strict schema validation.
7. **ICD-10 & Medication Formulary:** Doctor searches ENT diagnostic codes and formulates prescriptions.
8. **Automated Drug Safety Engine:** Real-time drug-drug interaction, cross-allergy, and comorbidity contraindication checks run before finalization.
9. **Doctor Review & Final Sign-Off:** The doctor reviews, edits, and signs off. State moves to `COMPLETED`.
10. **Privacy Scrub:** Temporary raw audio and transcript fields are automatically scrubbed from the active consultation record upon completion.

---

## 4. Verification & Testing Matrix

Run the verification suite locally:

```bash
# TypeScript Typecheck (0 errors)
npx tsc --noEmit

# Lint Check (0 warnings, 0 errors)
npm run lint

# Jest Unit, Integration & Security Tests
npm test

# Production Build
npm run build
```

---

## 5. Security & Isolation Guarantee

- **RLS Tenant Isolation:** Every clinical query is constrained by PostgreSQL Row-Level Security ensuring doctor access is scoped strictly to their authenticated clinic membership (`clinic_members`).
- **Super Admin PHI Boundary:** Super admins possess platform administration capabilities (clinics, doctors, plans, quotas, audit logs) but are blocked with `403 Forbidden` from viewing patient clinical data, transcripts, consultation notes, and medical media.
- **Service Role Key Security:** `SUPABASE_SERVICE_ROLE_KEY` is strictly used on the server in protected route handlers and bootstrap operations. It is never exposed in browser bundles.
