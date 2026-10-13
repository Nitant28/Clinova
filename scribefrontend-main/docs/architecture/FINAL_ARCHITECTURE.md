# Final MediKiosk architecture (frozen)

**Status:** Accepted  
**Date:** 2026-09-13  
**Supersedes:** `TARGET_ARCHITECTURE.md` as the canonical target. Keep older architecture files as history.

This document is the production-oriented architecture for MediKiosk. It is intentionally a **modular monolith**: one Next.js application, one PostgreSQL database (via Supabase), clear internal modules, background workers only when work is asynchronous. No Prisma, Redis, Kafka, microservices, or Kubernetes until measured need exists.

---

## 1. Frozen decisions

| Decision | Choice |
|---|---|
| Application shape | Modular monolith (Next.js App Router) |
| Database | PostgreSQL on Supabase |
| Data access | Feature service → **repository** → **Supabase user-scoped client** → PostgreSQL |
| ORM | **Do not introduce Prisma now** (ADR-001) |
| Auth / storage / RLS | Remain on Supabase platform |
| AI / STT models | **Provider interfaces only.** Final model chosen in Phase 12 after the product works and is measured |
| Voice v1 | **Batch recording** (record locally → stop → upload once → transcribe once). Not repeated full-buffer upload. Not fake streaming |
| Clinical AI | STT never writes diagnoses. LLM output is untrusted. Human review before clinical finalization |
| Empty vs failed | Explicit processing statuses. Failure must not look like `{ detected: [] }` success |

---

## 2. System shape

```
MediKiosk (one Next.js app)
│
├── Frontend
│   ├── Patient kiosk UI     (future: src/app/(patient) — do not add empty shells)
│   ├── Doctor dashboard     (current: src/app/(doctor))
│   └── Admin UI             (future: src/app/(admin))
│
├── Application / API layer
│   ├── Authentication
│   ├── Authorization
│   ├── Request validation
│   └── Response formatting
│
├── Domain feature layer     (src/features/*)
│   ├── auth, patients, encounters, consent
│   ├── questionnaire, conversation
│   ├── voice, documents, medications, investigations
│   ├── safety, summaries, integrations
│
├── Infrastructure           (src/lib/*)
│   ├── Supabase clients, config, security, logging, validation, utils
│
└── Background processing    (later, when async is required)
    ├── Audio processing, STT jobs, OCR, AI extraction, integration delivery
```

**Core request flow (target):**

```
UI
 ↓
API route
 ↓
Authentication
 ↓
Authorization
 ↓
Runtime validation
 ↓
Feature service
 ↓
Repository / provider
 ↓
Database or external service
```

**CURRENT (honest):** many clinical writes still happen in browser components via `supabase.from()`, and `ConsultationWizard` still orchestrates recording, STT, extraction, safety, and notes. The freeze describes the **direction**. Phases migrate toward it without a rewrite.

---

## 3. Folder structure (target)

Features own business behavior. `src/lib` is shared infrastructure only.

```
src/
├── app/
│   ├── (public)/
│   ├── (auth)/
│   ├── (patient)/          # when kiosk exists
│   ├── (doctor)/
│   ├── (admin)/            # when admin exists
│   └── api/
├── features/
│   ├── auth/
│   ├── patients/           # components, server/{service,repository,permissions}, schemas, types
│   ├── encounters/
│   ├── consent/
│   ├── questionnaire/      # history extraction (text → structured answers)
│   ├── conversation/       # dialogue / question flow (not STT)
│   ├── voice/              # recorder, recording, STT providers — not extraction
│   ├── documents/          # upload + OCR providers
│   ├── medications/
│   ├── investigations/
│   ├── safety/
│   ├── summaries/
│   └── integrations/
├── lib/
│   ├── config/
│   ├── db/supabase/
│   ├── security/
│   ├── logging/
│   ├── validation/
│   └── utils/
└── types/
    └── database.ts
```

Empty feature folders are **not** created in advance. `conversation/`, `(patient)`, and `(admin)` appear when that work starts.

---

## 4. AI module boundaries (non-negotiable)

```
voice/            Speech-to-text          Audio → Text
conversation/     Dialogue engine         Question flow and state
questionnaire/    History extraction      Text → Structured answers
safety/           Safety rules            Structured data → Flags
summaries/        Clinical summary        Verified data → Draft note
documents/        OCR / document extract  File → Text → structured entities
```

Do **not** create `ai-manager.ts` that records, transcribes, extracts, checks drugs, writes patients, and generates notes.

Pipeline for any LLM:

```
LLM output → JSON parse → runtime schema → domain validation → normalize
  → safety/business rules → human verification → database
```

A TypeScript type is a compile-time claim. It does not prove runtime data.

---

## 5. Scalability (do not confuse numbers)

| Metric | Meaning | Typical tools |
|---|---|---|
| 100,000 stored patient records | Rows on disk | Indexes, pagination, query shape |
| 100,000 concurrent users | Simultaneous sessions | App instances, pooling, rate limits |
| 100,000 requests | Throughput | Caching (if measured), stateless APIs |
| 100,000 AI jobs | Transcription/OCR/LLM volume | Queues, workers, provider quotas, cost |

We do not claim “production scale” because a table can hold 100k rows. Phase 11 measures: concurrent users, RPS, connections, p95 latency, STT/OCR throughput, queue depth, storage, failure rate, cost per encounter.

Optimize **after** a complete working workflow (Phase 12). First: correctness, then measurement, then infrastructure.

---

## 6. What we will not add yet

Prisma, Redis, Kafka, extra microservices, Kubernetes, a second database, or a hardcoded “final” STT/LLM vendor in domain services.

**When to reopen:** repository layer exists; production metrics show a specific bottleneck; a second STT/LLM implementation is required for tests or failover.

---

## 7. Related documents

- Data access: `DATABASE_ARCHITECTURE_AUDIT.md`, `decisions/ADR-001-direct-supabase-not-prisma.md`
- Voice: `VOICE_AND_STT_ARCHITECTURE.md`
- Phases: `docs/phases/`
- Security / data model: existing `SECURITY_ARCHITECTURE.md`, `TARGET_DATA_MODEL.md`
