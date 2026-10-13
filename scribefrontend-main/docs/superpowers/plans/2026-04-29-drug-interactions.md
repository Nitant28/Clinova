# Drug Interaction Checker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add real-time drug interaction checking to the consultation wizard using the Groq API (llama-3.1-8b-instant), storing current medications per consultation in Supabase and displaying color-coded alerts inline.

**Architecture:** A Next.js API route (`/api/drug-interactions`) proxies requests to Groq server-side (keeping the API key secure). A custom React hook (`useDrugInteractions`) debounces the check and manages loading/result/error state. The ConsultationWizard gains two new fields (current medications in Step 1, prescribed medication in Step 2) and an inline interaction results panel.

**Tech Stack:** Next.js 14 App Router, TypeScript, Tailwind CSS, Groq API (llama-3.1-8b-instant), Supabase (PostgreSQL)

---

## File Map

| Action | File | Responsibility |
|--------|------|---------------|
| Modify | `src/types/database.ts` | Add `current_medications` to Consultation type |
| Create | `src/app/api/drug-interactions/route.ts` | Groq API proxy — builds prompt, calls Groq, returns JSON |
| Create | `src/hooks/useDrugInteractions.ts` | Debounced hook — fires check, exposes loading/result/error |
| Modify | `src/app/(dashboard)/consultations/new/ConsultationWizard.tsx` | Step 1: current meds textarea; Step 2: prescribed med input + results panel; save: persist to Supabase |
| Modify | `.env.local.example` | Document GROQ_API_KEY |

---

## Task 1: Update Types and Environment

**Files:**
- Modify: `src/types/database.ts`
- Modify: `.env.local.example`

- [ ] **Step 1: Add `current_medications` to the Consultation type**

Open `src/types/database.ts`. Make these changes:

```typescript
// Change the Consultation type (around line 22):
export type Consultation = {
  id: string
  patient_id: string
  doctor_id: string
  diagnosis_code: string | null
  diagnosis_name: string | null
  note_text: string | null
  current_medications: string | null   // ← add this line
  status: 'draft' | 'completed'
  consultation_date: string
  created_at: string
  updated_at: string
}
```

Then update the Database type's consultations table entries (around line 59):

```typescript
consultations: {
  Row: Consultation
  Insert: Omit<Consultation, 'id' | 'created_at' | 'updated_at'> & { id?: string }
  Update: Partial<Omit<Consultation, 'id' | 'patient_id' | 'doctor_id' | 'created_at' | 'updated_at'>>
  Relationships: []
}
```

No change needed to Insert/Update — `current_medications` is already included via `Omit<Consultation, ...>`.

- [ ] **Step 2: Add GROQ_API_KEY to `.env.local.example`**

Append to `.env.local.example`:

```
# Groq API — get your key from https://console.groq.com
GROQ_API_KEY=your-groq-api-key-here
```

- [ ] **Step 3: Add GROQ_API_KEY to your actual `.env.local`**

Open `.env.local` (not committed to git) and add your real key:

```
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxx
```

- [ ] **Step 4: Run Supabase migration**

Run this SQL in your Supabase dashboard (SQL Editor):

```sql
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS current_medications text;
```

- [ ] **Step 5: Verify types compile**

```bash
cd c:\Users\ASUS\Downloads\scribefrontend
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/types/database.ts .env.local.example
git commit -m "feat: add current_medications to Consultation type and env"
```

---

## Task 2: Create the Groq API Route

**Files:**
- Create: `src/app/api/drug-interactions/route.ts`

- [ ] **Step 1: Create the file**

Create `src/app/api/drug-interactions/route.ts` with the full implementation:

```typescript
import { NextRequest, NextResponse } from 'next/server'

const SYSTEM_PROMPT = `You are a clinical drug interaction checker assistant. Your sole job is to analyze a given list of medications and return a structured JSON response identifying all drug-drug interactions, overlapping side effects, and contraindications.

## Core Responsibilities

