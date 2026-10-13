# MediKiosk phase workflow

Work proceeds **one phase at a time**. After each major phase, implementation stops until documentation under `docs/phases/` is updated and reviewed.

Canonical architecture: `docs/architecture/FINAL_ARCHITECTURE.md`.  
Voice: `docs/architecture/VOICE_AND_STT_ARCHITECTURE.md`.  
Plan index: `PHASE_PLAN.md`.  
Copy structure from `_TEMPLATE.md`.

---

## Lifecycle (every phase)

### 1. Planning (before significant code)

Document: objective, requirements, scope, reused code, files, database, APIs, security/RLS, dependencies, risks, definition of done, tests, rollback.

High-risk (auth, RLS, consent, medical data, migrations, AI, storage): explain design **before** coding.

### 2. Implementation

Small grouped changes. Preserve working behavior. No silent architecture/API/security/schema rewrites. No Prisma/Redis/Kafka/microservices/K8s without measured need. Tests with relevant changes. Run `tsc`, lint, tests. Report failures honestly.

### 3. Validation

E2E of the phase feature, regressions, TypeScript, lint, tests, migration safety, RLS/authz, error/empty/loading states, performance and security notes, no unnecessary PHI in logs.

### 4. Documentation

Fill the template. Do **not** mark **Completed** if critical tests, migrations, authorization, or security review are unfinished. Use **Partially complete** or **Blocked**.

### 5. Review gate

Share the phase document before starting the next phase.

---

## End-of-phase report (required in chat)

- Concise summary
- Files changed
- Database migrations
- APIs changed
- Tests and results
- Security review
- Performance
- Known issues
- Documentation paths
- Recommended next step
