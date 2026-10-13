# DATABASE ARCHITECTURE AUDIT — Prisma vs Direct Supabase

**Status:** Decision recorded. **No schema, RLS, auth, or application behavior was changed in this task.**  
**Date:** 2026-09-11  
**Risk class:** High (data access, RLS, migrations) — inspect-only.

**Question answered:** What database access architecture gives MediKiosk the safest, most maintainable path from this codebase toward **≥ 100,000 patient records** (stored rows — not concurrent users, not RPS, not AI jobs)?

---

## CURRENT

### 1. Current architecture

MediKiosk uses **Supabase as a platform**, not as “just a database.” PostgreSQL is the store. Supabase also provides Auth, Storage, PostgREST (HTTP SQL), and RLS.

**CURRENT access path (real production path, when env is configured):**

```
Browser Client Component  ──anon key + user JWT──►  PostgREST  ──RLS──►  PostgreSQL
     (ConsultationWizard, NoteEditor, MediaUpload, ProfileForm, PatientDataRights)

Next.js Server Component / Route  ──anon key + cookies──►  PostgREST  ──RLS──►  PostgreSQL
     (dashboard, patients list/detail, consultation detail, layout)

Next.js API / scripts  ──SERVICE ROLE or anon fallback──►  PostgREST  ──bypasses RLS──►  PostgreSQL
     (medications/search, comorbidity-check, drug-class.ts, import-medications.ts)
```

There is **no repository layer**. There is **no Prisma**. `package.json` has no `prisma` dependency.

`src/lib/db/` today is only client factories:

- `src/lib/db/supabase/server.ts` — cookie-bound server client (`@supabase/ssr`)
- `src/lib/db/supabase/client.ts` — browser client
- `src/lib/db/supabase/preview.ts` — **local in-memory fake** when env is missing (UI preview; not production)

**CURRENT problem vs target:**

```
UI / Route files
      ↓  (direct .from() calls)
Supabase client
      ↓
PostgreSQL
```

**Target (either Prisma or not):**

```
Next.js Route / UI
      ↓
Feature Service
      ↓
Repository / Data Access
      ↓
(one) database adapter
      ↓
PostgreSQL
```

The repository boundary is the important architectural move. The Prisma decision is which adapter sits under that boundary.

---

### 2. Current schema

**In git, numbered migrations (`supabase/migrations/`):**

| Table | Role | PK | FKs |
|---|---|---|---|
| `profiles` | App user, 1:1 `auth.users` | `id` → `auth.users(id)` | — |
| `patients` | Person owned by one doctor | `uuid` | `doctor_id` → `profiles` |
| `consultations` | Visit / Encounter v0 | `uuid` | `patient_id` → `patients`, `doctor_id` → `profiles` |
| `consultation_media` | Image/video metadata | `uuid` | `consultation_id` → `consultations` |
| `consents` | Purpose-scoped consent | `uuid` | `patient_id`, `doctor_id` |
| `audit_logs` | Append-only access log | `uuid` | `actor_id`, `patient_id` (nullable) |
| `data_requests` | DPDP access/correction/erasure | `uuid` | `patient_id`, `doctor_id` |
| `data_breach_incidents` | Breach register | `uuid` | `created_by` |

**Patient columns from 002:** `date_of_birth`, `abha_number`, `abha_address`, `erased_at`, `erasure_reason`.  
**Profile:** `role` (`doctor` \| `admin` \| `reception`) — **not enforced in application code**.

**Schema drift (code/scripts assume tables/columns not in 001/002):**

| Object | Evidence | In numbered migrations? |
|---|---|---|
| `medications` | `scripts/data/import-medications.ts`, `/api/medications/search` | **No** |
| `consultations.current_medications` | `src/types/database.ts`, wizard insert | **No** (001 has no such column) |
| `drug_disease_rules` | `scripts/database/create-comorbidity-tables.sql` | **No** |
| `drug_class_cache` | same SQL + `drug-class.ts` | **No** |

