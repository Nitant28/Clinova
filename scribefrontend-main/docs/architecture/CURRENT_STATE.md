# Current State — ENT Scribe / MediKiosk (Phase 0 Audit)

**Scope:** `scribefrontend-main` as of 2026-09-10.  
**Package name:** `ent-scribe@0.1.0`.  
**No production code was moved or rewritten in this audit.**

This document describes what exists today, not what we wish existed.

---

## 1. Current architecture

The application is a **single Next.js 14 App Router monolith** deployed as one Vercel-style Node process, with **Supabase** as Postgres + Auth + Storage.

There is **no `features/` layer**. Domain logic lives in:

- large route handlers under `src/app/api/`
- a ~1,500-line client wizard (`ConsultationWizard.tsx`)
- a second library tree at **repo-root `lib/`** (not aliased as `@/`)
- a third tree at `src/lib/` (auth, consent, audit, supabase)

```
Browser (doctor UI)
  → Next.js pages (RSC + client components)
  → Next.js API routes (sync HTTP to Groq / Gemini / Sarvam / openFDA)
  → Supabase (anon key + user JWT, RLS)
  → occasional service-role client from API routes (medications, comorbidity)
```

**What this is good at:** shipping an ENT ambient-scribe MVP quickly; one deploy; RLS as a first access-control layer.

**What this is not:** a healthcare platform with patient vs encounter, specialty plugins, async jobs, or role-aware hospital tenancy.

### Runtime shape

| Layer | Implementation |
|---|---|
| UI | Next.js 14.2.5, React 18, Tailwind, CSS utility classes in `globals.css` |
| Auth | Supabase email/password; middleware cookie session |
| Data | Supabase Postgres + Storage bucket `consultation-media` |
| AI | Direct HTTP from route files to Groq, Gemini, Sarvam |
| Reference data | ICD JSON imported into the Node process; medications table (not in numbered migrations) |
| Tests | Jest 30, `ts-jest`, unit + smoke (LLM mocked) |
| Workers | None |
| Patient-facing kiosk | None (doctor-only UI) |

---

## 2. Current data flow

### 2.1 Consultation happy path

1. Doctor signs in (`/login` → `/auth/callback` for signup confirm).
2. Middleware requires a cookie session except `/login`, `/privacy`, `/api/*`, `/auth/*`.
3. Wizard `/consultations/new`:
   - Search or create **patient** (owned by `doctor_id`).
   - Doctor-mediated **consent** for all purposes (`clinical_documentation`, `ai_processing`, `cross_border_ai`) in one insert.
   - Record audio → `/api/transcribe` (Sarvam `saaras:v3`, `mode: translate` → English).
   - Auto `/api/ai/extract-history` per region in `HISTORY_SCHEMAS` (`ear`, `nose`).
   - Auto `/api/ai/analyze-consultation` (Gemini + optional base64 images).
   - Doctor verifies symptoms in `HistoryReview`.
   - Diagnosis via `/api/icd10/search`.
   - Prescriptions via `/api/medications/search` + `/api/drug-interactions` + `/api/ai/comorbidity-check`.
   - `/api/ai/generate-note` (deterministic string builder, not an LLM).
   - Client `generateNoteText()` appends a templated ENT note (includes canned HPI by ICD code).
   - Insert `consultations` row (`note_text`, diagnosis, `current_medications`).
4. Optional media upload from consultation detail to Storage + `consultation_media`.

### 2.2 Persistence vs ephemeral state

| Data | Where it lives today |
|---|---|
| Patient demographics | `patients` |
| Consent | `consents` |
| Clinical note + diagnosis + meds string | `consultations.note_text` / columns |
| Transcript | **Not a table.** Embedded in `note_text` if saved; otherwise only in React state |
| Verified symptoms | **Not a table.** Used to generate note text, then discarded as structure |
| Audio blob | **Not stored.** Sent to Sarvam, discarded |
| Images in wizard analysis | **In-memory base64** to Gemini; later optional Storage upload |
| Medications catalog | `medications` (imported by script; schema not in `001`/`002`) |
| Drug–disease rules | `drug_disease_rules` (script SQL; **not queried by the live comorbidity API**) |
| Drug class cache | `drug_class_cache` (used only by unused `lib/drug-class.ts`) |

