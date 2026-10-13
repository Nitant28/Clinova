# Data Model Migration — Patient vs Encounter

**Rule:** Do not drop `consultations` in the next implementation phases. This document is the strategy.

---

## 1. WHAT are we changing?

We will **reinterpret** today’s `consultations` row as an **Encounter** (one clinical interaction), while `patients` remains the durable person.

Later we add tables that currently live only inside `note_text` or React state: answers, medications-as-rows, alerts, summary versions.

We will **not** immediately rename the table (that breaks every query, type, and RLS policy in one shot).

---

## 2. WHY are we changing it?

MediKiosk needs many artifacts per visit (questionnaire, documents, voice, meds, investigations, timeline). A single `note_text` string cannot:

- be queried (“all encounters with otorrhoea”)
- be versioned (summary v1 vs clinician-edited v2)
- be consented/audited at artifact grain
- support specialty-specific structured intake

---

## 3. Current problem

`consultations` mixes:

- encounter identity (`id`, dates, status)
- clinical output (`note_text`, diagnosis)
- a denormalized meds string (`current_medications` — **column not in 001**)

There is no:

- encounter type (kiosk intake vs clinic visit)
- specialty
- hospital/department
- structured answers
- provenance of AI sections vs clinician text

---

## 4. Alternatives considered

| Option | Tradeoff |
|---|---|
| **A. Rename table now** | Clean names; high lock/migration risk; every environment must cut over together |
| **B. New `encounters` + copy + drop consultations** | Two sources of truth during copy; media FK rewrites |
| **C. Keep `consultations` as the encounter table; add child tables** | Lowest risk; slightly stale name |
| **D. View `encounters` as `select * from consultations`** | Cheap alias for new code; still one physical table |

**Selected:** **C + optional D**. Physical table stays `consultations` until MediKiosk has real child tables and a second client. New TypeScript types may say `Encounter`. SQL rename is a later, dedicated migration with a freeze window.

---

## 5. WHY selected?

Ownership, RLS, and `consultation_media.consultation_id` already work. Destroying that to satisfy naming is cosmetic relative to adding `answers`.

---

## 6. Tradeoffs

- Docs and code will say “encounter” while SQL says `consultations` for a while — must be explicit in `types/clinical.ts`.
- Indexes and RLS stay doctor-scoped until hospital tenancy exists.

---

## 7. Scalability

Child tables must be **encounter-keyed** with composite indexes `(patient_id, created_at)` and `(encounter_id, created_at)`. Never dump 100k patients’ notes into one query.

Pagination is by encounter date, not by loading all notes.

---

## 8. Security

New tables inherit **the same ownership model** first (`doctor_id` or encounter ownership join). Do not introduce service-role bypasses for clinical writes.

AI outputs get a `provenance` JSON (`provider`, `model`, `prompt_hash`, `validated`) — not a silent merge into `note_text`.

---

## 9. Testability

Migration tests (Phase 3+) should assert: inserting a consultation still creates a row readable as an encounter; media still joins; RLS still denies cross-doctor reads.

---

## 10. ML/AI

Structured `answers` + `clinical_summaries.summary_versions` let us evaluate extraction quality **without** scraping Markdown. Until those tables exist, evaluation stays fixture-based on `validate()`.

---

## Recommended sequence (after approval)

### Step 0 — Document only (now)

Treat each `consultations` row as Encounter v0.

### Step 1 — Additive columns (when coding starts)

Examples, only when a feature needs them:

- `specialty` (`ent` default)
- `encounter_kind` (`clinic_visit` default; later `kiosk_intake`)
- `transcript_status` / `analysis_status` (`success | unavailable | invalid | failed`) — **do not encode failure as empty symptoms**

No destructive rewrite.

### Step 2 — Child tables as features land

| Feature phase | Table | Maps from today |
|---|---|---|
| Questionnaire | `answers` (+ templates later) | `verifiedByRegion` React state |
| Voice | `conversation_turns` or stored audio object + metadata | ephemeral transcript |
| Documents | `documents` / `document_pages` | `consultation_media` (images/video stay; generalize type) |
| Medications | `encounter_medications` | note PLAN section + tags |
| Safety | `alerts` | Groq JSON in UI only |
| Summaries | `clinical_summaries` + `summary_versions` | `note_text` |

### Step 3 — Dual-write

While the wizard still saves `note_text`, also persist structured children. Read path remains `note_text` until UI is switched.

### Step 4 — Stop writing unstructured-only

`note_text` becomes a **rendered snapshot** of structured data (still useful for print/export).

### Step 5 — Optional rename

`ALTER TABLE consultations RENAME TO encounters` plus compatibility view — **only** when all queries are abstracted in `lib/db` / repositories.

---

## Patient identity vs encounter

```
Patient (persistent)
  identifiers (FUTURE: ABHA, local MRN)
  consents (EXISTING)
  encounters (TODAY: consultations)
    answers, media/documents, medications, investigations
    alerts, timeline_events, summaries
```

Do **not** create a new patient row per visit. The wizard already reuses `patients` — keep that.

---

## Freeze

- Do not edit `001_initial_schema.sql` / `002_dpdp_compliance.sql` destructively.
- New numbered migration `003_...` only after Phase 0 approval and a concrete feature need.