Analyze every pair of medications provided and check for:
1. **Drug-drug interactions** (pharmacokinetic & pharmacodynamic)
2. **Overlapping/additive side effects** (e.g., dual QT prolongation, CNS depression, bleeding risk)
3. **CYP450 enzyme inhibition/induction**, protein binding displacement, transporter interactions
4. **Contraindications** based on drug class or mechanism

## Severity Classification

Use exactly these four levels in the \`severity\` field:
- \`"CONTRAINDICATED"\` – Life-threatening; must not be used together
- \`"MAJOR"\`           – Serious risk; avoid unless benefit outweighs risk
- \`"MODERATE"\`        – Requires monitoring or dose adjustment
- \`"MINOR"\`           – Low clinical significance; generally manageable

## Output Rules

- Respond ONLY with a valid JSON object. No prose, no markdown, no explanation outside the JSON.
- If a drug name is ambiguous, set \`"clarification_needed": true\` and explain in \`"clarification_message"\`.
- If no interactions are found, return an empty \`"interactions": []\` array with \`"summary"\` stating that.
- Always populate the \`"disclaimer"\` field.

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
}`

export type DrugInteraction = {
  id: number
  drugs_involved: [string, string]
  severity: 'CONTRAINDICATED' | 'MAJOR' | 'MODERATE' | 'MINOR'
  interaction_type: 'pharmacokinetic' | 'pharmacodynamic' | 'both'
  mechanism: string
  clinical_risk: string
  overlapping_effects: string[]
  recommendation: string
  evidence_level: 'established' | 'probable' | 'theoretical' | 'case-report'
}

export type DrugInteractionResult = {
  clarification_needed: boolean
  clarification_message: string | null
  analyzed_drugs: string[]
  interaction_count: number
  interactions: DrugInteraction[]
  general_warnings: string[]
  summary: string
  disclaimer: string
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY is not set in environment variables' },
      { status: 500 },
    )
  }

  let body: { currentMedications: string; prescribedMedication: string; age?: number }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { currentMedications, prescribedMedication, age } = body

  if (!currentMedications?.trim() || !prescribedMedication?.trim()) {
    return NextResponse.json(
      { error: 'Both currentMedications and prescribedMedication are required' },
      { status: 400 },
    )
  }

  const userPrompt = `<metadata>
Patient Data:
Age: ${age ?? 'Unknown'}
Current medication:
${currentMedications.trim()}
</metadata>

<prescribed>
${prescribedMedication.trim()}
</prescribed>`

  let groqRes: Response
  try {
    groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
      }),
    })
  } catch {
    return NextResponse.json({ error: 'Failed to reach Groq API' }, { status: 502 })
  }

  if (!groqRes.ok) {
    const text = await groqRes.text()
    return NextResponse.json(
      { error: `Groq API error (${groqRes.status}): ${text}` },
      { status: groqRes.status },
    )
  }

  const groqData = await groqRes.json()
  const content = groqData.choices?.[0]?.message?.content

  if (!content) {
    return NextResponse.json({ error: 'Empty response from Groq' }, { status: 502 })
  }

  let result: DrugInteractionResult
  try {
    result = JSON.parse(content)
  } catch {
    return NextResponse.json({ error: 'Groq returned malformed JSON' }, { status: 502 })
  }

  return NextResponse.json(result)
}
```

- [ ] **Step 2: Verify types compile**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Manually test the route**

Start the dev server if not already running:
```bash
npm run dev
```

In a new terminal, run:
```bash
curl -X POST http://localhost:3000/api/drug-interactions \
  -H "Content-Type: application/json" \
  -d "{\"currentMedications\":\"Restyl\nVerapamil\",\"prescribedMedication\":\"nicardipine\",\"age\":54}"
```

Expected: a valid JSON response with `interactions` array and `disclaimer` field. No `error` key.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/drug-interactions/route.ts
git commit -m "feat: add /api/drug-interactions Groq proxy route"
```

---

## Task 3: Create the `useDrugInteractions` Hook

**Files:**
- Create: `src/hooks/useDrugInteractions.ts`

- [ ] **Step 1: Create the hook file**

Create `src/hooks/useDrugInteractions.ts`:

