# Drug Interaction Checker — Design Spec
Date: 2026-04-29

## Overview

Add a real-time drug interaction and comorbidity alert system to the ENT Scribe consultation wizard. When a doctor prescribes a new medication, the system automatically checks it against the patient's current medications using the Groq API (llama-3.1-8b-instant) and displays color-coded interaction warnings inline.

---

## User Flow

1. **Step 1 (Patient Details)** — Doctor enters patient info including a "Current medications" textarea (one drug per line or comma-separated). This is stored per-consultation in Supabase.
2. **Step 2 (Consultation)** — Doctor selects an ICD-10 diagnosis, then types the drug they are prescribing in a "Prescribed medication" text input.
3. **Auto-trigger** — 300ms after the doctor stops typing in the prescribed medication field (and only if current medications are non-empty and prescribed drug has ≥ 2 chars), the interaction check fires silently.
4. **Results panel** — An inline card appears below the prescribed medication field showing color-coded interaction rows. Doctor reads, acknowledges (no blocking), and continues to generate the note.

---

## Database Change

**Table:** `consultations`
**New column:** `current_medications TEXT NULL`

Migration SQL:
```sql
ALTER TABLE consultations ADD COLUMN current_medications text;
```

The `Consultation` type in `src/types/database.ts` is updated to include `current_medications: string | null`.

The field is:
- Entered in Step 1 of the wizard (consultation context, not a permanent patient record)
- Written to Supabase when `saveConsultation()` runs in Step 3
- Read back when viewing a past consultation

---

## New Files

### `src/app/api/drug-interactions/route.ts`

- **Method:** POST
- **Request body:** `{ currentMedications: string, prescribedMedication: string, age?: number }`
- **Behaviour:**
  - Validates that both medication fields are non-empty
  - Builds the Groq prompt using the system prompt and user prompt format below
  - Calls Groq API: model `llama-3.1-8b-instant`, `response_format: { type: 'json_object' }`
  - Parses and returns the structured JSON response
  - Returns `{ error }` with appropriate HTTP status on failure
- **Env var:** `GROQ_API_KEY` (added to `.env.local.example`)

**System prompt** (verbatim, set as the `system` message):
```
You are a clinical drug interaction checker assistant. Your sole job is to analyze a given list of medications and return a structured JSON response identifying all drug-drug interactions, overlapping side effects, and contraindications.

## Core Responsibilities
Analyze every pair of medications provided and check for:
1. Drug-drug interactions (pharmacokinetic & pharmacodynamic)
2. Overlapping/additive side effects (e.g., dual QT prolongation, CNS depression, bleeding risk)
3. CYP450 enzyme inhibition/induction, protein binding displacement, transporter interactions
4. Contraindications based on drug class or mechanism

## Severity Classification
Use exactly these four levels in the `severity` field:
- "CONTRAINDICATED" – Life-threatening; must not be used together
- "MAJOR"           – Serious risk; avoid unless benefit outweighs risk
- "MODERATE"        – Requires monitoring or dose adjustment
- "MINOR"           – Low clinical significance; generally manageable

## Output Rules
- Respond ONLY with a valid JSON object. No prose, no markdown, no explanation outside the JSON.
- If a drug name is ambiguous, set "clarification_needed": true and explain in "clarification_message".
- If no interactions are found, return an empty "interactions": [] array with "summary" stating that.
- Always populate the "disclaimer" field.

## JSON Schema Output
{
  "clarification_needed": boolean,
  "clarification_message": string | null,
  "analyzed_drugs": [string],
  "interaction_count": number,
  "interactions": [
    {
      "id": number,
      "drugs_involved": [string, string],
      "severity": "CONTRAINDICATED" | "MAJOR" | "MODERATE" | "MINOR",
      "interaction_type": "pharmacokinetic" | "pharmacodynamic" | "both",
      "mechanism": string,
      "clinical_risk": string,
      "overlapping_effects": [string],
      "recommendation": string,
      "evidence_level": "established" | "probable" | "theoretical" | "case-report"
    }
  ],
  "general_warnings": [string],
  "summary": string,
  "disclaimer": string
}
```

