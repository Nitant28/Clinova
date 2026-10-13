# Target Data Model

Status key:

- **EXISTING** — in `001` / `002` (or live via scripts; noted)
- **PLANNED** — needed for MediKiosk, not this sprint
- **REQUIRED NOW** — do **not** create in Phase 0; first tables when a feature cannot ship without them
- **FUTURE** — 100k-ready platform; no schema until a product requirement exists

Phase 0 creates **no** new tables.

---

## EXISTING

| Table | Role | Notes |
|---|---|---|
| `auth.users` | Identity | Supabase |
| `profiles` | App user + unused `role` | Trigger on signup |
| `patients` | Person owned by one doctor | ABHA columns unused; erasure columns partial |
| `consultations` | Encounter v0 | `note_text` blob |
| `consultation_media` | Image/video metadata | Object storage path |
| `consents` | Purpose-scoped consent | |
| `audit_logs` | Append-only access log | |
| `data_requests` | DPDP access/correction/erasure | |
| `data_breach_incidents` | Breach register | RLS too open (see security doc) |

### EXISTING but unmigrated (schema drift)

| Object | Evidence | REQUIRED NOW? |
|---|---|---|
| `medications` | Import script | **Yes, to be captured in a forward-only migration** when Phase 7/1 data work starts — do not invent columns; dump live `\d medications` first |
| `consultations.current_medications` | TS + wizard | Confirm live DB; add to next migration if missing |
| `drug_disease_rules` | Script SQL | PLANNED until comorbidity actually reads it |
| `drug_class_cache` | Script SQL | PLANNED; dead code today |

---

## REQUIRED NOW (first coding phases — still not Phase 0)

Only when the corresponding phase starts:

1. **Reconcile `medications` into `supabase/migrations/003_...`** after introspecting production.
2. **Encounter status fields** for AI/transcription distinct from clinical emptiness.
3. **Indexes** on `patients(doctor_id, created_at)` and `consultations(doctor_id, consultation_date desc)` before 100k rows hurt.

Everything else waits.

---

## PLANNED (platform, additive)

| Table | Why | Phase hint |
|---|---|---|
| `encounters` | Only if we rename; else keep `consultations` | 3 |
| `question_templates/sections/questions/conditions` | Replace hardcoded ear/nose TS as data | 4 (can stay code until second specialty) |
| `answers` | Structured intake | 4 |
| `documents` / `document_pages` / `ocr_results` | Generalize media + OCR | 6 |
| `extracted_entities` | Provenance of NLP | 6–9 |
| `medication_aliases` / `medication_compositions` | Search quality | 7 |
| `encounter_medications` | Stop stuffing PLAN text | 7 |
| `investigations` / `investigation_results` | Orders/results | 7 |
| `timeline_events` | Cross-artifact feed | later |
| `clinical_summaries` / `summary_versions` | Versioned notes | 9 |
| `alerts` | Safety, not LLM-only | 8 |
| `notifications` | Staff/patient messaging | 10+ |
| `integration_events` | Idempotent outbound ABDM etc. | 12 |

---

## FUTURE (do not build empty)

| Table | Why wait |
|---|---|
| `hospitals` / `departments` | Single-doctor ownership still matches product |
| `roles` / `user_roles` | Column exists; no second role UI |
| `patient_identifiers` | ABHA unused |
| `users` (custom) | Duplicate of `auth.users` + `profiles` |

---

## Engineering reasoning (the 10 questions)

1. **WHAT:** Classify tables; freeze destructive edits; prefer additive migrations.
2. **WHY:** Healthcare data models that are invented ahead of workflows become unused RLS surface area.
3. **Current problem:** Live DB has objects the git migrations do not describe → new environments cannot reproduce production.
4. **Alternatives:** Full target schema now vs. document-and-reconcile. Second option selected.
5. **Selected because:** Unused `drug_disease_rules` already proves “create table then forget.”
6. **Tradeoff:** Slightly slower feature start (must introspect). Safer than wrong FKs.
7. **Scale:** Indexes and pagination before sharding.
8. **Security:** Every new table needs RLS **and** an application authorization check; copy the doctor-ownership model until tenancy exists.
9. **Testability:** Integration tests should apply migrations from git; drift makes that lie.
10. **AI:** Persist validated structured outputs in child tables with provenance; never LLM → `medications` catalog writes.

---

## Storage vs Postgres

Keep large binaries in **object storage**. Database: metadata, status (`PENDING|PROCESSING|COMPLETED|FAILED|RETRYING`), checksums, content-types.

Audio recordings (future): object + `conversation` metadata, not bytea.
