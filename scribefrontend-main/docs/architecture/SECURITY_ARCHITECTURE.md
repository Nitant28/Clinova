# Security Architecture

Authentication ≠ authorization. RLS is **defense in depth**, not the only control.

---

## 1. WHAT are we changing? (target — not implemented in Phase 0)

- Verify JWTs on API routes (`getUser()`), not cookie-only `getSession()`.
- Authenticate every API except truly public (`/privacy` is a page, not an API).
- Scope storage policies to the owner prefix.
- Stop service-role in user request paths; never fall back to the anon key as if it were service-role.
- Redact PHI from logs.
- Enforce `profiles.role` when admin/reception UIs exist; until then treat unused roles as a **risk** (signup = doctor).
- Application-layer ownership checks in feature services, mirroring RLS.

---

## 2. WHY are we changing it?

The product processes health data and sends some of it across borders. DPDP work (`consents`, `audit_logs`, privacy notice) is real — but several processing paths bypass those controls, and storage/API holes can leak data **even when table RLS is correct**.

---

## 3. Current problem (audit findings)

### Authentication

- Pages: `getUser()` (good).
- Middleware + `guardAiConsent`: `getSession()` (JWT not revalidated; stolen/forged cookie risk is the usual Supabase SSR tradeoff — documented in code as timeout avoidance).
- `/api/*` excluded from middleware → unauthenticated handlers exist.

### Authorization

- Model is **solo doctor owns rows**. No hospital tenancy.
- `profiles.role` is unused; trigger creates a doctor for every signup.
- Open registration on `/login`.

### APIs without auth (as of audit)

- `POST /api/drug-interactions` — sends meds + age to Groq
- `POST /api/ai/comorbidity-check` — comorbidities + prescription; **service-role DB**
- `GET /api/medications/search` — catalog; **service-role writes**
- `GET /api/icd10/search` — local JSON (cost/CPU DoS)
- `POST /api/ai/generate-note` — no PHI required but still a forgeable clinical formatter
- `GET/DELETE /api/debug/logs` — gated by `NODE_ENV !== 'production'` only

### Consent gaps

Gated: transcribe, extract-history, analyze-consultation.  
Ungated: comorbidity, drug-interactions, meds search (may still send names to Groq).

### RLS / storage

- Table RLS for patients/consultations/media **metadata** is doctor-scoped.
- `storage.objects` policies: `auth.role() = 'authenticated'` for the whole bucket → **any logged-in user can read/write/delete any object**.
- `data_breach_incidents`: any authenticated user select/update.

### Secrets

- Anon key is public by design (OK).
- `SUPABASE_SERVICE_ROLE_KEY ?? NEXT_PUBLIC_SUPABASE_ANON_KEY` in API routes and scripts: if service-role is missing, code continues with a key that **cannot** bypass RLS — or worse, if someone mistakenly inlines service-role into a `NEXT_PUBLIC_` var, it ships to the browser. The fallback **hides misconfiguration**.
- Service-role is not in `.env.local.example` (good that it isn’t public; bad that ops don’t know it’s required for import).

### Logging / PHI

- `lib/debug-logger.ts` stores prompts, transcripts, FDA payloads, comorbidity bodies.
- `LogsPanel` in development fetches `/api/debug/logs` with no session check.
- `logAudit` swallows errors (availability over evidence).

### LLM safety

- Medication search **persists** Groq dosages into the shared catalog.
- Comorbidity **reports safe** when the checker throws.
- Extract-history **reports no symptoms** when Groq fails.

### Transport / browser

- HSTS, frame deny, nosniff, referrer, permissions-policy (mic self) — good.
- CSP: `'unsafe-inline'` + `'unsafe-eval'` (Next 14 reality; tighten later).
- `connect-src` includes US AI hosts (matches cross-border consent).

### Supply chain

- npm audit note: **Next 14.2.5 has a published security advisory**; upgrade is a hardening task, not an architecture rewrite.

---

## 4. Alternatives considered

| Approach | Notes |
|---|---|
| RLS-only | Insufficient for storage, APIs, and service-role |
| Custom auth | Duplicate Supabase; no |
| API gateway / WAF first | Ops complexity; fix app auth first |
| Disable signup | Product decision; document as recommended for production |

**Selected:** layered controls — verified session at HTTP edge, domain authz in services, RLS in Postgres, storage path policies, consent as a **purpose** check, audit as best-effort-but-alertable.

---

## 5. WHY selected?

Healthcare apps fail when they pick one layer. RLS does not run on Groq. Consent does not run if the route never calls the guard. Service-role bypasses RLS entirely — so it must not be on the interactive request path.

---

## 6. Tradeoffs

- `getUser()` on every API adds a network hop (the reason middleware avoided it). Mitigate: only API routes, not static assets; consider shorter timeout configs rather than skipping verify.
- Stricter storage policies can break old objects if paths don’t include `doctorId` — MediaUpload already uses `{doctorId}/{consultationId}/...`; policies can match `auth.uid()` as first folder.
- Requiring auth on ICD/meds search blocks hypothetical public kiosk until kiosk has its own constrained credentials.

---

## 7. Scalability

Authn/authz checks are cheap vs LLM. Pagination and indexes matter more at 100k patients. Do not cache PHI in CDNs (`Cache-Control: public` on medication search is questionable if responses include inferred clinical dosages).

---

## 8. Security (target controls)

| Layer | Rule |
|---|---|
| Browser | Anon key only; no service-role |
| Middleware | Session for pages; APIs self-protect |
| API | `getUser()` + ownership + purpose consent |
| Features | No global mutable PHI stores |
| Postgres | RLS on every new table; no `authenticated` blanket |
| Storage | Prefix = `auth.uid()` |
| Workers/scripts | Service-role **only** here; fail if missing |
| Logs | Structured, request id, redacted |
| AI | Untrusted input pipeline |

**Do not log:** raw notes, transcripts, documents, prompts/responses with PHI, full names+diagnosis together unless a **documented** audit requirement exists (`audit_logs.metadata` should stay coarse: route name, provider, counts).

---

## 9. Testability

Add `tests/security/` in a later phase:

- unauthenticated request → 401 on each API
- doctor B cannot read doctor A’s patient (RLS + service)
- storage object outside prefix denied
- consent withdrawn → transcribe/extract/analyze 403
- comorbidity failure → not `overall_safe: true`

Today **zero** security tests exist.

---

## 10. ML/AI

Cross-border disclosure in `PrivacyNotice` must stay in sync with actual providers. Adding a new US/EU vendor is a **consent notice version bump** (`NOTICE_VERSION`), not just a new adapter.

Prompt injection: treat uploaded images and transcripts as untrusted; never concatenate model Markdown into executable context without sanitizing for the next model call.

---

## Role boundaries (future)

| Role | Intended access |
|---|---|
| doctor | Own patients/encounters |
| reception | Demographics/scheduling only — **not implemented** |
| admin | Facility config, breach register — **not implemented**; today any user can update breach rows |

Until RBAC is real, production should **restrict signup** (invite-only) so the default doctor role is not an open endpoint.

---

## DPDP mapping (existing vs gap)

| Control | Existing | Gap |
|---|---|---|
| Notice | PrivacyNotice, `/privacy` | — |
| Consent | purposes + wizard | not on all AI routes |
| Access/correction/erasure | PatientDataRights | list pages still show erased patients |
| Audit | `audit_logs` | incomplete coverage; silent fail |
| Breach register | table + runbook | overly open RLS |
| Cross-border | purpose `cross_border_ai` | Groq still used from ungated routes |
