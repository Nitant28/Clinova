# AI Architecture

AI is an **untrusted dependency** of domain services. It is not the architecture.

---

## 1. WHAT are we changing?

Introduce **small provider interfaces** behind existing Sarvam / Groq / Gemini calls. Move prompts and retries out of Next route files into feature services. Distinguish **processing status** from **clinical emptiness**.

We will **not** build one god `AiService`.

---

## 2. WHY are we changing it?

Today a model ID change, a timeout policy, or a “was this validated?” question requires editing HTTP handlers that also do consent and JSON parsing. Vendor lock-in is copy-paste, not a seam.

Clinical safety requires a pipeline:

```
LLM → structured output → runtime validation → domain validation
  → normalization → provenance → rule checks → persist
```

Several paths skip most of those steps.

---

## 3. Current problem

| Capability | Provider | Gap |
|---|---|---|
| Speech-to-text | Sarvam | Coupled to route; audio not stored; full blob re-sent every 15s |
| History extraction | Groq 70B | `validate()` is good; **failure → `{ detected: [] }` HTTP 200** |
| Clinical analysis | Gemini Flash Lite | Unstructured Markdown; UI swallows errors |
| Note formatting | none | Misnamed as `/api/ai` |
| Drug interactions | Groq 8B | No schema validation; no auth; LLM is the checker |
| Comorbidity | Groq + FDA | Seeded `drug_disease_rules` unused; failure → `overall_safe: true` |
| Dosage inference | Groq 8B | **Writes inferred dosage into `medications`** |

Debug logger stores full prompts (PHI) in memory.

`GEMINI_API_KEY` is used but omitted from `.env.local.example`.

---

## 4. Alternatives considered

| Approach | Rejection |
|---|---|
| LangChain-style mega-framework | Hides the pipeline; hard to audit PHI |
| Single `complete(prompt)` wrapper | Encourages more unstructured calls |
| Replace Groq/Gemini now | Out of scope; behavior freeze |
| RAG over clinical notes | No corpus governance yet |
| Train/fine-tune in-repo | Explicitly forbidden |

**Selected:** per-capability interfaces + existing vendors as adapters.

---

## 5. WHY selected?

We already have **four different jobs** (STT, JSON extraction, multimodal generation, pharmacology narrative). One interface would be a lie. Four interfaces match the four jobs and make test doubles obvious.

History extraction already has the right *idea* (`validate` against ENT schemas). That pattern should spread; the failure mode should not.

---

## 6. Tradeoffs

- More types (`SpeechToTextProvider`, etc.) than a single client.
- Dual-running adapters during file moves.
- Rule engines (`drug_disease_rules`) are slower to author than LLM prompts — and that is the point for safety-critical flags.

---

## 7. Scalability

LLM calls are **latency- and cost-bound**, not 100k-row-bound.

- Autocomplete must not call Groq on every keystroke (dosage inference today does on cache miss).
- Long analysis/STT should become jobs with `PENDING|PROCESSING|COMPLETED|FAILED|RETRYING`.
- Do not hold serverless requests open for multi-image Gemini as volume grows.

Workers later: `workers/transcription`, `workers/ai`, `workers/ocr` as **in-process or queue-lite modules**, not Kafka.

---

## 8. Security

- Treat model output as attacker-controlled JSON/Markdown.
- Never persist model output into reference catalogs (`medications`).
- Never let model output be the only authority for contraindication (`overall_safe`).
- Consent: India STT (`ai_processing`) vs US Groq/Gemini (`cross_border_ai`) is already the right split — apply it consistently.
- Production logs: model name, latency, token counts, **hashes** — not transcripts or prompts.
- Provenance on any stored AI artifact: provider, model, temperature, schema version, validation result.

---

## 9. Testability

Keep three layers:

1. **Unit:** `validate()`, note builders, rule engines — no network.
2. **Smoke:** HTTP + mocked providers (today’s smoke tests).
3. **ai-evaluation (later):** frozen transcripts → expected symptoms; measure hallucination — never in CI against live Groq.

Do not assert “empty detected array” as the success path for provider failure; that test currently **locks in the unsafe behavior**. Changing it is a deliberate product+test change in the safety/summaries phase, not a silent drive-by.

---

## 10. Future ML/AI integration

New models plug in as adapters. New *capabilities* (OCR, document NER) get **new interfaces**, not new methods on a blob service.

AYUSH / other specialties add **schemas and rule packs**, not a different AI architecture.

---

## Target interfaces (conceptual)

```
lib/ai/types.ts
  SpeechToTextProvider
  ClinicalExtractionProvider
  ClinicalAnalysisProvider
  TextGenerationProvider   // only if we still need free-text; prefer not to

lib/ai/providers/sarvam-stt.ts
lib/ai/providers/groq-extraction.ts
lib/ai/providers/groq-json.ts
lib/ai/providers/gemini-analysis.ts
```

Feature services own medical prompts and post-conditions:

- `features/questionnaire/services/extractHistory.ts`
- `features/summaries/services/analyzeEncounter.ts`
- `features/safety/services/checkComorbidities.ts` — **rules first, LLM second, never LLM-only for “safe”**

### Required processing states

```
status: success | unavailable | invalid | failed
```

UI must show “extraction failed / unavailable” separately from “no symptoms mentioned.”

### Pipeline for any persistable AI output

1. Call provider (timeout, retry budget).
2. Parse JSON; on failure → `invalid` / `failed`, not empty success.
3. Runtime schema (field types, enums).
4. Domain schema (symptom ids, option lists, drug ids).
5. Normalize (duration buckets already exist).
6. Attach provenance.
7. Deterministic rules (e.g. `drug_disease_rules`) **override or gate** LLM flags.
8. Persist only after 3–7.

### Explicit non-goals

- No generic chat box in the clinician UI.
- No silent fallback that invents dosages.
- No claim of diagnostic autonomy.