---

## 3. Current frontend flow

### Route groups

| Group | Routes | Role |
|---|---|---|
| `(auth)` | `/login` | Email/password sign-in and sign-up |
| Public | `/privacy` | DPDP notice + DPO contact |
| `(dashboard)` | `/dashboard`, `/patients`, `/patients/[id]`, `/consultations/new`, `/consultations/[id]`, `/settings` | All authenticated users treated as doctors |
| Root | `/` | Redirect to dashboard or login |

There is **no** `(patient)`, `(doctor)`, or `(admin)` split. `profiles.role` exists (`doctor` \| `admin` \| `reception`) and is **never read for authorization**.

### Dominant UI module

`ConsultationWizard.tsx` owns patient search/create, consent, recording, history tabs, analysis, medications, comorbidities, diagnosis, note preview, and save. That concentration is the main maintainability risk: every future specialty or kiosk flow will otherwise grow this file.

### Client vs server

- **RSC pages** load lists with the cookie-bound Supabase server client (`getUser()`).
- **Mutations** (patient insert, consent, consultation insert, storage upload, profile update, erasure) run from **browser** with the **anon key + user JWT**. That is correct for RLS; it also means business rules live in the browser.

---

## 4. Current backend / API flow

Middleware **skips** `/api/*` (comment: avoid Edge timeout). API routes must authenticate themselves. Only some do.

| Method | Path | Auth | Consent | Provider | Domain |
|---|---|---|---|---|---|
| POST | `/api/transcribe` | via `guardAiConsent` (session cookie) | `ai_processing` | Sarvam | Voice |
| POST | `/api/ai/extract-history` | same | `cross_border_ai` | Groq llama-3.3-70b | Questionnaire |
| POST | `/api/ai/analyze-consultation` | same | `cross_border_ai` | Gemini gemini-3.1-flash-lite | Summaries |
| POST | `/api/ai/generate-note` | **none** | none | none (deterministic) | Summaries |
| POST | `/api/ai/comorbidity-check` | **none** | none | Groq + openFDA + service-role DB | Safety |
| POST | `/api/drug-interactions` | **none** | none | Groq llama-3.1-8b | Safety |
| GET | `/api/medications/search` | **none** | none | Supabase (service-role fallback) + Groq dosage | Medications |
| GET | `/api/icd10/search` | **none** | none | In-process JSON | Reference |
| GET/DELETE | `/api/debug/logs` | **NODE_ENV only** | n/a | in-memory | Observability |
| GET | `/auth/callback` | OAuth/code exchange | n/a | Supabase | Auth |

`guardAiConsent` uses `getSession()` (cookie, **not** `getUser()` JWT verification).

---

## 5. Current database structure

### In `supabase/migrations/001_initial_schema.sql`

- `profiles` (1:1 `auth.users`)
- `patients` (`doctor_id` ownership)
- `consultations` (`patient_id`, `doctor_id`, diagnosis, `note_text`, `draft|completed`)
- `consultation_media` (metadata + `storage_path`)
- Trigger: auto-profile on signup
- RLS: owner = `auth.uid() = doctor_id`
- Storage policies on `storage.objects` for bucket `consultation-media`: **any authenticated role** may select/insert/delete (not path-scoped to `doctor_id`)

### In `002_dpdp_compliance.sql`

- Patient: `date_of_birth`, `abha_number`, `abha_address`, `erased_at`, `erasure_reason`
- Profile: `role` default `doctor`
- `consents`, `audit_logs` (append-only policies), `data_requests`, `data_breach_incidents`

### Schema that exists in code/scripts but **not** in numbered migrations

