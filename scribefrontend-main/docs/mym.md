# MediKiosk / ENT Scribe — interview walkthrough

Use this as a speaking script, not a dump of every file. Aim for: **problem → product loop → architecture choices → safety/privacy → honest gaps → next work**.

---

## 1. One-minute pitch

I am building **MediKiosk (package name: ENT Scribe)**: an **ambient clinical scribe for ENT doctors**. The doctor records a consult, the system transcribes it, extracts structured ENT history, drafts a note, and flags drug/comorbidity risks. The doctor **reviews and finalizes** everything — the model never writes a diagnosis on its own.

It is a **modular monolith**: one **Next.js 14 App Router** app (UI + API) and **PostgreSQL on Supabase** (auth, RLS, storage). No microservices, Prisma, Redis, or Kafka yet. That is a deliberate choice, not a missing skill.

**Today you can demo** the doctor dashboard and consultation wizard at `http://localhost:3000` (preview mode if Supabase is not configured).

---

## 2. Problem I am solving

In an ENT clinic, the doctor talks, examines, and then spends time typing notes, picking ICD codes, and checking medicines. Ambient scribes exist, but they often:

- treat “AI” as one chat box instead of a **clinical pipeline**
- skip **consent** when audio/PHI goes to a US-hosted model
- hide **failures as empty success** (`detected: []` looking like “no symptoms”)
- fake streaming by re-uploading the whole audio blob every few seconds

I am building a **clinician-in-the-loop** tool for India (Indic languages, DPDP, later ABDM), starting with **ear/nose history**, not a general hospital OS.

**Users today:** ENT doctor.  
**Not built yet:** patient kiosk UI, admin, FHIR/ABDM live integrations.

---

## 3. What I have done so far

Grouped the way an interviewer cares about: shipped product, engineering, compliance, and local run.

### Product (working clinical loop)

Doctor UI: login (or preview), dashboard, patients, **new consultation wizard**.

Wizard steps (high level):

1. Select or create **patient**
2. Capture **DPDP consent** (documentation / AI / cross-border AI)
3. **Record** consult audio (batch: record locally → stop → upload once)
4. **STT** → transcript (Gemini; Indic `language_code`, default `hi-IN`)
5. **Extract** structured symptoms against ear/nose schemas (LLM + `validate()`)
6. Doctor **verifies** history
7. **ICD-10** search (local JSON + fuzzy match)
8. **Medications** search + **drug-interaction** and **comorbidity** checks
9. **Draft note** (deterministic formatter, not an LLM) + optional Gemini **analysis** (Markdown)
10. Save consultation; optional media upload

### Engineering

- Next.js App Router, React 18, Tailwind
- Feature folders under `src/features/*` (patients, encounters, voice, questionnaire, safety, summaries, consent, medications, investigations, documents, auth)
- API grouped toward **clinical domains** (`/api/voice`, `/api/questionnaire`, `/api/safety`, `/api/summaries`) with old `/api/ai/*` aliases
- Architecture freeze + **ADRs** (no Prisma, modular monolith, batch voice)
- Jest unit/smoke tests (LLM mocked)
- SQL migrations for core schema + DPDP tables
- Local **preview client** so the UI runs without a live Supabase project
- LLM **Groq → Gemini fallback** so extraction / interactions work with the keys we have

### Privacy / clinical safety (talk about this)

- Purpose-split **consent** + server `guardAiConsent`
- **Audit log** inserts on AI processing
- STT **does not** write diagnoses
- History extraction **schema-validates** model JSON (unknown symptom IDs dropped; categorical fields must be in the allowed list)
- Comorbidity path can use **openFDA labels**, not only the LLM
- Privacy notice page + DPO fields

### Honest: not done

- Production **auth restored** (middleware currently can skip real login for demo)
- Repository layer (ADR decided, **not** fully implemented — many writes still from the browser/`ConsultationWizard`)
- **Audio not stored** in object storage as a first-class recording (Phase 4 slice B)
- Transcripts / verified symptoms **not first-class tables** (mostly React state + note text)
- Patient kiosk, OCR, adaptive questioning, FHIR/ABDM, async jobs
- Some failure modes still look too “successful” (known debt: extraction empty array, comorbidity `overall_safe` on errors)

---

## 4. Architecture you should be able to draw

```
Doctor browser
  → Next.js pages (RSC + wizard)
  → Next.js API routes
       → auth / consent / validate
       → feature services (partial)
       → Gemini / Groq / openFDA
       → Supabase Postgres (RLS)  or in-memory preview DB
```

**Frozen decisions (say these out loud):**

| Decision | Why (interview answer) |
|---|---|
| Modular monolith, not microservices | One team, one deploy (Vercel-style). Split **modules**, not networks, until STT/OCR need queues. |
| No Prisma | Prisma’s typical `DATABASE_URL` **bypasses RLS**. Authz today is JWT + RLS. Dual migrations would be a security rewrite, not a quality upgrade. |
| Batch STT, not fake streaming | Old design re-sent the **entire** WebM every 15s. Quadratic cost, races, duplicate transcripts. v1: one blob, one transcribe. True streaming later if measured. |
| Provider interfaces, vendor later (Phase 12) | STT, JSON extraction, multimodal note, pharmacology are **four jobs**. Do not lock Groq/Gemini until the pipeline is measured (accuracy, Hindi/Indic, latency, cost, PHI location). |
| LLM is untrusted | Validate → human review → persist. Empty vs failed must not be confused. |