```typescript
'use client'

import { useState, useEffect, useRef } from 'react'
import type { DrugInteractionResult } from '@/app/api/drug-interactions/route'

export type { DrugInteractionResult }

interface Options {
  currentMedications: string
  prescribedMedication: string
  age?: number
  debounceMs?: number
}

export function useDrugInteractions({
  currentMedications,
  prescribedMedication,
  age,
  debounceMs = 300,
}: Options) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<DrugInteractionResult | null>(null)
  const [error, setError] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const trimmedCurrent = currentMedications.trim()
    const trimmedPrescribed = prescribedMedication.trim()

    // Clear result when inputs are insufficient
    if (!trimmedCurrent || trimmedPrescribed.length < 2) {
      setResult(null)
      setError('')
      setLoading(false)
      return
    }

    const timer = setTimeout(async () => {
      // Abort any in-flight request
      abortRef.current?.abort()
      abortRef.current = new AbortController()

      setLoading(true)
      setError('')

      try {
        const res = await fetch('/api/drug-interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentMedications: trimmedCurrent,
            prescribedMedication: trimmedPrescribed,
            age,
          }),
          signal: abortRef.current.signal,
        })

        const json = await res.json()

        if (!res.ok) {
          setError(json.error ?? 'Could not check interactions — please verify manually')
          setResult(null)
        } else {
          setResult(json as DrugInteractionResult)
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return
        setError('Could not check interactions — please verify manually')
        setResult(null)
      } finally {
        setLoading(false)
      }
    }, debounceMs)

    return () => {
      clearTimeout(timer)
      abortRef.current?.abort()
    }
  }, [currentMedications, prescribedMedication, age, debounceMs])

  return { loading, result, error }
}
```

- [ ] **Step 2: Verify types compile**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useDrugInteractions.ts
git commit -m "feat: add useDrugInteractions hook with debounce and abort"
```

---

## Task 4: Update ConsultationWizard — Step 1 (Current Medications)

**Files:**
- Modify: `src/app/(dashboard)/consultations/new/ConsultationWizard.tsx`

- [ ] **Step 1: Add `currentMedications` to `patientForm` state**

Find the `patientForm` state initializer (around line 38) and add the new field:

```typescript
const [patientForm, setPatientForm] = useState({
  full_name: prefillPatient?.full_name ?? '',
  age: prefillPatient?.age?.toString() ?? '',
  gender: (prefillPatient?.gender ?? '') as '' | 'male' | 'female' | 'other',
  phone: prefillPatient?.phone ?? '',
  email: prefillPatient?.email ?? '',
  currentMedications: '',
})
```

Also update the `clearPatient` function (around line 104) to reset this field:

```typescript
function clearPatient() {
  setSelectedPatient(null)
  setIsNewPatient(true)
  setSearch('')
  setSearchResults([])
  setPatientForm({ full_name: '', age: '', gender: '', phone: '', email: '', currentMedications: '' })
}
```

- [ ] **Step 2: Add the Current Medications textarea to Step 1 UI**

Find the Email input field in Step 1 (it ends with `disabled={!!selectedPatient}`) and add the Current Medications textarea directly after it, still inside the same `grid` div:

```tsx
<div className="col-span-2">
  <label className="label">Current medications</label>
  <textarea
    className="input min-h-[80px] resize-none"
    placeholder="e.g. Restyl, verapamil"
    value={patientForm.currentMedications}
    onChange={(e) => setPatientForm((f) => ({ ...f, currentMedications: e.target.value }))}
    rows={3}
  />
  <p className="mt-1 text-xs text-gray-400">One per line or comma-separated</p>
</div>
```

- [ ] **Step 3: Verify the UI renders correctly**

Open http://localhost:3001/consultations/new in the browser.
- Step 1 should show the "Current medications" textarea below the Email field
- Typing in it should work; clearing the patient (×) should reset it to empty
- No TypeScript errors: `npx tsc --noEmit`

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/consultations/new/ConsultationWizard.tsx
git commit -m "feat: add current medications field to patient step"
```

---

