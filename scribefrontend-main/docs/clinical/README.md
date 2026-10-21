Clinical/specialty notes. ENT history schemas live in src/features/questionnaire/schemas.

## Items awaiting clinical owner sign-off (before production)

| Item | File | What to review |
| --- | --- | --- |
| Throat history schema (new) | `src/features/questionnaire/schemas/throat.ts` | Symptom list and detail options (documentation prompts, not diagnostic rules) |
| Throat intake tags + translations (hi/mr/gu/te) | `src/features/intake/simple-complaints.ts`, `src/lib/i18n/patient.ts` | Patient-facing wording |
| ENT quick-pick diagnoses | `src/features/investigations/data/ent-differentials.ts` | Labels/explanations. Codes are machine-checked against ICD-10-CM 2022 (`tests/unit/ent-quick-picks-icd.test.ts`); four previous codes were wrong or non-billable and were corrected |
| Dose-calculation rules | `data/medications/dosing-rules.json` (ships **empty**) | Any rule needs `governance.approvedBy/approvedAt/source`; see `data/medications/README.md` |
| Follow-up gap vocabulary | `src/features/followup/follow-up.ts` (`GAP_CATEGORIES`, system prompt) | Domains the model may flag as missing |

The medication catalogue (`data/medications/indian_medicines.csv`) is a brand/composition reference with no dosing data; MediKiosk never pre-fills a dose from it.
