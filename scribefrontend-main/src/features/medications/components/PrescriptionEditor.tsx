'use client'

import { useState, type ReactNode } from 'react'
import MedicationAutocomplete, { type MedicationResult } from './MedicationAutocomplete'
import { ui } from '@/components/ui/clinical-theme'
import { cn } from '@/lib/utils'
import { ROUTE_OPTIONS, newPrescriptionItem, type PrescriptionItem } from '@/features/medications/prescription'

type DoseState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'none'; message: string }
  | { kind: 'blocked'; message: string }
  | { kind: 'ok'; label: string; dose: string; ruleId: string; warnings: string[]; approvedBy: string; source: string }
  | { kind: 'error'; message: string }

export default function PrescriptionEditor({
  patientId,
  items,
  onChange,
  disabled,
  renderItemAlerts,
  itemTone,
}: {
  patientId: string
  items: PrescriptionItem[]
  onChange: (items: PrescriptionItem[]) => void
  disabled?: boolean
  /** Medication-safety alerts for one medicine, shown directly under its dose/frequency fields. */
  renderItemAlerts?: (item: PrescriptionItem) => ReactNode
  /** Border colour of a medicine card by its most severe alert. */
  itemTone?: (item: PrescriptionItem) => 'high' | 'medium' | null
}) {
  const [weightKg, setWeightKg] = useState('')
  const [freeText, setFreeText] = useState('')
  const [dose, setDose] = useState<Record<string, DoseState>>({})

  function update(id: string, patch: Partial<PrescriptionItem>) {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  function add(med: MedicationResult) {
    onChange([
      ...items,
      newPrescriptionItem({ name: med.brand_name, composition: med.composition, manufacturer: med.manufacturer ?? null }),
    ])
  }

  function addFreeText() {
    const name = freeText.trim()
    if (!name) return
    onChange([...items, newPrescriptionItem({ name, catalogue: 'free_text' })])
    setFreeText('')
  }

  async function calculate(item: PrescriptionItem) {
    if (!item.composition) {
      setDose((d) => ({ ...d, [item.id]: { kind: 'none', message: 'No composition on record — enter the dose manually.' } }))
      return
    }
    setDose((d) => ({ ...d, [item.id]: { kind: 'loading' } }))
    try {
      const res = await fetch('/api/medications/dose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientId, composition: item.composition, weightKg: weightKg ? Number(weightKg) : null }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Dose calculation unavailable')
      if (json.status === 'no_rule') {
        setDose((d) => ({ ...d, [item.id]: { kind: 'none', message: json.reason } }))
      } else if (json.status === 'blocked') {
        setDose((d) => ({ ...d, [item.id]: { kind: 'blocked', message: json.reason } }))
      } else if (json.status === 'ok') {
        const amount = json.volumeMl !== null ? `${json.volumeMl} ml (${json.doseMg} mg)` : `${json.units} unit(s) (${json.doseMg} mg)`
        setDose((d) => ({
          ...d,
          [item.id]: {
            kind: 'ok',
            label: json.label,
            dose: amount,
            ruleId: json.ruleId,
            warnings: json.warnings ?? [],
            approvedBy: json.governance?.approvedBy ?? '',
            source: json.governance?.source ?? '',
          },
        }))
      }
    } catch (err) {
      setDose((d) => ({ ...d, [item.id]: { kind: 'error', message: err instanceof Error ? err.message : 'Dose calculation unavailable' } }))
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div>
          <label className={ui.label} htmlFor="rx-search">
            Add from medicine catalogue
          </label>
          <MedicationAutocomplete id="rx-search" onSelect={add} disabled={disabled} />
        </div>
        <div>
          <label className={ui.label} htmlFor="rx-weight">
            Weight (kg) for dose rules
          </label>
          <input
            id="rx-weight"
            className={cn(ui.input, 'sm:w-36')}
            inputMode="decimal"
            type="number"
            min={0.5}
            max={350}
            step={0.1}
            value={weightKg}
            disabled={disabled}
            placeholder="Measured today"
            onChange={(e) => setWeightKg(e.target.value)}
          />
        </div>
      </div>

      <div className="flex gap-2">
        <input
          className={ui.input}
          value={freeText}
          disabled={disabled}
          placeholder="Not in catalogue? Type the medicine name"
          aria-label="Unlisted medicine name"
          onChange={(e) => setFreeText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addFreeText()
            }
          }}
        />
        <button type="button" className={ui.btnSecondary} onClick={addFreeText} disabled={disabled || !freeText.trim()}>
          Add
        </button>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong bg-surface-raised p-4 text-center text-xs text-muted">No medications prescribed.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const state = dose[item.id] ?? { kind: 'idle' }
            const incomplete = !item.dose.trim() || !item.frequency.trim()
            return (
              <li
                key={item.id}
                className={cn(
                  'rounded-xl border bg-surface-raised p-3.5',
                  itemTone?.(item) === 'high' ? 'border-rose-300 ring-1 ring-rose-200' : itemTone?.(item) === 'medium' ? 'border-amber-300' : 'border-line',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{item.name}</p>
                    {item.composition && <p className="font-mono text-[11px] text-muted">{item.composition}</p>}
                    <p className="mt-0.5 text-[10px] text-muted">
                      {item.catalogue === 'free_text' ? 'Entered manually (not in catalogue)' : 'Indian medicines catalogue'}
                      {item.dose_source.startsWith('rule:') ? ' · dose from approved rule' : ''}
                    </p>
                  </div>
                  {!disabled && (
                    <button
                      type="button"
                      className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      onClick={() => onChange(items.filter((i) => i.id !== item.id))}
                      aria-label={`Remove ${item.name}`}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <input
                    className={ui.input}
                    value={item.dose}
                    disabled={disabled}
                    placeholder="Dose *"
                    aria-label={`Dose for ${item.name}`}
                    onChange={(e) => update(item.id, { dose: e.target.value, dose_source: 'clinician' })}
                  />
                  <select
                    className={ui.input}
                    value={item.route}
                    disabled={disabled}
                    aria-label={`Route for ${item.name}`}
                    onChange={(e) => update(item.id, { route: e.target.value })}
                  >
                    <option value="">Route</option>
                    {ROUTE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <input
                    className={ui.input}
                    value={item.frequency}
                    disabled={disabled}
                    placeholder="Frequency *"
                    aria-label={`Frequency for ${item.name}`}
                    onChange={(e) => update(item.id, { frequency: e.target.value })}
                  />
                  <input
                    className={ui.input}
                    value={item.duration}
                    disabled={disabled}
                    placeholder="Duration"
                    aria-label={`Duration for ${item.name}`}
                    onChange={(e) => update(item.id, { duration: e.target.value })}
                  />
                  <input
                    className={ui.input}
                    value={item.instructions}
                    disabled={disabled}
                    placeholder="Instructions"
                    aria-label={`Instructions for ${item.name}`}
                    onChange={(e) => update(item.id, { instructions: e.target.value })}
                  />
                </div>

                {renderItemAlerts?.(item)}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!disabled && (
                    <button type="button" className={ui.btnGhost} onClick={() => calculate(item)} disabled={state.kind === 'loading'}>
                      {state.kind === 'loading' ? 'Checking dosing rules…' : 'Calculate dose from approved rule'}
                    </button>
                  )}
                  {incomplete && <span className="text-[11px] font-medium text-amber-700">Dose and frequency are required before signing.</span>}
                </div>

                {(state.kind === 'none' || state.kind === 'blocked' || state.kind === 'error') && (
                  <p className={cn('mt-2 text-xs', state.kind === 'none' ? 'text-muted' : 'text-amber-800')}>{state.message}</p>
                )}
                {state.kind === 'ok' && (
                  <div className={cn(ui.alertWarn, 'mt-2 space-y-1 text-xs')}>
                    <p className="font-semibold">Suggestion — verify before prescribing: {state.label}</p>
                    <p className="text-amber-800/80">
                      Rule {state.ruleId} · approved by {state.approvedBy} · {state.source}
                    </p>
                    {state.warnings.map((w) => (
                      <p key={w}>⚠ {w}</p>
                    ))}
                    {!disabled && (
                      <button
                        type="button"
                        className={cn(ui.btnSecondary, 'mt-1 px-3 py-1 text-xs')}
                        onClick={() => update(item.id, { dose: state.dose, dose_source: `rule:${state.ruleId}` })}
                      >
                        Use suggestion
                      </button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
