Canonical Indian medicines catalog. `indian_medicines.csv` is the source for `/api/medications/search`
(`src/features/medications/catalogue.ts`). Discontinued and non-allopathic rows are excluded at load time.
The dataset has brand, manufacturer, pack and composition only — **no dosing data** — so search results
never carry a default dose, frequency or duration.

`indian_medicine_data.csv` was a byte-identical duplicate and was removed.

## Dose-calculation rules (`dosing-rules.json`)

Ships **empty**. The prescription editor shows "No approved dosing rule — enter the dose manually" until a
clinical owner adds rules. A rule is ignored unless it passes `validateRule` in
`src/features/medications/dosing/engine.ts`, which requires:

- a single active ingredient and an exact product strength (mg, or mg per ml for liquids);
- an explicit basis (`mg_per_kg` or `fixed_mg`), `timesPerDay`, `maxSingleDoseMg`, `maxDailyDoseMg`;
- `requires: ["weight"]` for weight-based rules, plus any age/weight bounds;
- `governance.approvedBy`, `governance.approvedAt` (ISO date) and `governance.source` (guideline/formulary reference).

Schema (values below are placeholders, not clinical guidance):

```json
{
  "id": "example-rule-id",
  "ingredients": ["<ingredient>"],
  "route": "oral",
  "formulation": { "form": "liquid", "strengthMg": 0, "perVolumeMl": 0 },
  "dose": { "mode": "mg_per_kg", "mgPerKg": 0 },
  "frequency": { "timesPerDay": 0, "label": "<e.g. every 6 hours>" },
  "limits": { "maxSingleDoseMg": 0, "maxDailyDoseMg": 0, "minAgeMonths": 0 },
  "rounding": { "volumeMl": 0.5 },
  "requires": ["weight"],
  "contraindicationNotes": [],
  "governance": { "approvedBy": "<name, role>", "approvedAt": "YYYY-MM-DD", "source": "<reference>", "reviewDue": "YYYY-MM-DD" }
}
```

Combination products are never auto-matched. Calculated values are displayed as suggestions and are only
copied into a prescription when the doctor clicks "Use suggestion"; the row then records `dose_source: "rule:<id>"`.