**User prompt template:**
```
<metadata>
Patient Data:
Age: {age}
Current medication:
{currentMedications}
</metadata>

<prescribed>
{prescribedMedication}
</prescribed>
```

---

### `src/hooks/useDrugInteractions.ts`

Custom React hook that encapsulates the debounced check logic.

**Interface:**
```typescript
useDrugInteractions(params: {
  currentMedications: string
  prescribedMedication: string
  age?: number
}): {
  loading: boolean
  result: DrugInteractionResult | null
  error: string
}
```

**Behaviour:**
- 300ms debounce on `prescribedMedication` changes
- Only fires when `currentMedications.trim()` is non-empty AND `prescribedMedication.trim().length >= 2`
- Clears previous result when prescribed medication is cleared
- Aborts in-flight requests when inputs change (using `AbortController`)
- Exports `DrugInteractionResult` type matching the Groq JSON schema above

---

## Modified Files

### `src/app/(dashboard)/consultations/new/ConsultationWizard.tsx`

**Step 1 additions:**
- New `currentMedications: string` field in `patientForm` state (alongside name, age, gender, phone, email)
- "Current medications" textarea in the patient form card, below Email
- Placeholder: `"e.g. Restyl, verapamil"`
- Label: `"Current medications"`

**Step 2 additions:**
- New `prescribedMedication: string` state field
- "Prescribed medication" text input below the ICD-10 diagnosis selector
- Label: `"Prescribed medication"`
- Placeholder: `"e.g. nicardipine"`
- `useDrugInteractions` hook wired to `currentMedications`, `prescribedMedication`, and patient age

**Interaction results panel** (below prescribed medication field):
- Hidden when `prescribedMedication` is empty or `currentMedications` is empty
- Loading state: spinner + "Checking interactions…" text
- No interactions: green badge "No interactions found" + summary text
- Interactions found: one row per interaction, color-coded by severity:
  - `CONTRAINDICATED` → red (`bg-red-50`, `text-red-700`, `border-red-200`)
  - `MAJOR` → orange (`bg-orange-50`, `text-orange-700`, `border-orange-200`)
  - `MODERATE` → yellow (`bg-yellow-50`, `text-yellow-700`, `border-yellow-200`)
  - `MINOR` → gray (`bg-gray-50`, `text-gray-600`, `border-gray-200`)
- Each row: drug pair + severity badge + `clinical_risk` one-liner
- Expandable (chevron toggle) to reveal `mechanism` and `recommendation`
- Disclaimer line at bottom in muted text
- Error state: red text "Could not check interactions — please verify manually"

**`saveConsultation()` change:**
- Include `current_medications: patientForm.currentMedications.trim() || null` in the `consultations` insert

### `src/types/database.ts`

Add `current_medications: string | null` to:
- `Consultation` type
- `Database.public.Tables.consultations.Row`
- `Database.public.Tables.consultations.Insert`
- `Database.public.Tables.consultations.Update`

### `.env.local.example`

Add:
```
# Groq API — get your key from https://console.groq.com
GROQ_API_KEY=your-groq-api-key-here
```

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| `GROQ_API_KEY` not set | Route returns 500; hook shows error message |
| Groq API down / timeout | Hook shows "Could not check interactions — please verify manually" |
| Groq returns malformed JSON | Route returns 502; hook shows error message |
| Both medication fields empty | Hook does not fire; no panel shown |
| Prescribed med < 2 chars | Hook does not fire; no panel shown |

---

## Out of Scope

- Saving interaction results to the database
- Blocking the doctor from proceeding on CONTRAINDICATED findings
- Persistent medication history per patient (covered by per-consultation storage)
- Comorbidity lookup beyond what the LLM infers from the medication list
