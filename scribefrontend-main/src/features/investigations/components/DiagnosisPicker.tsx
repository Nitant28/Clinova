'use client'

import DiagnosisSearch from './DiagnosisSearch'
import { differentialsFor } from '@/features/investigations/data/ent-differentials'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'

export type DiagnosisValue = {
  code: string
  name: string
  source: 'icd10cm_2022' | 'clinic_quick_pick' | null
  status: 'working' | 'confirmed' | null
}

/**
 * Clinician diagnosis selection. Options come from two governed sources:
 *  - the clinic's quick-pick list (each code verified against ICD-10-CM 2022 by a unit test), ordered
 *    by the symptoms the doctor confirmed — ordering only, never a recommendation;
 *  - the full ICD-10-CM 2022 catalogue search.
 * AI output is never written here; the doctor chooses and marks working vs confirmed.
 */
export default function DiagnosisPicker({
  region,
  symptomIds,
  value,
  onChange,
  disabled,
}: {
  region: 'ear' | 'nose' | 'throat' | null
  symptomIds: string[]
  value: DiagnosisValue
  onChange: (value: DiagnosisValue) => void
  disabled?: boolean
}) {
  const picks = region ? differentialsFor(region, symptomIds).slice(0, 8) : []

  return (
    <div className="space-y-4">
      {picks.length > 0 && (
        <fieldset disabled={disabled}>
          <legend className={ui.label}>Common {region} diagnoses (clinic quick-pick list)</legend>
          <div className="flex flex-wrap gap-1.5">
            {picks.map((dx) => {
              const selected = value.code === dx.icd10
              return (
                <button
                  key={dx.id}
                  type="button"
                  title={dx.explanation}
                  aria-pressed={selected}
                  onClick={() => onChange({ code: dx.icd10, name: dx.label, source: 'clinic_quick_pick', status: value.status ?? 'working' })}
                  className={cn(
                    'rounded-lg border px-2.5 py-1 text-xs transition',
                    selected
                      ? 'border-brand-600 bg-brand-600 font-semibold text-white shadow-sm'
                      : 'border-line-strong bg-white text-ink-soft hover:border-brand-200 hover:bg-brand-50/60 hover:text-brand-700',
                  )}
                >
                  {dx.label}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      <div>
        <label className={ui.label} htmlFor="dx-search">
          Search full ICD-10-CM catalogue
        </label>
        <DiagnosisSearch
          id="dx-search"
          value={value.code}
          name={value.name}
          region={region}
          disabled={disabled}
          onChange={(code, name) =>
            onChange(code ? { code, name, source: 'icd10cm_2022', status: value.status ?? 'working' } : { code: '', name: '', source: null, status: null })
          }
        />
      </div>

      {value.code && (
        <fieldset disabled={disabled} className="flex flex-wrap items-center gap-4">
          <legend className={ui.label}>Diagnosis status</legend>
          {(['working', 'confirmed'] as const).map((status) => (
            <label key={status} className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
              <input
                type="radio"
                name="diagnosis-status"
                checked={value.status === status}
                onChange={() => onChange({ ...value, status })}
                className="accent-brand-600"
              />
              {status === 'working' ? 'Working (provisional)' : 'Confirmed by clinician'}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}