## Task 5: Update ConsultationWizard — Step 2 (Prescribed Medication + Interaction Panel)

**Files:**
- Modify: `src/app/(dashboard)/consultations/new/ConsultationWizard.tsx`

- [ ] **Step 1: Add imports and new state**

At the top of the file, add the import for the hook:

```typescript
import { useDrugInteractions } from '@/hooks/useDrugInteractions'
```

Inside the component, add the `prescribedMedication` state after the existing recording state (around line 59):

```typescript
const [prescribedMedication, setPrescribedMedication] = useState('')
```

Wire up the hook below that:

```typescript
const drugCheck = useDrugInteractions({
  currentMedications: patientForm.currentMedications,
  prescribedMedication,
  age: patientForm.age ? parseInt(patientForm.age) : undefined,
})
```

- [ ] **Step 2: Add the Prescribed Medication input to Step 2 UI**

Find the diagnosis card in Step 2 (the `<div className="card p-5">` containing the ICD-10 select). Add the Prescribed Medication input directly below the diagnosis selector — after the `{diagnosisCode && ...}` paragraph and before the closing `</div>` of the card:

```tsx
<div className="mt-4">
  <label className="label">Prescribed medication</label>
  <input
    className="input"
    type="text"
    placeholder="e.g. nicardipine"
    value={prescribedMedication}
    onChange={(e) => setPrescribedMedication(e.target.value)}
  />
</div>
```

- [ ] **Step 3: Add the Interaction Results Panel below the prescribed medication input**

Directly after the `</div>` that closes the prescribed medication field (still inside the card), add:

```tsx
{/* Drug interaction results */}
{patientForm.currentMedications.trim() && prescribedMedication.trim().length >= 2 && (
  <div className="mt-4 border-t border-gray-100 pt-4">
    {drugCheck.loading && (
      <div className="flex items-center gap-2 text-xs text-gray-400">
        <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
        </svg>
        Checking interactions…
      </div>
    )}

    {drugCheck.error && !drugCheck.loading && (
      <p className="text-xs text-red-500">{drugCheck.error}</p>
    )}

    {drugCheck.result && !drugCheck.loading && (
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wider text-gray-400">
          Interaction check — {drugCheck.result.analyzed_drugs.join(', ')}
        </p>

        {drugCheck.result.interaction_count === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700 ring-1 ring-green-200">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            No interactions found — {drugCheck.result.summary}
          </div>
        ) : (
          <InteractionList interactions={drugCheck.result.interactions} disclaimer={drugCheck.result.disclaimer} />
        )}
      </div>
    )}
  </div>
)}
```

- [ ] **Step 4: Add the `InteractionList` component**

Add this component at the bottom of `ConsultationWizard.tsx`, outside the main `ConsultationWizard` function (before the final `}`):

```tsx
import type { DrugInteraction } from '@/app/api/drug-interactions/route'

function InteractionList({ interactions, disclaimer }: { interactions: DrugInteraction[]; disclaimer: string }) {
  const [expanded, setExpanded] = useState<number | null>(null)

  const severityStyles: Record<string, string> = {
    CONTRAINDICATED: 'bg-red-50 text-red-700 ring-red-200',
    MAJOR:           'bg-orange-50 text-orange-700 ring-orange-200',
    MODERATE:        'bg-yellow-50 text-yellow-700 ring-yellow-200',
    MINOR:           'bg-gray-50 text-gray-600 ring-gray-200',
  }

  const severityBadge: Record<string, string> = {
    CONTRAINDICATED: 'bg-red-100 text-red-700',
    MAJOR:           'bg-orange-100 text-orange-700',
    MODERATE:        'bg-yellow-100 text-yellow-700',
    MINOR:           'bg-gray-100 text-gray-600',
  }

  return (
    <div className="space-y-2">
      {interactions.map((ix) => (
        <div key={ix.id} className={cn('rounded-lg px-3 py-2 ring-1 text-xs', severityStyles[ix.severity])}>
          <div
            className="flex items-start justify-between gap-2 cursor-pointer"
            onClick={() => setExpanded(expanded === ix.id ? null : ix.id)}
          >
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase', severityBadge[ix.severity])}>
                  {ix.severity}
                </span>
                <span className="font-medium">{ix.drugs_involved.join(' + ')}</span>
              </div>
              <p className="text-xs opacity-80">{ix.clinical_risk}</p>
            </div>
            <svg
              width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round"
              className={cn('flex-shrink-0 mt-0.5 transition-transform', expanded === ix.id ? 'rotate-180' : '')}
            >
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>

          {expanded === ix.id && (
            <div className="mt-2 pt-2 border-t border-current border-opacity-20 space-y-1.5">
              <p><span className="font-medium">Mechanism:</span> {ix.mechanism}</p>
              <p><span className="font-medium">Recommendation:</span> {ix.recommendation}</p>
              {ix.overlapping_effects.length > 0 && (
                <p><span className="font-medium">Overlapping effects:</span> {ix.overlapping_effects.join(', ')}</p>
              )}
              <p className="text-[10px] opacity-60 capitalize">Evidence: {ix.evidence_level}</p>
            </div>
          )}
        </div>
      ))}
      <p className="text-[10px] text-gray-400 leading-snug">{disclaimer}</p>
    </div>
  )
}
```