| Object | Source | Used by live app? |
|---|---|---|
| `medications` | `scripts/import-medications.ts` (implied columns) | Yes — search + comorbidity generic-name lookup |
| `consultations.current_medications` | TypeScript `Consultation` type + wizard insert | Yes — **not in 001** (drift) |
| `drug_disease_rules` | `scripts/create-comorbidity-tables.sql` + seed scripts | **No live reader** |
| `drug_class_cache` | same SQL + `lib/drug-class.ts` | **No live caller** of `resolveDrugClasses` |

### Indexes present

- `consents (patient_id, purpose, status)`
- `audit_logs (patient_id, created_at)`, `(actor_id, created_at)`
- `drug_disease_rules` / `drug_class_cache` lower() indexes (if that SQL was applied)

**Missing for scale:** patient name search indexes, `patients(doctor_id, created_at)`, `consultations(doctor_id, consultation_date)`, medications brand/generic indexes (unknown — not in repo migrations).

---

## 6. Current AI integrations

| Provider | Env | Used for | Coupling |
|---|---|---|---|
| **Sarvam** | `SARVAM_API_KEY` | STT + translate | Inline in `/api/transcribe` |
| **Groq** | `GROQ_API_KEY` | History JSON, drug interactions, comorbidity flags, dosage inference | Inline `fetch` in four route files |
| **Gemini** | `GEMINI_API_KEY` (missing from `.env.local.example`) | Multimodal clinical Markdown | `@google/generative-ai` in analyze route |
| **openFDA** | none | Label + brand→generic | comorbidity-check + unused drug-class |

### Safety of LLM → persist

| Path | LLM → DB write? | Validation |
|---|---|---|
| extract-history | No (returns to UI) | `validate()` against history schema — **good** |
| analyze-consultation | No (Markdown to UI, then concatenated into `note_text` on save) | No structured schema |
| generate-note | N/A (deterministic) | Schema-driven formatter |
| drug-interactions | No persist | JSON.parse only; **no schema validation** |
| comorbidity-check | No persist | Partial field filter; failures return `overall_safe: true` |
| medications/search | **Yes** — Groq dosage written to `medications.default_*` via service-role | Weak JSON parse; **violates “LLM is not an authority”** |

History extraction on Groq failure returns HTTP 200 `{ detected: [], error: 'extraction unavailable' }`. The wizard uses `data.detected ?? []` and **does not surface `error`**. That is the “AI failure becomes no symptoms” bug.

Analyze failures: wizard `catch` is empty (“silently fail”). Route itself returns 500 `analysis unavailable` — better than extract-history, but UI still swallows it.

---

## 7. Current authentication / authorization

**Authentication**

- Supabase Auth email/password.
- Middleware: `getSession()`; unauthenticated users → `/login`.
- Pages: `getUser()` (verified) then query with RLS.
- Public signup is enabled in UI (any email can become a “doctor”).

**Authorization**

- Conceptual model: **one doctor owns patients**. No hospital, department, or shared panel.
- RLS is the **primary** authorization mechanism for table access.
- Application layer does **not** check `profiles.role`.
- Several APIs have **no auth**.
- Storage policies are **weaker** than table RLS (any authenticated user, not owner path).

**Consent**

- UI gate + `guardAiConsent` on transcribe / extract / analyze.
- Comorbidity, drug-interactions, medications search, ICD search, generate-note: **no consent gate**.
- `hasActiveConsent` returns `false` on query error (fail closed for gated routes).

**Audit**

- `logAudit` is best-effort, swallows errors.
- Inserts use the caller’s JWT (`actor_id` must equal `auth.uid()`).
- Debug logger stores **full prompts and transcripts** in process memory; `/api/debug/logs` is unauthenticated in non-production.

---

## 8. Current storage

- Bucket intended: `consultation-media` (private).
- DB stores `storage_path`, `file_name`, `media_type`.
- Upload path pattern: `{doctorId}/{consultationId}/{uuid}.{ext}`.
- Signed URLs (1 hour) for gallery.
- **Audio is not stored.**
- Wizard images may be sent to Gemini **before** they exist in object storage.
- No processing-status columns (OCR / transcription jobs do not exist).

This already matches the target *pattern* (metadata + object storage) for clinical images/video. It does not yet cover documents, OCR pages, or audio artifacts.

