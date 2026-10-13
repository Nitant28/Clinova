# ADR-002: Modular monolith (not microservices)

**Date:** 2026-09-13  
**Status:** Accepted

## CONTEXT

MediKiosk must become a production medical platform (kiosk, doctor, later admin) without operational complexity the team cannot support.

## DECISION

Ship **one Next.js application** and **one PostgreSQL database** (Supabase). Split **internal modules** by feature. Add **background workers** only when jobs are asynchronous (STT, OCR). Do not split into microservices or introduce Kafka/K8s for their own sake.

## ALTERNATIVES

Microservices per voice/OCR/API; Nx monorepo of many deployables. Rejected: more failure modes, no second team/deploy yet.

## RATIONALE

Current deploy is Vercel + Supabase. Feature folders and a repository boundary give extraction options later without a distributed rewrite now.

## CONSEQUENCES

All HTTP in this app for v1. Voice/OCR scale via queues **inside** this architecture (Phase 11), not a new service mesh.