**Indexes in git:** `consents(patient_id, purpose, status)`, `audit_logs(patient_id, created_at)`, `audit_logs(actor_id, created_at)`, and (if script applied) lower() indexes on drug tables. **No** `patients(doctor_id, created_at)` or `consultations(doctor_id, consultation_date)` in migrations.

**No `.rpc(` usage** in application TypeScript. No Postgres functions besides `handle_new_user` and `touch_updated_at`.

---

### 3. Current relationship model

```
auth.users 1──1 profiles
                 │
                 │ doctor_id
                 ▼
              patients 1──* consultations 1──* consultation_media
                 │              │
                 │              └── doctor_id also on consultations (denormalized owner)
                 ├──* consents
                 ├──* data_requests
                 └──  audit_logs.patient_id (nullable)
```

**Patient vs Encounter (CURRENT naming):**

- **Patient** = `patients` row (persistent person). Correct conceptually.
- **Encounter** = `consultations` row. One visit. Diagnosis + **blob** `note_text`. Structured answers, meds-as-rows, alerts live in React state or inside the note string — **not child tables**.

`doctor_id` on both patient and consultation is denormalization for RLS (`auth.uid() = doctor_id`) so policies do not always join.

---

### 4. Current RLS model

**Enabled** on: profiles, patients, consultations, consultation_media, consents, audit_logs, data_requests, data_breach_incidents, and (if applied) drug tables.

**Pattern:** `auth.uid() = doctor_id` (or `id` for profiles). Media uses `EXISTS` onto consultations.

**Append-only audit:** no UPDATE/DELETE policies on `audit_logs`.

**Storage (`storage.objects`, bucket `consultation-media`):** any `auth.role() = 'authenticated'` user may select/insert/delete. **Not path-scoped to `doctor_id`.** Table RLS on `consultation_media` is stricter than object storage.

**Breach table:** any authenticated user can SELECT and UPDATE.

**Service role:** bypasses RLS entirely. Used on request path for medication catalog (and writes Groq dosages back).

---

### 5. Current database access patterns

| Location | SERVER or BROWSER | Client | Operations |
|---|---|---|---|
| `(doctor)/dashboard/page.tsx` | SERVER | cookie SSR | counts (`select *` + `head: true`), recent consultations join `patients(...)` |
| `(doctor)/patients/page.tsx` | SERVER | cookie SSR | list columns; **no limit** (unbounded) |
| `(doctor)/patients/[id]/page.tsx` | SERVER | cookie SSR | `select *` patient, consultations, media; signed URLs |
| `(doctor)/consultations/[id]/page.tsx` | SERVER | cookie SSR | encounter + nested patient + media |
| `(doctor)/consultations/new/page.tsx` | SERVER | cookie SSR | load profile + optional prefill patient |
| `(doctor)/layout.tsx`, `settings` | SERVER | cookie SSR | profile |
| `ConsultationWizard.tsx` | **BROWSER** | anon+JWT | search/insert patients, insert consultations, consent, audit |
| `NoteEditor.tsx` | **BROWSER** | anon+JWT | update `note_text`/`status` |
| `MediaUpload.tsx` | **BROWSER** | anon+JWT | Storage upload + insert `consultation_media` |
| `PatientDataRights.tsx` | **BROWSER** | anon+JWT | export `select *`, erasure update, `data_requests` |
| `ProfileForm.tsx` | **BROWSER** | anon+JWT | update profile name |
| `consent.ts` / `audit.ts` | both (caller-supplied client) | inherited | insert consents / audit_logs |
| `api-consent-guard.ts` | SERVER | cookie | `hasActiveConsent` via `consents` |
| `/api/medications/search` | SERVER | **service role** | search + **update** default dosage from LLM |
| `/api/safety/comorbidity-check` | SERVER | **service role** | read `medications` |
| `drug-class.ts` | SERVER | **service role** | `medications`, `drug_class_cache` (unused by live routes) |
| `scripts/data/*` | trusted script | **service role** (anon fallback) | bulk insert |