---

## 9. Current testing

| Location | Files | What they cover |
|---|---|---|
| `__tests__/unit/validate.test.ts` | `validate()` | Schema gating of LLM JSON |
| `__tests__/unit/note-generation.test.ts` | `buildHistoryNote` | Deterministic notes |
| `__tests__/unit/history-schemas.test.ts` | ear/nose schemas | Structural invariants |
| `__tests__/unit/context-text.test.ts` | `buildContextText` | Prompt context builder |
| `__tests__/smoke/extract-history.test.ts` | route + mocked Groq + mocked consent | 400s, validation, **failure → empty detected @ 200** |
| `__tests__/smoke/analyze-consultation.test.ts` | route + mocked Gemini | 400s, success, missing key |
| `__tests__/smoke/generate-note.test.ts` | route | 400s, note output |

**Not tested:** transcribe, drug-interactions, comorbidity, medications search, ICD search, consent/RLS, middleware, wizard, audit, storage.

Jest `testMatch` is hardcoded to `__tests__/unit` and `__tests__/smoke`.

---

## 10. Known technical debt

1. **Two `lib/` trees** and painful relative imports (`../../../../../lib/...`).
2. **God component** `ConsultationWizard.tsx`.
3. **Business logic in route handlers** (prompts, FDA, retries, caching).
4. **Consultation is a blob store** (`note_text`) rather than Patient → Encounter → answers.
5. **Schema drift:** `current_medications`, `medications` table not in `001`/`002`.
6. **Dead code:** `lib/drug-class.ts`, `drug_disease_rules` unused by API, `ICD10_DIAGNOSES` leftover vs live ICD search, duplicate CSVs/JSON.
7. **Types imported from route files** (`DrugInteractionResult`, `ComorbidityResult`, `ICD10Entry`) — UI coupled to HTTP handlers.
8. **`any` in dashboard/consultation pages.**
9. **No ESLint config** (`next lint` prompts interactively).
10. **Next.js 14.2.5** flagged by npm as having a published security issue (upgrade separately from architecture).
11. **Prototype HTML** (`index1.html`, `index1_version1.html`) unused by Next.
12. Package still named `ent-scribe`; branding “ENT Scribe” on login.

---

## 11. Security concerns (current)

See also `SECURITY_ARCHITECTURE.md`. Highest severity in the existing code:

1. Unauthenticated AI/search APIs (cost, PHI leakage if a client sends PHI, prompt injection into Groq).
2. Service-role key used in request path with fallback to **anon key** (`SUPABASE_SERVICE_ROLE_KEY ?? NEXT_PUBLIC_SUPABASE_ANON_KEY`).
3. LLM-written dosage rows in `medications` (global catalog corruption / unsafe defaults).
4. Storage RLS: any logged-in user can read/upload/delete any object in the bucket.
5. `data_breach_incidents` readable/updatable by any authenticated user.
6. Middleware + API consent guard trust `getSession()` without JWT revalidation.
7. Debug logs hold PHI; debug API has no auth in development.
8. Cross-border PHI (Groq/Gemini US) — disclosed in consent, still a residency constraint.
9. Open self-signup → instant `doctor` profile via trigger.
10. Patient list does not filter `erased_at` (erasure is incomplete as a product control).
11. CSP allows `'unsafe-inline'` and `'unsafe-eval'`.
12. `hasActiveConsent` error → false looks like “no consent”; gated routes fail closed, but operators cannot distinguish outage vs denial.

---

## 12. Scalability concerns (current)

See `SCALABILITY.md`. Record-level (100k patients) vs concurrency are different.

- Patients page: **unbounded `select`** (no pagination).
- Dashboard: `select('*', count)` for counts (head:true — OK) but recent list is fine (limit 10).
- ICD search: **loads ~10MB JSON and scans it in RAM per serverless isolate**; fuzzy phase is O(n) over the full codebook.
- Medication search: multiple `ilike` queries per keystroke; Groq on cache miss; `Cache-Control: public` on results that may include inferred dosages.
- Transcription: **full WebM re-upload every 15s** (grows with recording length).
- Analyze: base64 images in JSON on the request thread; 2 retries; no job queue.
- Serverless timeout risk already documented in middleware comments.
- No connection pooling story beyond Supabase defaults.
- `indian_medicines.csv` is 30MB duplicated in git.

