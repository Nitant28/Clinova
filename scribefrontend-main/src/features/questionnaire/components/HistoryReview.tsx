'use client'

import { useState } from 'react'
import { HistorySchema } from '@/features/questionnaire/schemas/types'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'

interface DetectedSymptom {
  symptom_id: string
  evidence: string
  details: Record<string, string | null>
}

interface Props {
  schema: HistorySchema
  detected: DetectedSymptom[]
  onConfirm: (verified: DetectedSymptom[]) => void
  onChange?: (verified: DetectedSymptom[]) => void
  hideConfirmButton?: boolean
}

/**
 * Doctor-confirmed structured history. AI-detected items arrive pre-ticked with their verbatim
 * transcript quote; nothing is kept unless it stays ticked. Empty details mean "not stated".
 */
export default function HistoryReview({ schema, detected, onConfirm, onChange, hideConfirmButton }: Props) {
  const detectedMap = new Map(detected.map((d) => [d.symptom_id, d]))

  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set(detected.map((d) => d.symptom_id)))

  const [fieldValues, setFieldValues] = useState<Record<string, Record<string, string | null>>>(() => {
    const init: Record<string, Record<string, string | null>> = {}
    for (const d of detected) init[d.symptom_id] = { ...d.details }
    return init
  })

  function buildVerified(checked: Set<string>, fields: Record<string, Record<string, string | null>>): DetectedSymptom[] {
    return schema.chief_complaints
      .filter((s) => checked.has(s.id))
      .map((s) => ({
        symptom_id: s.id,
        evidence: detectedMap.get(s.id)?.evidence ?? '',
        details: fields[s.id] ?? {},
      }))
  }

  function toggleSymptom(id: string) {
    const nextChecked = new Set(checkedIds)
    let nextFields: Record<string, Record<string, string | null>>
    if (checkedIds.has(id)) {
      nextChecked.delete(id)
      nextFields = { ...fieldValues }
      delete nextFields[id]
    } else {
      nextChecked.add(id)
      const symptom = schema.chief_complaints.find((s) => s.id === id)
      nextFields = symptom ? { ...fieldValues, [id]: Object.fromEntries(symptom.details.map((f) => [f.id, null])) } : fieldValues
    }
    setCheckedIds(nextChecked)
    setFieldValues(nextFields)
    onChange?.(buildVerified(nextChecked, nextFields))
  }

  function setField(symptomId: string, fieldId: string, value: string | null) {
    const nextFields = { ...fieldValues, [symptomId]: { ...fieldValues[symptomId], [fieldId]: value } }
    setFieldValues(nextFields)
    onChange?.(buildVerified(checkedIds, nextFields))
  }

  return (
    <div>
      <ul className={cn(ui.panel, 'mb-4 divide-y divide-line p-0')}>
        {schema.chief_complaints.map((symptom) => {
          const isChecked = checkedIds.has(symptom.id)
          const aiDetected = detectedMap.get(symptom.id)
          const currentFields = fieldValues[symptom.id] ?? {}

          return (
            <li key={symptom.id} className="px-5 py-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleSymptom(symptom.id)}
                  className="mt-0.5 h-4 w-4 flex-shrink-0 cursor-pointer accent-brand-600"
                />
                <div className="min-w-0">
                  <span className="text-sm font-medium text-ink">{symptom.label}</span>
                  {aiDetected?.evidence && (
                    <p className="mt-1 text-xs text-muted">
                      <span className={cn(ui.chip, ui.chipAi, 'mr-1.5')}>AI from transcript</span>
                      &ldquo;{aiDetected.evidence}&rdquo;
                    </p>
                  )}
                </div>
              </label>

              {isChecked && symptom.details.length > 0 && (
                <div className="ml-7 mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {symptom.details.map((field) => {
                    const currentVal = currentFields[field.id] ?? ''
                    const fieldId = `hx-${symptom.id}-${field.id}`
                    return (
                      <div key={field.id}>
                        {field.type === 'multi_select' ? (
                          <fieldset>
                            <legend className={ui.label}>{field.label}</legend>
                            <div className="mt-1 flex flex-col gap-1.5">
                              {field.options.map((opt) => {
                                const current = currentVal ? currentVal.split(',').map((s) => s.trim()).filter(Boolean) : []
                                const selected = current.includes(opt)
                                return (
                                  <label key={opt} className="flex cursor-pointer items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={selected}
                                      onChange={() => {
                                        const next = selected ? current.filter((v) => v !== opt) : [...current, opt]
                                        setField(symptom.id, field.id, next.length ? next.join(', ') : null)
                                      }}
                                      className="h-3.5 w-3.5 flex-shrink-0 accent-brand-600"
                                    />
                                    <span className="text-xs text-ink-soft">{opt}</span>
                                  </label>
                                )
                              })}
                            </div>
                          </fieldset>
                        ) : field.options.length === 0 ? null : (
                          <>
                            <label htmlFor={fieldId} className={ui.label}>
                              {field.label}
                            </label>
                            <select
                              id={fieldId}
                              className={ui.input}
                              value={currentVal}
                              onChange={(e) => setField(symptom.id, field.id, e.target.value || null)}
                            >
                              <option value="">Not stated</option>
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {!hideConfirmButton && (
        <div className="flex justify-end">
          <button type="button" onClick={() => onConfirm(buildVerified(checkedIds, fieldValues))} className={cn(ui.btnPrimary, 'w-full sm:w-auto')}>
            Confirm history
          </button>
        </div>
      )}
    </div>
  )
}