**No transactions.** Wizard: insert patient → insert consents → later insert consultation as **separate round trips**. Partial failure can leave a patient without a visit.

**Types:** hand-written `src/types/database.ts` (not `supabase gen types`). `Database` helper is unused by `createServerClient<Database>()`.

**Tests:** **zero** tests hit a real database. Integration tests mock `guardAiConsent` with a fake `from().insert()`.

---

### 6. Current security risks (data-access relevant)

| Risk | Severity | Note |
|---|---|---|
| Local **auth bypass** in `middleware.ts` (login skipped) | **Critical in any shared deploy** | Preview-only; must not ship |
| Service role on HTTP routes + anon **fallback** | High | Misconfig looks like it “works”; or bypasses RLS |
| LLM → `medications` UPDATE | High | Untrusted output written to shared catalog |
| Storage policies weaker than table RLS | High | Any logged-in user can read/write bucket objects |
| Browser owns clinical writes | Medium | RLS is the real gate; XSS = DB as that doctor |
| `SELECT *` on patient/consultation including `note_text` | Medium | Extra PHI in browser for data-rights export |
| Patients list unbounded | Medium | Also a scale issue |
| `erased_at` not filtered on patients list | Medium | Soft-delete incomplete |
| `profiles.role` unused | Medium | Open signup historically created doctors |
| Breach RLS too open | Medium | Any authenticated updater |
| Audit insert swallows errors | Low–Medium | Evidence can vanish silently |
| Preview in-memory DB | N/A locally | Must never be confused with Postgres |

---

### 7. Current scalability risks (100k **records**)

These are **row-count** problems, not “100k concurrent users” and not “100k AI jobs.”

- Patients page: unbounded `select` for one doctor (bad at 10k patients for that doctor; 100k total may still be fine if per-doctor cardinality is small).
- `ilike '%q%'` on `full_name` without documented `pg_trgm` index.
- Dashboard counts are OK (`head: true`) until they are not — then materialized counts.
- Missing composite indexes on `(doctor_id, created_at)` / `(doctor_id, consultation_date)`.
- ICD search is **not** a Postgres problem today (JSON in process). Medication catalog size is the large table — already isolated, but service-role + Groq on cache miss is **cost/latency**, not row scans of patients.
- Connection pooling: browser and Next serverless both talk **PostgREST/HTTP**, not a raw PG pool per Next instance. That is a **Supabase advantage**. Prisma would open **direct Postgres connections** unless we add a pooler (Supabase PgBouncer / Prisma Accelerate) and still would not use RLS the same way.

**AI jobs** scale with consultations/day, not patient table size. Wrong tool: adding Prisma will not reduce Groq calls.

---

### 8. What is already good

- UUID PKs, FKs, check constraints on gender/status/consent purpose.
- RLS enabled on clinical tables; ownership model is explicit.
- Audit table designed append-only.
- Media **metadata** in Postgres, bytes in object storage (right split).
- Cookie SSR client exists (`@supabase/ssr`) — a correct Next.js pattern.
- Consent helper is already a small **service** (`features/consent/services/consent.ts`) that takes a `SupabaseClient` — closest thing to a repository.
- Numbered SQL migrations exist (even if incomplete vs live).

---

### 9. What must change (later — not this task)

1. Restore real authentication before any non-local deploy.
2. Introduce a **repository / data-access layer** so UI does not call `.from()` for every new table.
3. Move **clinical mutations** toward the **server** (feature services) so authorization, consent, and transactions can be explicit — RLS remains defense in depth.
4. Reconcile schema drift with a **forward** Supabase migration (introspect live DB first).
5. Pagination + indexes before 100k-row pain.
6. Tighten storage policies; stop service-role on user-driven catalog **writes** from LLM.
7. Filter `erased_at`; stop treating consultation as the only clinical document forever (child tables when features need them).

**Prisma is not required to do any of the above.**

---

## OPTIONS

### Option A — Direct Supabase (recommended adapter)

```
Feature Service → Repository → Supabase server client (user JWT or cookie) → PostgREST → PostgreSQL
Scripts / catalog jobs → service-role client (trusted, no LLM writes) → PostgreSQL
```