---

## 13. Migration risks (if we restructure carelessly)

| Risk | Why it breaks production |
|---|---|
| Moving files without updating Jest `moduleNameMapper` / `testMatch` | Silent test skip or mass fail |
| Renaming `/api/ai/*` without aliases | Wizard + smoke tests break |
| Editing old SQL migrations | Environments that already applied 001/002 diverge |
| Changing extract-history empty-array contract | Tests encode failure as `{ detected: [] }` |
| Tightening storage RLS without path migration | Existing uploads 403 |
| Requiring service-role with no fallback, without documenting ops | Medication search 500s in envs that only have anon key |
| Splitting consultation before dual-write | Notes/media orphaned |
| Introducing `features/` empty shells | Import confusion, no behavior change, review noise |

---

## 14. Environment variables

| Variable | Client-visible | Documented in `.env.local.example` | Used |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | yes |
| `SUPABASE_SERVICE_ROLE_KEY` | **must never be** | **no** | scripts + 3 server modules |
| `SARVAM_API_KEY` | no | yes | transcribe |
| `GROQ_API_KEY` | no | yes | several APIs |
| `GEMINI_API_KEY` | no | **no** | analyze-consultation |
| `NEXT_PUBLIC_DPO_NAME` | yes | yes | privacy UI |
| `NEXT_PUBLIC_DPO_EMAIL` | yes | yes | privacy UI |
| `NODE_ENV` | n/a | n/a | debug logs, LogsPanel |

---

## 15. External providers (complete)

- Supabase (Auth, Postgres, Storage)
- Sarvam AI
- Groq
- Google Generative AI
- openFDA (`api.fda.gov`) — CSP already allows it
- Vercel (inferred from `vercel.json`)

---

## 16. Functionality that must not break

Treat these as the freeze list for later phases:

- Login / signup / session cookie / middleware redirects
- Dashboard stats + recent consultations
- Patient search/list/detail
- DPDP consent capture, privacy page, data-rights (access/correction/erasure logging)
- Consultation wizard steps and ENT ear/nose history schemas
- Transcription (Sarvam translate-to-English)
- History extraction + HistoryReview editing (including Other/custom fields)
- Deterministic history note + templated consultation note
- Gemini analysis prepended into note when present
- ICD-10 search + diagnosis required to proceed
- Medication autocomplete, interaction check, comorbidity flags UI
- Consultation save, note editor, media upload/gallery
- Audit inserts for view/create/AI where implemented
- Existing 71 Jest tests (until we deliberately change failure semantics)

---

## 17. Data files (duplicate analysis)

| File | Size | SHA-256 | Role |
|---|---|---|---|
| `indian_medicines.csv` | 30.33 MB | `C9DE0182…BEC042` | **Canonical import source** (`scripts/import-medications.ts`) |
| `indian_medicine_data.csv` | 30.33 MB | **identical hash** | **Byte-for-byte duplicate** — unused |
| `icd10cm_codes_2022-2.json` | 9.8 MB | — | **Used** by `/api/icd10/search` — array of `{code, description}` |
| `icd10cm_codes_2022.json` | 6.4 MB | — | **Unused** — object map `code → description`, fewer lines; not a drop-in duplicate of `-2` |

---

## 18. Baseline quality gates (this audit)

| Check | Result |
|---|---|
| `npm test` | **71 passed / 7 suites** |
| `npx tsc --noEmit` | **pass** |
| `npm run lint` | **not configured** (Next.js interactive ESLint setup; no `.eslintrc`) |
| `npm run build` | **compile succeeds**; **prerender `/login` fails** without `NEXT_PUBLIC_SUPABASE_*` in the environment |

`npm ci` was used only to install lockfile dependencies so the baseline could be measured. No new packages were added.