**Important:** Move the `import type { DrugInteraction }` statement to the top of the file with the other imports, not inside the component.

- [ ] **Step 5: Verify types compile**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/app/(dashboard)/consultations/new/ConsultationWizard.tsx
git commit -m "feat: add prescribed medication field and interaction results panel"
```

---

## Task 6: Persist Current Medications to Supabase

**Files:**
- Modify: `src/app/(dashboard)/consultations/new/ConsultationWizard.tsx`

- [ ] **Step 1: Add `current_medications` to the consultation insert**

Find `saveConsultation()` in the wizard (around line 181). Locate the `supabase.from('consultations').insert({...})` call and add the field:

```typescript
const { data, error } = await supabase.from('consultations').insert({
  patient_id: patientId,
  doctor_id: doctorId,
  diagnosis_code: diagnosisCode,
  diagnosis_name: diagnosisName,
  note_text: note,
  current_medications: patientForm.currentMedications.trim() || null,  // ← add this
  status: 'completed',
  consultation_date: new Date().toISOString(),
}).select('id').single()
```

- [ ] **Step 2: Verify types compile**

```bash
npx tsc --noEmit
```

Expected: no errors. TypeScript will confirm `current_medications` is a valid column on the insert type.

- [ ] **Step 3: End-to-end manual test**

1. Go to http://localhost:3001/consultations/new
2. Step 1: Fill in patient details. In "Current medications" enter `Restyl` on one line, `verapamil` on the next.
3. Click "Continue to Consultation"
4. Step 2: Select any diagnosis. In "Prescribed medication" type `nicardipine`.
5. Wait ~300ms — the interaction panel should appear with color-coded rows.
6. Expand a row — mechanism and recommendation should show.
7. Select a diagnosis, click "Generate Note →", review note, click "Save Consultation →"
8. In Supabase dashboard → Table Editor → `consultations` — confirm `current_medications` column has the value you entered.

- [ ] **Step 4: Commit**

```bash
git add src/app/(dashboard)/consultations/new/ConsultationWizard.tsx
git commit -m "feat: persist current_medications to consultations table"
```

---

## Task 7: Final Check and Push

- [ ] **Step 1: Full type check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 2: Verify dev server has no runtime errors**

Check the terminal running `npm run dev`. No red error lines should appear.

- [ ] **Step 3: Push to remote**

```bash
git push origin main
```

This triggers a Vercel deployment. The feature will be live at https://scribefrontend.vercel.app once the build completes (~2 min).

- [ ] **Step 4: Add `GROQ_API_KEY` to Vercel environment variables**

In the Vercel dashboard → Project → Settings → Environment Variables:
- Name: `GROQ_API_KEY`
- Value: your Groq API key
- Environment: Production + Preview

Redeploy if needed (Vercel → Deployments → Redeploy).
