# Phase 22: Registration number at sign-up, and prescription safety (drug interactions)

## 1. Status

- Status: Completed locally. Production still needs migrations 017 and 018 (one SQL paste, see §2). The code handles their absence clearly but cannot work around it.
- Date: 2026-11-05
- Source: "changes to be made (3).docx" and the clinical-decision-support brief for drug interactions

## 2. The consultation blocker

**Cause.** Production was missing migration 017, so `profiles.registration_number` and `consultations.report` did not exist. A read-only schema check on 2026-11-05 confirmed this. As a result:
- "Could not save your registration number" appeared in the sign-off box.
- The report showed "Not saved", so it could never be signed.

**Fix.** Apply `supabase/migrations/017_sop_report.sql`, then `018_registration_number_protection.sql`. Both are additive and re-runnable.

**Hardening, so this class of error explains itself.**
- **Clear messages.** Every write that hits a missing column returns `503 schema_outdated` with a message naming the migration (`src/lib/db/schema-errors.ts`). This replaces the earlier "try again".
- **Single save path.** The profile is saved through `PATCH /api/profile` (server, own row only, validated) instead of a direct browser write.
- **Sign-up never fails over the old schema.** Doctor sign-up falls back to creating the account without the number when the column is missing.

## 3. Registration number: entered once by the doctor at onboarding (final design, 2026-11-05)

| Where | Behaviour |
|---|---|
| Doctor sign-up (invite link) | The only place the doctor enters it. Required for the doctor role and validated, then saved to the profile. |
| Doctor, report and Settings | Never shown or asked again. Signing is never blocked by it. `PATCH /api/profile` refuses it (`403 admin_managed`). |
| Admin, Clinicians | Shows each doctor's "Reg. No. …", or an amber "Reg. No. missing" badge for doctors onboarded before it was collected. Inline Add/Edit (`PATCH /api/admin/doctors/registration`, audited). |
| Database (migration 018) | `guard_profile_privileges` lets only the service role (sign-up, admin routes) or a platform admin change `profiles.registration_number`. A doctor's own session cannot. |
| Signed report | The server stamps the signer's name and number at signing and prints "Reg. No." when on file. Later corrections never alter signed reports. |

**Also fixed in 018.** The `audit_logs` check constraints from 002 rejected every administration event: invite, invitation accepted/revoked/resent, password-reset email, and profile changes. Those audit rows were being silently dropped. They are now accepted.

## 4. Prescription safety

The doctor's prescription pad is checked while they write, and again on the server at signing.

```text
medicine chosen (catalogue brand, combination, or typed name)
  → 1. local chemical match: composition → canonical substances (salts, INN/US spellings, brand hints;
       typed brands resolved through the 253k-product catalogue by 80% ingredient consensus)
  → 2. interaction rules: every new prescription vs every other prescription and every continued
       current medicine (stopped medicines are ignored); systemic-only rules skip ear drops/sprays
  → 3. patient filters: allergies (+ cross-reactivity), age, pregnancy, conditions, duplicate therapy
  → 4. live reference: US FDA labels (openFDA): label-listed interactions, boxed warnings,
       pediatric/pregnancy text — advisory only
  → alerts: HIGH = block until changed or justified · MEDIUM = amber banner under the medicine
            LOW = quiet "prescribing note"
```

| Piece | File |
|---|---|
| Substance matching | `src/features/medications/safety/substances.ts` |
| Curated clinical rules (versioned `REFERENCE_VERSION`) | `src/features/medications/safety/reference.ts` |
| Engine (pure, deterministic alert ids) | `src/features/medications/safety/engine.ts` |
| Catalogue resolver (server) | `src/features/medications/safety/resolve.ts` |
| FDA label reference (server, cached 24 h, 3.5 s timeout, `DRUG_LABEL_LOOKUP=off` to disable, optional `OPENFDA_API_KEY`) | `src/features/medications/safety/label-reference.ts` |
| Live check API | `POST /api/consultations/:id/medication-safety` |
| Sign gate | `PATCH /api/consultations/:id`. It re-runs the check on the server's patient record. An unresolved HIGH alert returns `422 safety_override_required`. |
| UI | `src/features/medications/safety/components/SafetyAlerts.tsx`, wired into the report's prescription field |

**Behaviour for the prescriber.**
- **HIGH.** The alert sits under the medicine. Signing stays blocked until the medicine is changed or a written justification of at least 10 characters is recorded.
- **On the signed report.** Justifications are printed under the prescription, and the server stamps which reference version was used.
- **Server stamping.** The safety record cannot be sent from the browser.

**Examples covered by tests.**
- Penicillin allergy with Augmentin is HIGH; with a cephalosporin it is MEDIUM (cross-reactivity).
- Warfarin plus an NSAID is HIGH.
- Methotrexate plus naproxen is HIGH; amlodipine plus simvastatin is MEDIUM. Both come from the brief.
- Clarithromycin plus domperidone is HIGH. Only the most severe rule per pair is shown.
- Paracetamol in two products is HIGH.
- Aminoglycoside ear drops with a perforated eardrum or CSOM is HIGH. Ciprofloxacin drops are not flagged.
- Codeine or tramadol in an under-18 after tonsillectomy is HIGH.
- Aspirin under 16 is HIGH.
- Ear drops and nasal sprays never trigger systemic interactions.

**Design choices against the brief.**
- **No SNOMED or substance files.** None exist in this project. The generic-to-substance link is built from the catalogue compositions, so no new tables were needed. Reference data stays separate from patient data, which is the brief's own principle.
- **RxNav not used.** NLM retired its drug-interaction API in January 2024. openFDA labels are the live reference.
- **Commercial sources.** CIMS, Medscape or similar can be added behind the same function later.
- **What goes out.** Only generic drug names are sent to openFDA, never patient data.

**Limits, stated plainly.**
- The curated rule set is conservative and not exhaustive. A clinician or pharmacist should review `reference.ts` before each release.
- Label alerts are advisory and never block.
- A medicine whose ingredients cannot be recognised is marked as "cannot be checked automatically".

## 5. Validation

See the conversation report for this phase for the run that accompanies it. The unit and integration suites gained:
- `medication-safety` (22 cases)
- `label-reference` (5)
- `medication-safety-route`
- `profile-route`
- invitation registration cases
- sign-gate cases in `consultation-finalize`

The full-flow E2E now:
- enters the registration number at sign-up;
- sees it on file in the report;
- hits the High allergy alert for Augmentin, records a justification, signs, and checks the justification and safety stamp in the database.
