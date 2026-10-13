'use client'

import { useState } from 'react'
import { HistorySchema } from '@/features/questionnaire/schemas/types'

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

export default function HistoryReview({
  schema,
  detected,
  onConfirm,
  onChange,
  hideConfirmButton,
}: Props) {
  const detectedMap = new Map(detected.map((d) => [d.symptom_id, d]))

  const [checkedIds, setCheckedIds] = useState<Set<string>>(
    () => new Set(detected.map((d) => d.symptom_id)),
  )

  const [fieldValues, setFieldValues] = useState<Record<string, Record<string, string | null>>>(
    () => {
      const init: Record<string, Record<string, string | null>> = {}
      for (const d of detected) init[d.symptom_id] = { ...d.details }
      return init
    },
  )

  function buildVerified(
    checked: Set<string>,
    fields: Record<string, Record<string, string | null>>,
  ): DetectedSymptom[] {
    return schema.chief_complaints
      .filter((s) => checked.has(s.id))
      .map((s) => ({
        symptom_id: s.id,
        evidence: detectedMap.get(s.id)?.evidence ?? '',
        details: fields[s.id] ?? {},
      }))
  }

  function toggleSymptom(id: string) {
    let nextChecked: Set<string>
    let nextFields: Record<string, Record<string, string | null>>

    if (checkedIds.has(id)) {
      nextChecked = new Set(checkedIds)
      nextChecked.delete(id)
      nextFields = { ...fieldValues }
      delete nextFields[id]
    } else {
      nextChecked = new Set(checkedIds)
      nextChecked.add(id)
      const symptom = schema.chief_complaints.find((s) => s.id === id)
      nextFields = symptom
        ? { ...fieldValues, [id]: Object.fromEntries(symptom.details.map((f) => [f.id, null])) }
        : fieldValues
    }

    setCheckedIds(nextChecked)
    setFieldValues(nextFields)
    onChange?.(buildVerified(nextChecked, nextFields))
  }

  function handleSelectChange(symptomId: string, fieldId: string, selectValue: string) {
    const nextFields = { ...fieldValues, [symptomId]: { ...fieldValues[symptomId], [fieldId]: selectValue || null } }
    setFieldValues(nextFields)
    onChange?.(buildVerified(checkedIds, nextFields))
  }

  return (
    <div>
      <div className="card overflow-hidden mb-4">
        <div className="divide-y divide-gray-100">
          {schema.chief_complaints.map((symptom) => {
            const isChecked = checkedIds.has(symptom.id)
            const aiDetected = detectedMap.get(symptom.id)
            const currentFields = fieldValues[symptom.id] ?? {}

            return (
              <div key={symptom.id} className="px-5 py-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSymptom(symptom.id)}
                    className="mt-0.5 h-4 w-4 flex-shrink-0 cursor-pointer rounded border-gray-300 text-gray-900 accent-gray-900"
                  />
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-gray-900">{symptom.label}</span>
                    {aiDetected?.evidence && (
                      <p className="mt-0.5 text-xs text-gray-400">Selected from encounter transcript</p>
                    )}
                  </div>
                </label>

                {isChecked && symptom.details.length > 0 && (
                  <div className="mt-3 ml-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {symptom.details.map((field) => {
                      const currentVal = currentFields[field.id] ?? ''

                      return (
                        <div key={field.id}>
                          <label className="label">{field.label}</label>
                          {field.type === 'multi_select' ? (
                            <div className="flex flex-col gap-1.5 mt-1">
                              {field.options.map((opt) => {
                                const selected = currentVal
                                  ? currentVal.split(',').map((s) => s.trim()).includes(opt)
                                  : false
                                return (
                                  <label key={opt} className="flex items-center gap-2 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={selected}
                                      onChange={() => {
                                        const current = currentVal
                                          ? currentVal.split(',').map((s) => s.trim()).filter(Boolean)
                                          : []
                                        const next = selected
                                          ? current.filter((v) => v !== opt)
                                          : [...current, opt]
                                        const nextFields = {
                                          ...fieldValues,
                                          [symptom.id]: {
                                            ...fieldValues[symptom.id],
                                            [field.id]: next.length ? next.join(', ') : null,
                                          },
                                        }
                                        setFieldValues(nextFields)
                                        onChange?.(buildVerified(checkedIds, nextFields))
                                      }}
                                      className="h-3.5 w-3.5 flex-shrink-0 rounded border-gray-300 text-gray-900 accent-gray-900"
                                    />
                                    <span className="text-xs text-gray-700">{opt}</span>
                                  </label>
                                )
                              })}
                            </div>
                          ) : field.options.length === 0 ? null : (
                            <select
                              className="input"
                              value={currentVal}
                              onChange={(e) => handleSelectChange(symptom.id, field.id, e.target.value)}
                            >
                              <option value="">Select an option</option>
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {!hideConfirmButton && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onConfirm(buildVerified(checkedIds, fieldValues))}
            className="btn-primary w-full sm:w-auto"
          >
            Confirm history
          </button>
        </div>
      )}
    </div>
  )
}
