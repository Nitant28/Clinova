# API Architecture

Phase 0 documents the intended HTTP surface. **No routes are renamed in this audit.**

---

## 1. WHAT are we changing?

We will stop grouping endpoints under `/api/ai/*` and group them by **clinical domain**. AI remains an implementation detail inside feature services.

Today’s routes stay live until a compatibility window is complete.

---

## 2. WHY are we changing it?

`/api/ai/generate-note` is not AI (deterministic formatter).  
`/api/ai/comorbidity-check` is a **safety** use case that happens to call Groq.  
`/api/transcribe` is **voice**, not a generic AI kitchen.

If the folder is named AI, every new model call lands there, and product language (“the AI API”) leaks into security reviews, consent, and tests.

---

## 3. Current problem

- Domain mixed with vendor (`ai/`, Groq/Gemini inline).
- Inconsistent auth: some routes use `guardAiConsent`, others are public.
- Types exported from route files couple the UI to Next handlers.
- Middleware skips `/api/*`, so **each route is an auth boundary** — and several forgot that.
- Business logic (FDA fetch, dosage cache write, Levenshtein ICD scan) lives in handlers.

---

## 4. Alternatives considered

| Option | Why not (now) |
|---|---|
| GraphQL gateway | Extra surface; one client; no aggregating BFF need |
| Separate API service | Split deploy without split load |
| Keep `/api/ai` forever | Wrong bounded context |
| Big-bang rename | Breaks wizard + smoke tests in one PR |

**Selected:** domain routes + **temporary aliases** on old paths.

---

## 5. WHY selected?

HTTP is the app’s public contract. Incremental aliases let the wizard keep working while handlers become thin: parse → authn → authz/consent → validate → feature service → respond.

---

## 6. Tradeoffs

- Two URLs per capability during migration (must not diverge behavior).
- Slightly more routing files. Prefer re-export from the new handler rather than copy-paste.

---

## 7. Scalability

Domain routes do not add servers. They make it obvious which calls should become **jobs** (transcription, analysis, OCR) vs **sync autocomplete** (ICD, meds prefix search).

Sync stays for: medication prefix search, ICD search, consent checks.  
Async later: STT of long audio, Gemini multimodal, OCR.

---

## 8. Security

Every `/api/*` handler must:

1. Authenticate (`getUser()` JWT verification, not only `getSession()`).
2. Authorize (doctor owns patient / encounter — application check **and** RLS).
3. Consent-gate only where processing purpose requires it (STT, extraction, analysis, cross-border).
4. Validate input with runtime schemas.
5. Never use service-role for user-driven clinical writes.
6. Return explicit error states (`unavailable`, `invalid`, `failed`) — not empty clinical success.

Reference search (ICD, medication catalog) still requires **authentication** (cost + data scraping), but not `ai_processing` consent unless PHI is sent to a model.

---

## 9. Testability

Smoke tests today import route `POST` functions. After the move they should import the **same** handler module (re-exported) or call the feature service directly. Jest paths must be updated in the same PR as the file move.

---

## 10. ML/AI

The API must not say “run AI.” It says “extract history for encounter X.” The service chooses the `ClinicalExtractionProvider`. Swapping Groq for another vendor does not change the URL.

---

## Mapping (current → target)

| Current | Target domain | Notes |
|---|---|---|
| `POST /api/transcribe` | `POST /api/voice/transcribe` | Keep FormData; pass `patientId` / later `encounterId` |
| `POST /api/ai/extract-history` | `POST /api/questionnaire/extract` | Region + transcript; validated symptoms |
| `POST /api/ai/generate-note` | `POST /api/summaries/history-note` | Not an LLM |
| `POST /api/ai/analyze-consultation` | `POST /api/summaries/analyze` | Job-shaped later |
| `POST /api/ai/comorbidity-check` | `POST /api/safety/comorbidity-check` | Must not report `overall_safe: true` on failure |
| `POST /api/drug-interactions` | `POST /api/safety/drug-interactions` | Auth + validation |
| `GET /api/medications/search` | `GET /api/medications/search` | Already domain-named; add auth; **stop LLM catalog writes** |
| `GET /api/icd10/search` | `GET /api/investigations/icd10/search` or `/api/reference/icd10` | Prefer `reference` until investigations exist |
| `GET/DELETE /api/debug/logs` | stay under debug; **auth + admin + non-prod** | Never PHI in prod logs |

**Compatibility:** old paths re-export new handlers until Phase 13.

### Handler shape (target)

```
route.ts          // HTTP only
  → requireUser()
  → requirePatientAccess() / requireConsent()
  → parse(schema)
  → featureService.execute(...)
  → json(result | error)
```

No Groq URLs in `route.ts`.

### What we will not add

REST for every planned table. No `/api/ai/chat`. No public unauthenticated “demo” AI.
