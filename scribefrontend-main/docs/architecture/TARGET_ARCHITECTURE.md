# Target Architecture — MediKiosk

This is the **intended** structure after incremental phases. Phase 0 does **not** implement it.

---

## 1. WHAT are we changing?

We are changing **how code is organized and how dependencies flow**, not the clinical product overnight.

Today: Next.js routes + one wizard + two `lib/` trees + provider SDKs inline.

Target:

```
app (routing, HTTP, authz boundary)
  → features (domain services, ENT as one specialty)
    → lib (config, db, storage, ai providers, security, logging, validation)
      → external systems (Supabase, Sarvam, Groq, Gemini, openFDA)
```

Route groups become `(public)`, `(auth)`, `(patient)`, `(doctor)`, `(admin)` **when those UIs exist**. Until a patient kiosk exists, `(patient)` is a reserved group, not an empty fake app.

---

## 2. WHY are we changing it?

Because MediKiosk is no longer “an ENT note generator.” It needs:

- multiple specialties (ENT remains first)
- patient intake vs clinician workflow
- encounter-scoped artifacts (answers, documents, meds, alerts)
- AI as a **dependency**, not a folder named `ai`
- testable domain logic without spinning Next.js

Folder trees do not create those properties. **Dependency direction and module boundaries** do.

---

## 3. WHAT problem does the current architecture have?

1. **Scattered domain logic.** Changing “what a consultation is” requires editing the wizard, three API routes, `utils.generateNoteText`, and SQL types.
2. **Provider lock-in.** Groq URLs and Gemini model IDs are business-adjacent code.
3. **Consultation blob.** Structure (symptoms) dies when it becomes a string.
4. **No place for kiosk vs doctor vs admin** without more god pages.
5. **Tests can only reach what was exported from routes** — an accident, not a design.

---

## 4. Alternatives considered

| Approach | Why not now |
|---|---|
| **Rewrite as microservices** | Same product, more network failure modes; team size does not justify it |
| **Keep dumping into `src/app`** | Fastest short term; ENT-only; collapses at second specialty |
| **Nx/Turborepo + packages immediately** | Extra tooling before we have a second deployable |
| **Giant `AiService`** | Recreates the `api/ai` problem with a class name |

**Selected:** modular monolith, feature folders, provider interfaces **only where a second implementation or test double is real**.

---

## 5. WHY this approach?

- One deploy keeps operational load low (matches Vercel + Supabase today).
- Features can be extracted later if a worker *must* scale independently (OCR).
- ENT schemas stay a **questionnaire specialty pack**, not a separate app.

---

## 6. Tradeoffs

- More files and import updates (migration risk — see CURRENT_STATE).
- Temptation to create empty `repositories/` folders — **forbidden unless there is a persistence boundary**.
- Dual-running old and new API paths until clients move.

---

## 7. Scalability

A modular monolith scales **records and teams** first. Horizontal split is a later decision driven by measured queue depth (OCR, STT), not by folder names.

Prepare: pagination, indexes, object storage, job status columns. Do **not** add Kafka/K8s.

---

## 8. Security

Authn/authz become **explicit at the app edge** (`lib/auth`, `lib/security`) instead of “RLS will save us” plus optional consent guards. Features never see service-role clients unless they are trusted workers/scripts.

---

## 9. Testability

Domain functions (`validate`, `buildHistoryNote`, later encounter services) live in features and are unit-tested without route mocks. HTTP tests become thin. Evaluation of LLM quality moves to `tests/ai-evaluation/` later — **not** mixed with unit tests that mock fetch.

---

## 10. Future ML/AI integration

Providers implement small interfaces (`SpeechToTextProvider`, `ClinicalExtractionProvider`, …). Feature services:

1. call provider
2. parse structured output
3. runtime validate
4. domain validate
5. attach provenance
6. optional rule engines
7. persist via repositories

No “train an LLM in this repo.” Evaluation harnesses consume frozen fixtures.

---

## Target tree (populated only when a layer is real)

```
src/
  app/ (public, auth, patient, doctor, admin, api)
  features/ (auth, patients, encounters, consent, questionnaire, conversation,
            voice, documents, medications, investigations, timeline, safety,
            summaries, ayush, integrations)
  components/ (ui, forms, feedback, layout)
  lib/ (auth, db, storage, ai, http, logging, security, validation, config)
  types/
  middleware.ts
```

Supporting (mostly docs + later moves):

```
supabase/migrations|seed|functions
workers/ocr|ai|transcription|integrations   # process/job modules, not a cluster
tests/unit|integration|e2e|security|performance|ai-evaluation
scripts/data|database|maintenance
data/medications|icd
docs/architecture|api|security|clinical|deployment|decisions
```

### Feature internals (only as needed)

```
features/<name>/
  components/ hooks/ services/ repositories/ schemas/ types/ index.ts
```

ENT history schemas become `features/questionnaire/specialties/ent/` (or equivalent) — **move in Phase 4**, not now.

---

## Phased mapping (do not skip)

| Phase | Outcome |
|---|---|
| 0 (this) | Docs + baseline |
| 1 | Docs folders, eslint/tsconfig aliases, `data/` moves with import updates |
| 2 | `lib/config`, `lib/db`, `lib/logging`, `lib/security` without behavior change |
| 3 | Patient vs encounter **docs + additive schema**, keep `consultations` |
| 4–9 | Questionnaire, voice, documents, meds, safety, summaries |
| 10–12 | Doctor dashboard split, AYUSH, integrations |
| 13 | Test taxonomy, performance, security hardening |

**Stop here until Phase 0 is approved.**
