# Patient Intake, Multi-Tenancy & Ephemeral Voice Architecture

## Executive Summary

MediKiosk / ENT Scribe implements a clinic-scoped, multi-tenant patient intake architecture built on a fundamental security and privacy rule:

> **Permanent Clinical Record**: Patient demographics, intake symptoms, consent logs, doctor examination findings, ICD-10 diagnoses, medications, and final clinical notes are permanently stored.  
> **Temporary Processing Data**: Raw voice audio blobs, intermediate audio buffers, and raw unverified conversation transcripts are temporary processing artifacts used solely during AI extraction and **must not be retained in the permanent patient record**.

---

## The 8 Core Architectural Principles

```
                    CLINIC
                      │
               QR CODE / LINK  ( /patient/start/[token] )
                      │
                      ▼
              ┌───────────────┐
              │ PATIENT PORTAL│
              └───────┬───────┘
                      │
          Basic information
          Symptoms
          History / questions
          Images / documents (metadata + private storage)
          Patient Data Consent  (PATIENT_DATA_COLLECTION)
                      │
                      ▼
                 SUBMIT FORM
                      │
                      ▼
              Patient Number 42  (clinic-scoped, e.g. #42)
                      │
                      │  "My number is 42"
                      ▼
              ┌───────────────┐
              │ DOCTOR PORTAL │
              └───────┬───────┘
                      │
                 Search 42  (WHERE clinic_id = X AND patient_number = 42)
                      │
                      ▼
              Patient Information
                      │
                      ▼
             Verify consultation recording consent  (CONSULTATION_RECORDING)
                      │
                      ▼
              START RECORDING
                      │
              Doctor + Patient conversation
                      │
                      ▼
              STOP RECORDING
                      │
                      ▼
            Temporary audio Blob  ─────────┐
                      │                    │
                      ▼                    │
                 GEMINI STT                │
                      │                    │
                      ▼                    │
            Temporary transcript           ├─► DELETED AFTER AI EXTRACTION
                      │                    │   (Not permanently saved)
                      ▼                    │
              AI clinical analysis         │
                      │                    │
                      ▼                    │
              Doctor reviews               │
          Doctor confirms / corrects ──────┘
                      │
                      ▼
        ┌─────────────────────────┐
        │ Doctor clinical workflow│
        │                         │
        │ Examination             │
        │ Diagnosis               │
        │ ICD-10                  │
        │ Medicines               │
        │ Clinical notes          │
        └────────────┬────────────┘
                     │
                     ▼
             FINAL CLINICAL RECORD
                     │
                     ▼
          Permanent Patient Record
```

### 1. Tokenized Patient Intake Links (`/patient/start/[token]`)
- Each clinic has active intake links represented by high-entropy, secure random tokens (e.g. 32-hex character crypto tokens).
- Public URLs use `/patient/start/[token]`. Internal `clinic_id` and `doctor_id` are never exposed in the URL.
- The server resolves `token -> clinic_id` during intake rendering and submission.

### 2. QR Code Compatibility
- QR codes generated for clinic onboarding simply encode the intake link URL (`https://app.com/patient/start/[token]`).
- No separate QR logic is required in the backend API layer.

### 3. Human-Readable Clinic-Scoped Patient Numbers
- Patients receive a human-readable, clinic-scoped number upon submitting the intake form (e.g. `Patient #42`).
- Clinic A and Clinic B can both have a `Patient #42`.
- When a doctor searches for `42`, the system resolves `clinic_id = doctor_clinic AND patient_number = 42`.

### 4. Database Internal UUID Primary Key
- Internal database queries, foreign keys, and indexes continue to use standard PostgreSQL `UUID` primary keys (`id`).
- Human-readable `patient_number` is used strictly for display and search within the clinic context.

### 5. Two-Tier Separated Consents
- **`PATIENT_DATA_COLLECTION`**: Granted by the patient on the intake portal prior to form submission.
- **`CONSULTATION_RECORDING`**: Verified / requested in-person by the doctor before launching consultation voice capture.
- If a patient does not consent to recording, the doctor proceeds with manual consultation entry without recording.

### 6. Patient Media Metadata & Storage
- Document metadata (prescriptions, scans, clinical images) is stored in the `patient_media` table (`clinic_id`, `patient_id`, `storage_path`, `mime_type`, `document_type`).
- Binary files reside in private Supabase Object Storage (`consultation-media` bucket).

### 7. Ephemeral Audio & Transcript Processing
- Raw audio Blobs and raw conversation transcripts are processed in-memory during Gemini STT and AI extraction.
- Once structured clinical information is presented for doctor review and confirmed, raw audio and raw transcript strings are purged.
- No permanent audio storage table or permanent raw transcript log exists in the patient record.

### 8. Multi-Clinic Tenant Isolation (RLS)
- Authorization chain: `Authenticated Doctor -> clinic_members -> clinic_id -> Patient / Consultation`.
- Database Row Level Security (RLS) policies mandate that doctors can only select, insert, or modify records where `clinic_id` matches their verified `clinic_members` association.

---

## Permanent vs Temporary Data Summary

| Information Item | Permanent Storage? | Storage Location / Table |
|---|---|---|
| Patient Name & Demographics | ✅ Yes | `patients` |
| Clinic-Scoped Patient Number | ✅ Yes | `patients.patient_number` |
| Patient Intake Symptoms | ✅ Yes | `patients.chief_complaint`, `symptoms_description` |
| Patient Consent Audit Trail | ✅ Yes | `consents` |
| Uploaded Document Metadata | ✅ Yes | `patient_media` |
| Doctor Examination Findings | ✅ Yes | `consultations.examination_text` |
| Diagnosis & ICD-10 Codes | ✅ Yes | `consultations.diagnosis_code`, `diagnosis_name` |
| Medications & Prescriptions | ✅ Yes | `consultations.current_medications` |
| Final Clinical Note | ✅ Yes | `consultations.clinical_notes`, `final_conclusion` |
| **Raw Voice Recording** | ❌ **No** | Purged immediately after STT processing |
| **Raw Unverified Transcript** | ❌ **No** | Ephemeral processing only |
