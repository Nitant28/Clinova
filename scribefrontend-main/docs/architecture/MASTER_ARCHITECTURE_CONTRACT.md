# MediKiosk — Master Architecture Contract

This document serves as the immutable architectural specification for MediKiosk / ENT Scribe. All features, APIs, database schemas, and workflows must comply with these contracts.

---

## 1. Core Principles & Data Lifecycles

```
                    MEDIKIOSK
                       │
          ┌────────────┴────────────┐
          │                         │
   PATIENT EXPERIENCE         CLINICAL EXPERIENCE
          │                         │
    Patient Portal             Doctor Portal
          │                         │
          └────────────┬────────────┘
                       │
                 Clinical Database
                       │
             ┌─────────┴─────────┐
             │                   │
       Permanent Data       Temporary AI
                              Processing
```

1. **Permanent Clinical Record**: Patient demographics, clinic-scoped patient numbers, intake complaints, explicit consents, uploaded document metadata, doctor examination findings, ICD-10 diagnoses, medications, and final clinical notes are permanently stored in PostgreSQL (`patients`, `consultations`, `consents`, `patient_media`, `audit_logs`).
2. **Ephemeral AI Processing**: Raw voice audio blobs, intermediate audio buffers, and raw unverified conversation transcripts are temporary processing artifacts used solely during speech-to-text (STT) and AI extraction. **They must never become part of the permanent patient record.**

---

## 2. Multi-Tenant Hierarchy & Tenant Boundaries

```
Platform
   │
   ├── Clinic A (clinic_id: UUID)
   │     ├── Doctors / Staff (clinic_members)
   │     ├── Patients (clinic_id = A)
   │     ├── Consultations (clinic_id = A)
   │     └── Intake Links (clinic_id = A)
   │
   └── Clinic B (clinic_id: UUID)
         ├── Doctors / Staff
         ├── Patients
         ├── Consultations
         └── Intake Links
```

- `Clinic` is the primary tenant boundary. Every tenant-sensitive entity contains `clinic_id`.
- Tenant isolation is enforced at the database level via Row Level Security (RLS) policies and server-side authorization handlers—never trusted to frontend parameters.

---

## 3. Server Authorization Chain

The authorization chain for any clinical request is:

```
Authenticated User (auth.uid())
       ↓
Application Profile (profiles.id)
       ↓
Clinic Membership (clinic_members)
       ↓
Active Membership Check
       ↓
Role Verification (ADMIN | DOCTOR | STAFF)
       ↓
Requested Resource Validation (clinic_id matching)
       ↓
RLS Database Policy Enforcement
```

- A doctor logged in to Clinic A searching for `Patient #42` cannot retrieve Clinic B's `Patient #42`.

---

## 4. Patient Intake Links & QR Transport

- Public intake URLs take the format: `https://app.medikiosk.com/patient/start/[random_intake_token]`.
- Internal `clinic_id`, `doctor_id`, or `patient_id` are **never** exposed in the public URL.
- The server resolves `random_intake_token -> clinic_id` during portal rendering and intake submission.
- QR codes simply encode this intake link URL.

---

## 5. Two-Tier Separated Consents

```
Patient Intake Portal Consent (PATIENT_DATA_COLLECTION)
        ≠
Pre-Consultation Recording Consent (CONSULTATION_RECORDING)
```

1. **`PATIENT_DATA_COLLECTION`**: Consented by the patient on the intake portal prior to form submission.
2. **`CONSULTATION_RECORDING`**: Verified / requested in-person by the doctor before starting audio recording.
3. If recording consent is declined, the doctor proceeds with manual clinical entry without audio capture.

---

## 6. Consultation State Machine

Consultations transition through explicit, deterministic states:

```
CREATED ──► CONSENT_PENDING ──► CONSENT_GRANTED ──► RECORDING ──► PROCESSING ──► AI_REVIEW ──► DOCTOR_REVIEW ──► CLINICAL_ENTRY ──► COMPLETED
   │              │                   │                │              │              │              │                 │
   └──────────────┴───────────────────┴────────────────┴──────────────┴──────────────┴──────────────┴─────────────────┴──► CANCELLED / FAILED
```

- **States**: `CREATED`, `CONSENT_PENDING`, `CONSENT_GRANTED`, `RECORDING`, `PROCESSING`, `AI_REVIEW`, `DOCTOR_REVIEW`, `CLINICAL_ENTRY`, `COMPLETED`.
- **Failure States**: `CONSENT_DECLINED`, `RECORDING_FAILED`, `TRANSCRIPTION_FAILED`, `AI_PROCESSING_FAILED`, `CANCELLED`.

---

## 7. Storage Security

- Binary files (prescriptions, clinical images, scans) are stored in private Supabase Storage (`consultation-media` bucket) under paths formatted as:  
  `clinic/{clinic_id}/patients/{patient_id}/media/{media_id}`
- PostgreSQL stores metadata records in `patient_media`.
- File access is strictly granted via server-authenticated signed URLs or authenticated storage RLS.

---

## 8. Audit Trail & Data Lifecycle

- Key operations (`create`, `view`, `update`, `delete`, `ai_process`, `export`) are recorded in an append-only `audit_logs` table (`actor_id`, `action`, `resource_type`, `resource_id`, `patient_id`, `created_at`).
- Audit logs retain compliance records without storing raw voice recordings or raw conversation transcripts.