**What it solves here**

- One platform for Auth + RLS + Storage + SQL migrations we already have.
- Browser mutations already depend on RLS; keeping PostgREST keeps that model honest.
- HTTP access from Vercel/serverless matches current deploy (`vercel.json`).
- Types can be generated with `supabase gen types` without a second toolchain.

**What it does not solve**

- Scattered `.from()` calls — that is a **layering** problem.
- Multi-statement transactions in the wizard — needs a **Postgres function / single RPC** or server-side sequential writes with compensating actions, not an ORM brand.
- Query builder ergonomics vs Prisma’s API — real, but our queries are CRUD.

**Complexity of queries today:** filters, `ilike`, nested `patients(...)`, counts. PostgREST handles these. We are not writing recursive CTEs in the app.

---

### Option B — Prisma as the clinical data path

```
Feature Service → Repository → Prisma Client → PostgreSQL (direct)
```

**What Prisma would improve (in general)**

- Nested writes / `$transaction` for patient+consent+encounter in one atomic unit **if** all writes move to the server.
- Generated client matching `schema.prisma`.
- Some teams prefer Prisma’s TypeScript API over PostgREST builders.

**What Prisma would NOT solve here**

- Authorization: Prisma does not implement `auth.uid()`. RLS is **not** applied unless the connection is the `authenticated` role **and** JWT claims are set (`request.jwt.claim.sub`). The common `DATABASE_URL` is the **postgres/service** role → **RLS bypass**.
- Auth, Storage, signed URLs — still Supabase.
- 100k-row pagination — still `LIMIT`/`CURSOR` + indexes, ORM or not.
- LLM validation — still application code.
- Browser uploads — still `supabase.storage`.

**How Prisma interacts with PostgreSQL:** it opens a SQL connection and sends parameterized SQL. It is an ORM/client, not a BaaS.

**How Prisma interacts with Supabase:** it talks to the **same Postgres**. It does **not** go through PostgREST. Two doors into one house.

**How RLS can be bypassed:**  
If Prisma uses the connection string from Supabase “Database settings” (privileged role), **every query ignores RLS**. Then the **only** authorization is application code. Today much authorization **is** RLS on the browser client. Switching to Prisma without moving **all** writes server-side and implementing equivalent checks would **weaken** the security model.

Workarounds (SET LOCAL jwt, using `authenticator` role, Prisma + Data API) exist and are **easy to get wrong**. That is a high-risk migration, not a default win.

**Migration ownership:** Prisma Migrate vs `supabase/migrations`. Dual history is a known operational failure mode (two sources of truth, drift, “which do we apply in CI?”).

**Generated types:** useful, but `supabase gen types typescript` already covers PostgREST.

**Transactions:** Prisma `$transaction` is convenient. Equivalent: `create function register_patient_with_consent(...)` as `security invoker` and call via `.rpc()` — keeps RLS if invoked with user JWT.

**Debugging:** Prisma logs SQL; PostgREST errors are HTTP. Both are learnable. Prisma hides SQL until you log it — worse for index teaching if overused.

**Performance / pooling:** Prisma in Next.js serverless without a pooler can exhaust connections. Supabase JS does not hold a PG connection per lambda in the same way. **For this deploy shape, Prisma is the riskier connection story** unless we add infrastructure.

**Two competing paths:** If we add Prisma “for new code” and leave wizard on `supabase.from()`, we get the hybrid we should refuse.

---

### Option C — Hybrid (reject for now)

Prisma for `medications` catalog, Supabase for PHI.  
**Rejected:** two clients, two mental models, catalog is not the hard problem. Service-role + RLS read policy is enough for a reference table.

---

## RECOMMENDATION

**CURRENT:** Direct Supabase client scattered in UI and routes.  
**PROBLEM:** No repository; mutations in the browser; schema drift; service-role misuse.  
**OPTIONS:** A Supabase-only under repositories; B Prisma under repositories; C hybrid.  
**RECOMMENDATION:** **Option A.** Commit deliberately to:

`Feature service → Repository → Supabase server client (user-scoped) → PostgreSQL`

Keep **Supabase-managed SQL migrations** as the single migration owner.

Do **not** introduce Prisma in Phase 2 implementation.

**WHY (evidence from this repo, not “ORMs are popular”):**

1. Clinical security today is **RLS + user JWT**. Prisma’s default connection **drops that**.
2. Auth and Storage are already Supabase; Prisma would be a **second** access technology for a CRUD app.
3. Queries are not ORM-shaped complexity; **indexes and pagination** are the 100k-record work.
4. Adding Prisma now creates **dual access paths** (PostgREST + Prisma) while the wizard still mutates from the browser.
5. The valuable move is the **repository boundary**, which works with either adapter. Establishing it **without** Prisma is cheaper and reversible.

**When to reopen Prisma:**  
If we have fully server-side clinical writes, a single privileged-or-carefully-RLS’d server path, connection pooling designed, and a concrete need (heavy nested graphs, multi-DB, or team-wide Prisma skill as the only way they’ll write safe SQL). Not now.

---

## RISKS

| If we follow A | If we chose B now |
|---|---|
| Must still stop putting `.from()` in every component | RLS bypass if DATABASE_URL is privileged |
| Must still add indexes/pagination | Dual migrations |
| PostgREST nested selects can get awkward later | Serverless connection storms |
| Transactions via RPC need SQL skill | Wizard still on supabase.js unless rewritten in one shot |

**Migration risk of Prisma (if ever):** introspect live DB, freeze writes, generate schema, cut over repositories one feature at a time, never edit 001/002 destructively. **Not this task.**

---

## Implementation phases (future — do not execute here)

| Phase | Work | Prisma? |
|---|---|---|
| 2a | Restore auth for non-preview; document preview flag | No |
| 2b | Forward migration: introspect live DB, add missing tables/columns/indexes to git | No |
| 2c | `patients` repository used by server pages (list/get, pagination) | No |
| 2d | Encounter repository; wizard save via API route + service | No |
| 2e | Server-side transaction for patient+consent (RPC or sequential with explicit failure states) | No |
| 2f | Storage path policies; remove LLM catalog writes | No |
| 3+ | Patient → encounter child tables when features need them | No |

---

## Teaching: concepts with MediKiosk examples

### PostgreSQL vs Supabase

**PostgreSQL** is the database engine: tables, indexes, transactions, RLS as **SQL policies**.

**Supabase** is a product **around** Postgres: hosted PG, Auth (`auth.users`), Storage, PostgREST so `supabase.from('patients')` is an HTTP request, dashboard SQL editor.

Example: `001_initial_schema.sql` is **Postgres**. `createBrowserClient` is **Supabase**. Both end at the same `patients` table.

### Supabase vs Prisma

Not the same category.

- Supabase client: HTTP to PostgREST; JWT in `Authorization`; **RLS uses `auth.uid()`**.
- Prisma: SQL over a TCP connection; **no JWT unless you add it**.

Example: `NoteEditor` updates a note in the **browser**. That only stays safe because RLS requires `auth.uid() = doctor_id`. Prisma in that component would require exposing a database password to the browser — **unacceptable**. Prisma would force that write onto the **server**. That can be good, but it is a **rewrite of the security model**, not a drop-in.

### ORM vs database client

An **ORM** maps tables to objects and often generates SQL (Prisma). A **database client** sends queries you shape (Supabase JS, `pg`).

MediKiosk’s `from('patients').eq('doctor_id', id).limit(50)` is a client. We do not need object graphs of Patient with nested Encounters with nested Answers **yet** — those tables do not exist.

### RLS

Row Level Security: Postgres rewrites queries with `USING` / `WITH CHECK` expressions.

Example: doctor A cannot `select` doctor B’s patients even if the app forgets `.eq('doctor_id')` — **if** the request runs as `authenticated` with A’s JWT. Service role in `/api/medications/search` **skips** that. That is why service role on a user-facing route is a different animal than the wizard’s client.