**Target flow (what you are migrating toward):** UI → API → authn → authz/consent → schema validate → **feature service** → **repository** → Supabase user-scoped client.

**Current honesty:** `ConsultationWizard` still orchestrates a lot of that in the client. You are **not** claiming a perfect hexagonal architecture; you are claiming a **documented migration**.

---

## 5. Important files (explain these)

### Product brain

| File | What to say |
|---|---|
| `src/features/encounters/components/ConsultationWizard.tsx` | Main clinical UX. Patient → consent → record → review → diagnosis/meds → note → save. Interviewers will ask why it is large: it is the **MVP orchestrator**; the freeze is to **peel services out**, not to rewrite the UI first. |
| `src/app/(doctor)/dashboard/page.tsx` | Server component: today’s counts + recent consults via Supabase (or preview). |
| `src/middleware.ts` | Auth gate. For local review it may redirect `/` and `/login` to `/dashboard`. **Say this is demo debt**; production Phase 2 restores real sessions. |

### Voice / STT

| File | What to say |
|---|---|
| `src/features/voice/hooks/useAudioRecorder.ts` | Batch recorder: start MediaRecorder, **stop → one Blob → one POST**. Statuses like `not_started` / transcribing so UI does not treat failure as empty transcript. |
| `src/features/voice/client/audio-recorder.ts` | Browser MediaRecorder wrapper (testable, not mixed with fetch). |
| `src/app/api/voice/transcribe/route.ts` | Accepts audio FormData, Gemini STT, consent/demo guard, audit. Old path `/api/transcribe` still aliases this. |
| `src/lib/ai/gemini-stt.ts` | STT prompt: **faithful transcript + diarization**, no diagnosis. Model fallbacks listed in code. |

### Questionnaire / notes (best “ML in prod” story)

| File | What to say |
|---|---|
| `src/features/questionnaire/schemas/ear.ts` (and `nose.ts`) | **Domain schema**, not a free-form prompt. Chief complaints + allowed option lists. |
| `src/features/questionnaire/services/history-extraction.ts` | `validate()`: LLM JSON is untrusted. Drop unknown `symptom_id`; coerce details to schema options. This is **runtime validation**, not vibes. |
| `src/app/api/questionnaire/extract/route.ts` | LLM extract + validate + consent. Failure should not silently mean “no symptoms” (known gap if it still returns empty `detected` on error). |
| `src/features/summaries/services/note-generation.ts` | History **note is deterministic** from verified symptoms. Named “AI” in old URLs; it is **not** an LLM. Good talking point. |
| `src/app/api/summaries/analyze/route.ts` | Gemini Markdown analysis (optional images). Assistive, not the legal note. |

### Safety / meds / ICD

| File | What to say |
|---|---|
| `src/app/api/reference/icd10/search/route.ts` | Offline ICD-10 index: prefix + fuzzy Levenshtein. No PHI to a vendor for code lookup. |
| `src/app/api/medications/search/route.ts` | Brand/generic search (Supabase catalog or preview seed). |
| `src/app/api/safety/drug-interactions/route.ts` | Pairwise interaction JSON from LLM. **Not** a certified drug database — disclose that. |
| `src/app/api/safety/comorbidity-check/route.ts` | Resolve generic name → **FDA label** → LLM flags. Seeded SQL rules exist; using them fully is next. |
| `src/features/medications/services/drug-class.ts` | Maps Indian compositions / FDA pharm class → canonical classes (NSAID, macrolide, …). |

### Auth, data, privacy

| File | What to say |
|---|---|
| `src/lib/db/supabase/server.ts` / `client.ts` | Cookie SSR client vs browser client. Falls back to preview if env missing. |
| `src/lib/db/supabase/preview.ts` | In-memory fake PostgREST for demos. **Not production.** |
| `src/lib/config/env.ts` | Refuses placeholder Supabase URLs. |
| `src/features/consent/services/consent.ts` | Purpose-level grant/withdraw (`clinical_documentation`, `ai_processing`, `cross_border_ai`). |
| `src/lib/security/api-consent-guard.ts` | Server-side consent (and demo session helper). Defense in depth vs UI-only checkbox. |
| `src/lib/security/audit.ts` | Best-effort `audit_logs` insert; must not block care. |
| `supabase/migrations/001_initial_schema.sql` | `profiles`, `patients`, `consultations`, RLS by `doctor_id`. |
| `supabase/migrations/002_dpdp_compliance.sql` | Consents, audit, erasure columns, ABHA placeholders, roles scaffold. |
| `supabase/migrations/003_consultation_recordings.sql` | Path toward stored audio (Phase 4 B). |

### Architecture docs (read before the interview)

