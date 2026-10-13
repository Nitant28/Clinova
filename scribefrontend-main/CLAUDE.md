# Commands

```bash
npm run dev          # Start dev server at http://localhost:3000
npm run build        # Production build (also runs type-check)
npm test             # Unit + integration tests (LLM mocked)
npm run test:unit    # Unit tests only
npm run test:integration
npx jest -t "name"   # Run a single test by name
npx tsc --noEmit     # Type-check without building
npm run lint
```

## Frozen architecture (do not silently reverse)

MediKiosk is a **modular monolith**: one Next.js app, one PostgreSQL database via **Supabase**, feature modules, workers later if jobs are async.

- Data access: feature service → **repository** → **Supabase user-scoped client** → PostgreSQL.
- **Do not add Prisma**, Redis, Kafka, microservices, or Kubernetes unless repositories exist and **measured** load requires them.
- **Do not choose a final STT/LLM vendor** in domain logic. Use provider interfaces. Model bake-off is Phase 12 after the workflow works and is tested.
- Voice: recorder (mic → Blob) ≠ upload ≠ transcription ≠ clinical extraction. **Batch recording v1.** Do not re-upload a growing audio buffer. Do not treat STT/extraction failure as empty success. STT never writes diagnoses.
- Canonical docs: `docs/architecture/FINAL_ARCHITECTURE.md`, `docs/architecture/VOICE_AND_STT_ARCHITECTURE.md`, `docs/phases/`.

### Path aliases

- `@/*` → `src/*`

### Layout

```
src/app/(public) (auth) (doctor) api/
src/features/     domain modules (voice owns voice; lib is shared infra only)
src/lib/          db, security, logging, config, utils
src/types/
tests/unit|integration
data/medications|icd
```

Do not create empty kiosk/admin/conversation shells before that phase.

### AI pipeline (current ConsultationWizard Step 2 — to be split)

1. Transcription — `useAudioRecorder` → `/api/voice/transcribe` (alias `/api/transcribe`)
2. History extraction — `/api/questionnaire/extract` (alias `/api/ai/extract-history`)
3. Combined analysis — `/api/summaries/analyze`
4. Note generation — `/api/summaries/history-note`

LLM path: parse → runtime schema → domain validation → human review → DB. TypeScript types are not runtime proof.

### Environment variables required

`SARVAM_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Phase workflow (mandatory)

Work **one phase at a time**. Plan → implement → validate → document under `docs/phases/` using `_TEMPLATE.md`.

High-risk (authentication, RLS, consent, medical data, migrations, AI safety, storage): explain current behavior, risks, target, migration, rollback **before** coding.

Do not mark a phase **Completed** if tests, typecheck, lint, authorization, or security review are unfinished. Use **Partially complete** or **Blocked**.

End of phase: summary, files, migrations, APIs, test results, security, performance, known issues, doc paths, next step.

After each major phase, **stop** for review before the next phase.

## Implementation notes

Every substantial change should cover: file-by-file intent, runtime flow, authz/RLS, errors/retries, performance/concurrency, tests, migration safety, self-review.

Preserve working ENT behavior unless the phase explicitly replaces it.