### Migrations

A migration is a **versioned SQL change**. `001` then `002` is the history. **Do not edit 001 after it has been applied in any environment.** Drift (`medications` missing from git) means a new environment cannot reproduce production. Prisma Migrate would be a **second** history unless we abandoned Supabase SQL — we should not.

### Transactions

A transaction: all succeed or all roll back.

CURRENT wizard: patient insert can succeed and consent insert can fail (`Failed to record consent`) — **orphan patient**. Prisma `$transaction` would help **only after** both writes run in one server process. A Postgres function `BEGIN … INSERT patient; INSERT consents; COMMIT` called with the user JWT does the same **without** Prisma.

### Indexes

An index is extra storage that makes lookups fast.

CURRENT: listing a doctor’s patients ordered by `created_at` without `(doctor_id, created_at DESC)` may seq-scan that doctor’s rows (or worse). At 100k **total** patients and 500 per doctor, it may still be fine. At 50k per doctor, it will not. **Measure** with `EXPLAIN` on real data; do not add 20 indexes today.

### Connection pooling

Postgres has a finite `max_connections`. Many Next.js lambdas × Prisma = too many connections. PostgREST is a **pool of servers** in front of PG. That is why Option A fits Vercel better **today**.

### Repository / data-access pattern

A repository is a module whose **public functions** are domain operations (`listPatientsForDoctor`, `createEncounter`), hiding `.from('patients')`.

Example closest today: `recordConsent()` in `features/consent/services/consent.ts`. Callers should not copy-paste four `insert` shapes.

If the UI calls repositories (via a Route Handler), swapping Supabase for Prisma later is **one folder**, not 15 components.

### Why the app must not depend on the database implementation

`ConsultationWizard` should not know table names if we can help it. Table rename `consultations` → `encounters` should not be a 1,500-line UI diff. That is the point of the repository, **independent of Prisma**.

---

## TypeScript vs runtime (core MediKiosk rule)

`Patient` in `src/types/database.ts` is a **compile-time claim**. It is erased in JavaScript.

It does **not** protect against:

- Groq JSON with `symptom_id: "invented"`
- A DB row missing `current_medications` because 001 never added it
- PostgREST returning an error object you treated as data

LLM path remains:

```
LLM → parse JSON → runtime schema → domain schema → normalize → rules → human verify → DB
```

Prisma’s generated types would not replace that pipeline.

---

## NEXT IMPLEMENTATION STEP (after you approve)

Do **not** add Prisma.

**2a (product/security):** Restore authentication for any environment that is not explicit local preview. Keep preview behind a named flag if you still need UI without keys.

**2b (schema truth):** Introspect the live Supabase project; add `003_…sql` for missing objects; do not rewrite 001/002.

**2c (boundary):** Add `features/patients/repositories/patient-repository.ts` used by the **server** patients list (pagination). Leave the wizard on the client until 2d.

That is the smallest step that makes the recommended architecture real.

---

## Unresolved questions (need live environment / product)

1. What is actually applied on the hosted Supabase project vs git? (`medications` columns?)
2. Is local auth bypass intended only until `.env.local` exists?
3. Per-doctor expected patient count at “100k total records”?
4. Will kiosk users authenticate as patients (new RLS model) or only doctors?

---

## Decision record (compact)

- **CONTEXT:** Need a data-access architecture before feature explosion; Prisma was proposed as a default “production” ORM.
- **DECISION:** Direct Supabase under a future repository layer; Supabase SQL migrations remain source of truth.
- **ALTERNATIVES:** Prisma-primary; hybrid catalog Prisma.
- **RATIONALE:** RLS + Auth + Storage already on Supabase; Prisma’s usual connection bypasses RLS; queries are simple; dual paths would be worse.
- **TRADEOFFS:** We live with PostgREST ergonomics; we must add repositories and server-side writes ourselves.
- **CONSEQUENCES:** No `prisma` package in this phase; revisit only after server-side write path exists.