| File | Why |
|---|---|
| `docs/architecture/FINAL_ARCHITECTURE.md` | Canonical freeze. |
| `docs/architecture/decisions/ADR-001-*.md` | Why not Prisma. |
| `docs/architecture/decisions/ADR-002-*.md` | Why not microservices. |
| `docs/architecture/decisions/ADR-003-*.md` | Why batch voice. |
| `docs/architecture/AI_ARCHITECTURE.md` | Providers, empty-vs-failed, no god `AiService`. |
| `docs/architecture/API_ARCHITECTURE.md` | Domain URLs vs `/api/ai`. |
| `docs/phases/PHASE_PLAN.md` | Phases 0–13; model pick is **Phase 12**, not now. |

---

## 6. How to narrate the consultation (90 seconds)

“Doctor opens New Consultation, finds or creates a patient. Before recording, we capture **purpose-limited consent** because transcript and audio may go to a cross-border model. They hit record; we keep audio **in the browser** until stop, then upload **once** to `/api/voice/transcribe`. Gemini returns a diarized transcript, not a diagnosis.

We send that text plus the **ear/nose schema** to extraction. The model proposes symptoms with quotes as evidence; we **validate against the schema**, then the doctor confirms in History Review.

ICD search is local. Meds search hits our catalog. Interaction and comorbidity checks are **assistive** — FDA text where we can, LLM where we must — and the doctor still signs the note. The history section of the note is **templated from verified fields**. We persist the consultation; we still need to persist transcript and audio as first-class rows.”

---

## 7. Likely questions and tight answers

**Why Next.js for backend?**  
Same deploy, cookies/session with Supabase SSR, RSC for dashboard lists. Heavy STT/OCR can become **jobs later** without a new repo.

**Why not stream STT?**  
Need a complete media file for the current vendor path; interval full-buffer upload was worse than batch. Streaming is a later provider + UX cost.

**How do you stop hallucination in history?**  
Closed schema + `validate()` + human review. Evidence quotes. Denied symptoms must not be marked present (prompt + schema).

**Is this HIPAA/DPDP compliant?**  
DPDP-**oriented**: purposes, notice, withdraw, audit, erasure fields, no silent AI. Not a legal certification. Cross-border AI is an explicit purpose. RLS is doctor-owns-patient, not a full hospital RBAC yet.

**How would it scale?**  
Sync for autocomplete (ICD, meds). Async **jobs** for long audio/OCR (Phase 11). Indexes/pagination before Kafka. Measure, then split.

**What is the hardest bug class?**  
Processing **failure looking like clinical emptiness**, and **IDOR** if APIs skip auth because middleware ignored `/api/*`.

---

## 8. What I would do next

Speak this as a **sequence**, not a wishlist.

### Next 2–4 weeks (Phase 2–3: make it a real product)

1. **Restore authentication** for non-preview: middleware + `getUser()` on every `/api/*`, no public AI.
2. **Consent required** on STT/extract/analyze (not demo bypass in production).
3. **Patient/encounter APIs** with server-side create/read; stop trusting the client for `doctor_id`.
4. Schema: persist **transcript** and **verified symptoms** as rows, not only `note_text`.
5. Fix empty-vs-failed: extraction/comorbidity must return `unavailable` / HTTP error, never fake “all clear”.

### Next 1–2 months (Phase 4B + 8 + 9)

6. **Store audio** (`consultation_recordings` + Storage) with retention policy.
7. `SpeechToTextProvider` interface; keep Gemini/Sarvam as adapters.
8. Turn **drug_disease_rules** into the primary comorbidity path; LLM second.
9. Doctor **review queue**: draft vs finalized note, edit history.
10. Pagination, indexes, rate limits on search and AI routes.

### Next quarter (Phase 5–7, 10)

11. Adaptive **question engine** (conversation ≠ STT).
12. Documents + OCR as a **separate** pipeline from voice.
13. Note versions + provenance (which model, which schema version).
14. ABDM/FHIR **boundaries** only with consent-aware sharing — not a fake “we’re interoperable” banner.

### Explicitly later (Phase 12)

15. **Bake-off** STT/LLM: WER on Hindi/English clinic audio, latency, cost per consult, data residency. Pick vendors with numbers, not Twitter.

### What I would not do next

- Microservices, Kubernetes, Kafka
- Prisma “because everyone uses it”
- Training/fine-tuning in-repo
- Replacing Groq/Gemini as a science project before the clinical loop is durable
- Patient kiosk empty shells with no workflow

---

## 9. Demo script (if they ask you to show)

1. Open `http://localhost:3000/dashboard` — preview banner, sample patient Anita Sharma.
2. Patients list → New Consultation.
3. Walk consent language (DPDP purposes).
4. If you cannot record live: show ICD search (`otitis`) and meds (`augm`).
5. Explain: analysis/extract hit Gemini; note builder is deterministic.

If they have Supabase keys in `.env.local`, show real login instead of preview.

---

## 10. How to close the interview

“I shipped a **working ENT consult loop** and then **slowed down to freeze architecture**: monolith, RLS instead of Prisma, batch voice, untrusted LLMs, DPDP purposes. The next work is not more models — it is **auth, durable clinical data, honest failure states, and stored audio**, then measured vendor selection.”
