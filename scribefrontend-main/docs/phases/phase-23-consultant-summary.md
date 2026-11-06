# Phase 23: Consultant summary in the report and the patient's medical history

## 1. Status

- Status: Completed locally (no database change: uses the existing `consultations.ai_summary` and `summary_provider` columns)
- Date: 2026-11-06

## 2. What it is

The consultant summary is a 3–5 sentence account of the visit: who the patient is, what they came with and for how long, findings, diagnosis (provisional or final), and the plan (medicines, procedures, advice, follow-up). It is:

- shown at the top of the report while the doctor writes it, and editable;
- stamped into the signed report, at the top, and included in the print/WhatsApp/email text;
- listed per visit in the patient's **Medical history** (patient page), newest first.

## 3. How it is produced

| Situation | Summary |
|---|---|
| Report still incomplete, or no AI consent | Built directly from the report (`templateSummary`). Instant, never fails, updates on every change. |
| Report complete and AI-consented | `POST /api/consultations/:id/summary` asks the model for a narrative using only the report. It replaces the built version only if it passes grounding: every diagnosis is named, and no medicine appears that the report does not contain. Otherwise the built version stays (`fallback: ai_ungrounded`). |
| Doctor edits the text | Kept as written and never overwritten. If the report changes afterwards, a "review your edit" note and "Rewrite from report" appear. |
| At signing (server) | A current summary (or the doctor's own text) is kept. A missing or out-of-date one is rebuilt from the final report. Every signed report therefore has a summary that matches it. |

`summaryBasis(report)` fingerprints the clinical content, so staleness is detected identically in the browser and on the server.

**Privacy.** The AI receives the report and the patient's check-in words only, never the patient's name. The call requires the patient's AI-processing consent and is audited (provider, model, timing, grounded yes/no).

## 4. Files

| File | Purpose |
|---|---|
| `src/features/report/summary.ts` | Types, fingerprint, built-from-report summary, parsing |
| `src/features/report/summary-grounding.ts` | Grounding check for AI text |
| `src/app/api/consultations/[id]/summary/route.ts` | AI narrative with safe fallback |
| `src/features/report/components/ConsultantSummaryPanel.tsx` | Editor panel |
| `src/features/report/components/ConsultationReport.tsx` | Keeps the summary in step with the report |
| `src/features/report/components/SopReportDocument.tsx`, `ReportView.tsx`, `server/record-view.ts` | Signed report and Medical history |
| `src/app/api/consultations/[id]/route.ts` | Sign-time guarantee; `ai_summary` / `summary_provider` kept in sync |

## 5. Validation

- `consultant-summary` unit tests: built summary wording, fingerprint, parsing, grounding.
- `summary-route` tests: AI path, ungrounded fallback, no consent, incomplete report, provider failure, signed record.
- Sign-time tests in `consultation-finalize`.
- Medical-history test in `record-view`.
- The full-flow E2E checks:
  - the summary appears and mentions the complaint and diagnosis;
  - it is on the signed report and in Medical history;
  - it is saved in `report.consultant_summary`, `ai_summary` and `note_text`.
