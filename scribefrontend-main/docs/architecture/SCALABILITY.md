# Scalability

**Claim we will not make:** “supports 100k concurrent users.”

**Claim we will design for:** at least **100,000 patient records** per deployment, with honest separation of load types.

---

## 1. WHAT are we changing? (design, not infra)

Prepare the monolith for large **data volume** with pagination, indexes, selective queries, object storage, and job status — without Kafka, Kubernetes, or extra microservices.

---

## 2. WHY are we changing it?

A kiosk/clinic platform that lists every patient in one RSC query will work at 50 rows and fail at 100k. ICD search already loads ~10MB JSON into each serverless isolate. Transcription already re-uploads a growing WebM blob every 15 seconds.

---

## 3. Current problem vs load type

| Load type | Today | Risk at 100k **records** |
|---|---|---|
| Total patients | Unbounded `/patients` select | High — table scan + huge HTML |
| Concurrent sessions | Unknown; one-doctor MVP | Not designed; don’t claim |
| Requests/sec | ICD/meds on each keystroke | ICD O(n) RAM scan; meds multiple `ilike` |
| DB connections | Supabase pooler (hosted) | Serverless + service-role clients per request |
| Background jobs | None — everything sync | Gemini/STT timeouts |
| Document volume | Images in Storage (good) | Audio discarded; no OCR queue |
| LLM | Per wizard event | Cost/latency, not row count |

Dashboard counts use `head: true` (acceptable). Patient **list does not paginate**. Patient search is `ilike '%q%'` with no documented index.

---

## 4. Alternatives considered

| Approach | Why not now |
|---|---|
| Shard Postgres | No evidence of write bottleneck |
| Redis cache for everything | PHI cache = new breach surface |
| Elasticsearch for patients | Ops cost; Postgres `pg_trgm` later if search requires it |
| Always-on worker fleet | No job volume yet |
| Edge caching of clinical APIs | PHI / dosage leakage (`public, max-age=3600` on meds search) |

**Selected:** boring scale — indexes, cursor pagination, isolate heavy work, keep one app.

---

## 5. WHY selected?

100k **rows** is a Postgres-and-query-shape problem. 100k **concurrent users** would be a different architecture and is unsupported. Designing for the former with the latter’s tools is how projects get Kafka without a queue.

---

## 6. Tradeoffs

- Cursor pagination is more code than `limit/offset`; offset is OK until deep pages hurt.
- Moving ICD to Postgres or a prefix index costs a migration; keeping JSON is simpler until CPU shows up in traces.
- Async jobs add status UI work; necessary before OCR/long analysis, overkill for ICD search.

---

## 7. Scalability tactics (ordered)

**Do first (when coding resumes, not Phase 0):**

1. Paginate `/patients` (`created_at, id` cursor or limit 50 + `offset` with cap).
2. Add indexes: `patients(doctor_id, created_at desc)`, `consultations(doctor_id, consultation_date desc)`, medications brand/generic (after schema reconcile).
3. Never `select *` on list pages (patients list already selects columns; wizard search still `select('*')`).
4. Filter `erased_at is null` on lists (correctness + smaller scans).
5. Stop Groq on medication keystroke; dosage is not an autocomplete concern.
6. Transcription: send incremental audio or store blob once — don’t quadratic-upload.

**Do when measured:**

7. ICD: prefix index in DB or precomputed trigram; don’t fuzzy-scan 70k+ codes on every isolate cold start forever.
8. Job table + worker modules for STT/analysis/OCR with idempotent `job_id`.
9. Supabase pooler for any long-running worker.
10. Materialized counts for dashboard if `count` gets expensive (later).

**Do not:**

- CDN-cache PHI.
- `SELECT *` “for convenience” on encounters with joined notes.
- Claim concurrent-user numbers from this repo.

---

## 8. Security interaction

Scale work must not weaken RLS (e.g. service-role “just for faster search”). Catalog search can use a **read-only** authenticated policy on `medications` (already conceptually public-to-staff) instead of service-role.

Connection pooling in workers still uses secrets only on the server.

---

## 9. Testability

`tests/performance/` later: query plans on synthetic 100k patients, ICD search p95, no live PHI. Not in Phase 0.

---

## 10. ML/AI

LLM cost scales with **consultations per day**, not patient table size. Batch/async analysis; cache **non-PHI** artifacts (drug class for a generic name) with explicit TTLs; never cache transcripts.

`drug_class_cache` is the right *idea* for avoiding repeat FDA calls; it is unused. Prefer that over calling Groq.

---

## Intended worker architecture (document only)

```
API receives request
  → write job row status=PENDING (encounter_id, type, idempotency_key)
  → invoke worker (same Node process, or later a queue)

worker:
  PROCESSING → provider call → validate → COMPLETED | FAILED | RETRYING
```

Start with **database-backed jobs** + `fetch` to existing providers. Promote to a hosted queue only if job latency or retries demand it.

Operations that should become jobs:

- OCR / document processing
- Long Gemini analysis
- Full-visit transcription
- External integrations (ABDM)

Operations that should stay sync:

- Auth
- Patient search (paginated)
- ICD/meds prefix search (no LLM)
- Consent + audit writes

---

## Environment / build scale notes

- Production `next build` prerenders `/login`, which currently **constructs a Supabase client at build time** and fails without env vars. Fix in a later infra pass (lazy client or `dynamic = 'force-dynamic'`), not by baking secrets into CI casually.
- Duplicate 30MB CSVs in git inflate clones; keep one file under `data/medications/` after approval.
- ICD JSON in the serverless bundle increases cold-start size.
