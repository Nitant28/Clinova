# Phase 21: SOP consultation report and the 3-step flow

## 1. Status

- Status: Completed locally. Production needs migration 017 before this code is deployed.
- Date: 2026-10-28
- Owner: Engineering
- Reviewed by: —
- Commit or branch: `main` (working tree, pushed by the owner)

## 2. Objective

Implement "changes to be made (1).docx":

- a shorter patient check-in;
- a 3-step consultation with no region selector and no consent tab;
- a structured OPD report (SOP) that is filed from the conversation, completed with dropdowns, and signed only when it is complete;
- one report view per patient;
- the doctor's own OPD analytics.

## 3. What changed

| Request | Implementation |
|---|---|
| **Sidebar** | The Library group (Media vault, Reports, Intake links) and Clinical records are removed. `/clinical-records`, `/media` and `/reports` redirect to `/patients`. Intake links stay reachable from the dashboard. |
| **Patient check-in** | "What brings you to the clinic" is now **"I am suffering from"**: a type-and-pick list (common conditions plus ICD-10 names; "co" suggests Cough). The form keeps current medicines, allergies, and photos & documents; everything else was removed. Consent is a one-tap **Agree & submit** with a Terms & Conditions link. That tap records data collection, clinical documentation, recording and AI consent. |
| **Region (Ear/Nose/Throat)** | Removed from the UI everywhere. Follow-up questions now use the patient's complaint instead of a region. Legacy consultations that have a region still work. |
| **Wizard** | Seven steps became three: **Patient → Record → Report**. The consent tab is gone. A walk-in without check-in consent gets **"Patient agreed to Terms · Start recording"**. |
| **Report straight after recording** | When the transcript arrives, the Report step opens. `POST /api/consultations/:id/report/draft` files the conversation under the SOP headings, for example cough → chief complaint and medicines → prescription. Each AI item must quote the transcript; unquoted items are discarded. Check-in complaints and medicines are added and labelled "From check-in". |
| **SOP sections** | 1. Administrative & demographics. 2. Chief complaint (required), past history, examination, diagnosis (required). 3. Investigations and procedures (optional). 4. Medication reconciliation (continue / changed / stopped, highlighted), prescription (drug, dose, frequency, route, duration; required, or "No medicines prescribed"), advice & diet, follow-up (required). 5. Red flags, plus the doctor's signature and registration number (required). Anything not said is added from type-to-search dropdowns. |
| **Sign & send** | The **Sign report** button stays disabled until every required section is filled. The server enforces the same rule (422 `report_incomplete` with the missing sections). Once signed, the report can be printed or saved as PDF, sent on WhatsApp, or emailed. |
| **Workspace view** | Removed. An unsigned consultation reopens in the wizard where the doctor left off, and the URL becomes `/consultations/:id` as soon as the visit starts. A signed consultation opens as its report. |
| **Patients / Consultations** | Opening a patient shows their complete report directly. This includes the latest visit (or any visit from the list), every visit, and all photos and videos. There is no separate media vault. |
| **Dashboard "Patients" card** | Opens `/analytics`, the doctor's own weekly and monthly OPD review. |
| **Name search** | On New consultation, typing "TAN" lists "Tanmay". Picking the patient loads their check-in details. The search is `GET /api/patients?q=`, clinic-scoped and limited to 8 results. |

### Verification pass (2026-10-30, against "changes to be made (2).docx")

This document is identical to "(1)". Checking each item word by word closed four gaps:

| Item | Gap | Fix |
|---|---|---|
| Region → "I'm suffering from" | Step 1 lost its input. Walk-ins had no way to record what they suffer from. | Step 1 now has the same "I am suffering from" picker as check-in (all diseases), prefilled from check-in and editable. It becomes this visit's complaint and seeds the report. Doctor-side search: `GET /api/reference/conditions` (signed-in only), sharing the search used by `/api/patient/conditions`. |
| "Drop-down list only" | The chief complaint and current medicines in the report were free text. | Chief complaint and past history search every disease. Current medicines search the medicine catalogue. Free text is kept only as a fallback ("Add …"). |
| Follow-up "date, time, or timeframe … and with which specialty" | Timeframes only. | A timeframe from the list, or a specific date and optional time, plus a "follow up with" specialty (the treating clinic first). |
| Media "in that report" | Media sat beside the report. | Photos and videos now appear inside the report as its last section. With no visit yet, they appear with the check-in details. |

The AI filing prompt now files spoken allergies under past history ("Allergy: …"), and the follow-up includes who to see.

## 4. Database (migration 017, additive)

- `consultations.report jsonb`: the structured report. The older summary columns are derived from it on every save: `chief_complaint`, `history_text`, `examination_text`, `diagnosis_*`, `current_medications`. `note_text` is generated at signing.
- `profiles.registration_number text`: 3–40 characters, printed in the sign-off.
- Rollback: drop the two columns.
- Status:
  - Applied to local Supabase.
  - **Not applied to production.** Apply it before deploying this code. Without it, saving a report fails and the Settings profile cannot load the registration number.

## 5. Safety

- AI drafting requires the patient's AI-processing consent. It is a draft only: the route writes nothing, and the doctor reviews before signing.
- The draft is grounded: every item must quote the transcript.
- The diagnosis status is set by the doctor (provisional or final).
- Audit logs record the provider, model, timing and the number of items dropped. They contain no patient content.
- A signed report is locked. The transcript is deleted at signing, as before.
- The report JSON is parsed defensively on the server and capped at 200 KB.

## 6. Validation

```text
Unit + integration: 43 suites, 431 tests passed (re-run 2026-10-30 after the verification pass)
  (new: SOP model and sign gate, transcript grounding, check-in de-duplication, draft route,
   intake and doctor-side condition search, OPD analytics)
Lint / TypeScript / production build (.next-e2e): pass
Full browser E2E (local Supabase, real Sarvam + Gemini): pass, 3.7 min, no retries
  (2026-10-30: also covers the doctor adding "Fever" in step 1 and it reaching the signed report)
  check-in: "I am suffering from" picks (Ear pain, Ear discharge), medicines, allergies, photo, one-tap Agree & submit
  → token in the queue → patient page shows the check-in → name search "ASHA" → 3-step consultation
  → photo + video upload → recording → diarized transcript → report filed from the conversation
    (3 complaints quoted from the transcript + 2 from check-in) → follow-up questions
  → diagnosis, examination, prescription and follow-up added from dropdowns → sign blocked until the
    registration number is saved → signed report with WhatsApp link → patient report with all media
  → DB: 4 consent types active, report JSON, note text with Reg. No., region null, transcript and audio deleted
```

One earlier run hit a transient Gemini slowdown: both the report draft and the follow-up questions timed out. The app showed the error and kept the manual path open. Since then, the draft gets 25 s per model (normally about 3 s), retries once automatically, and runs before the follow-up questions instead of alongside them.

## 7. Known limitations

- The quick-pick diagnosis list covers common ENT conditions. Anything else comes from the full ICD-10 search.
- A diagnosis the AI drafts has no ICD-10 code until the doctor picks one.
- WhatsApp and email open the doctor's own app with the report text. Nothing is sent from the server.
