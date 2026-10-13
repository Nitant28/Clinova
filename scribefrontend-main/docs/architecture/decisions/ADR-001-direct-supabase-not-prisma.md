# ADR: Direct Supabase (not Prisma) for MediKiosk data access

**Date:** 2026-09-11  
**Status:** Accepted (documentation only; not implemented in application code)

## CONTEXT

MediKiosk already uses PostgreSQL via Supabase (Auth, RLS, Storage, PostgREST). A repository layer is missing. Prisma was considered as the clinical ORM.

## DECISION

Use **Feature service → Repository → Supabase user-scoped client → PostgreSQL**.  
Keep **Supabase SQL migrations** as the only migration owner.  
**Do not add Prisma** until (if ever) clinical writes are fully server-side and RLS/connection strategy is explicitly designed.

## ALTERNATIVES

- Prisma as the primary data path (rejected: default `DATABASE_URL` bypasses RLS; dual migrations; serverless pooling).
- Hybrid Prisma catalog + Supabase PHI (rejected: two clients for little gain).

## RATIONALE

RLS + JWT is the current authorization model for browser mutations. Prisma does not participate in that model unless we change how we connect — a security rewrite, not a quality upgrade. 100k **stored patients** is an indexing/pagination problem. Full analysis: `docs/architecture/DATABASE_ARCHITECTURE_AUDIT.md`.

## TRADEOFFS

We forgo Prisma `$transaction` and generated Prisma Client. We gain one access path and keep RLS aligned with the existing client.

## CONSEQUENCES

Next implementation: restore auth for non-preview; schema reconciliation migration; first server-side patient repository. No Prisma dependency.
