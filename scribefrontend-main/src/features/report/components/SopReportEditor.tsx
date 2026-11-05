'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, ClipboardList, FlaskConical, HeartPulse, MessageSquareQuote, Pill, Search, ShieldAlert, Stethoscope, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import DiagnosisSearch from '@/features/investigations/components/DiagnosisSearch'
import PrescriptionEditor from '@/features/medications/components/PrescriptionEditor'
import { ItemSafetyAlerts, SafetySummary, alertsForItem } from '@/features/medications/safety/components/SafetyAlerts'
import type { SafetyAlert } from '@/features/medications/safety/engine'
import type { SafetyResult } from '@/features/medications/safety/server'
import { ENT_DIFFERENTIALS } from '@/features/investigations/data/ent-differentials'
import OptionCombobox, { type RemoteSource } from './OptionCombobox'
import { COMMON_CONDITIONS } from '@/features/intake/conditions'
import {
  ADVICE_OPTIONS,
  EXAMINATION_OPTIONS,
  FOLLOW_UP_OPTIONS,
  FOLLOW_UP_SPECIALTIES,
  INVESTIGATION_OPTIONS,
  PAST_HISTORY_OPTIONS,
  PROCEDURE_OPTIONS,
  RED_FLAG_OPTIONS,
  formatIcd10,
  type ItemSource,
  type MedicationStatus,
  type ReportItem,
  type SopReport,
} from '../sop'

type ListKey = 'chief_complaints' | 'past_history' | 'examination' | 'investigations' | 'procedures' | 'advice' | 'red_flags'

/** Common ENT diagnoses (each code verified against ICD-10-CM 2022 by a unit test), de-duplicated by label. */
const COMMON_DIAGNOSES = Array.from(new Map(ENT_DIFFERENTIALS.map((d) => [d.label, d.icd10])).entries())
const COMMON_DIAGNOSIS_LABELS = COMMON_DIAGNOSES.map(([label]) => label)

const SOURCE_LABEL: Record<ItemSource, string> = { transcript: 'From conversation', intake: 'From check-in', doctor: 'Added by you' }
const SOURCE_CHIP: Record<ItemSource, string> = { transcript: ui.chipAi, intake: ui.chipPatient, doctor: ui.chipDoctor }

function SourceChip({ source, evidence }: { source: ItemSource; evidence?: string | null }) {
  return (
    <span className={cn(ui.chip, SOURCE_CHIP[source], 'shrink-0')} title={evidence ? `“${evidence}”` : undefined}>
      {SOURCE_LABEL[source]}
    </span>
  )
}

function Badge({ required }: { required: boolean }) {
  return required ? (
    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-700 ring-1 ring-inset ring-rose-200">Required</span>
  ) : (
    <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 ring-1 ring-inset ring-slate-200">Optional</span>
  )
}

function Field({
  title,
  required,
  missing,
  children,
}: {
  title: string
  required: boolean
  missing?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn('rounded-xl border p-4 transition', missing ? 'border-rose-200 bg-rose-50/30' : 'border-line bg-white')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">{title}</h4>
        <Badge required={required} />
      </div>
      {children}
    </div>
  )
}

function ItemList({ items, onRemove, disabled }: { items: ReportItem[]; onRemove: (index: number) => void; disabled?: boolean }) {
  if (!items.length) return null
  return (
    <ul className="mb-3 space-y-1.5">
      {items.map((item, i) => (
        <li key={`${item.text}-${i}`} className="flex items-start gap-2 rounded-lg bg-surface-raised px-3 py-2 text-sm">
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-ink">{item.text}</p>
            {item.evidence && <p className="mt-0.5 truncate text-[11px] italic text-muted">&ldquo;{item.evidence}&rdquo;</p>}
          </div>
          <SourceChip source={item.source} evidence={item.evidence} />
          {!disabled && (
            <button type="button" onClick={() => onRemove(i)} className="rounded p-0.5 text-subtle hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${item.text}`}>
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

const NO_SPECIALTY = new Set(['No follow-up needed'])

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Follow-up as a timeframe from the list or a specific date (and time), and with which specialty. */
function FollowUpPicker({ department, onPick }: { department: string; onPick: (text: string) => void }) {
  const specialties = [department, ...FOLLOW_UP_SPECIALTIES]
  const [specialty, setSpecialty] = useState(specialties[0])
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const withSpecialty = (text: string) => (NO_SPECIALTY.has(text) ? text : `${text} — ${specialty}`)
  function pickDate() {
    if (!date) return
    const day = new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    const at = time ? ` at ${new Date(`${date}T${time}`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : ''
    onPick(withSpecialty(`Review on ${day}${at}`))
  }
  return (
    <div className="space-y-2.5">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
        <OptionCombobox options={FOLLOW_UP_OPTIONS} label="Follow-up plan" placeholder="Select a timeframe, e.g. Review after 1 week" onPick={(t) => onPick(withSpecialty(t))} />
        <select aria-label="Follow-up with" className={cn(ui.input, 'h-10 text-sm')} value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
          {specialties.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>or on a specific date</span>
        <input
          type="date"
          aria-label="Follow-up date"
          min={localDate()}
          className="h-9 rounded-lg border border-line-strong bg-white px-2 text-sm text-ink"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <input
          type="time"
          aria-label="Follow-up time"
          className="h-9 rounded-lg border border-line-strong bg-white px-2 text-sm text-ink"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <button type="button" className={cn(ui.btnSecondary, 'btn-sm')} disabled={!date} onClick={pickDate}>
          Set date
        </button>
      </div>
    </div>
  )
}

function Section({ n, title, icon: Icon, optional, children }: { n: number; title: string; icon: typeof Stethoscope; optional?: boolean; children: React.ReactNode }) {
  return (
    <section className={ui.panel} aria-labelledby={`sop-${n}`}>
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Section {n}</p>
          <h3 id={`sop-${n}`} className={ui.panelTitle}>
            {title}
          </h3>
        </div>
        {optional && <Badge required={false} />}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

export type AdministrativeInfo = {
  patientName: string
  ageLabel: string | null
  gender: string | null
  patientId: string | null
  phone: string | null
  allergies: string | null
  encounterLabel: string
  department: string
  consultant: string
}

export default function SopReportEditor({
  report,
  onChange,
  patientId,
  admin,
  missing,
  disabled,
  signOff,
  safety,
}: {
  report: SopReport
  onChange: (next: SopReport) => void
  patientId: string
  admin: AdministrativeInfo
  /** Required sections not yet filled (highlighted). */
  missing: string[]
  disabled?: boolean
  /** Signature & registration block, rendered at the end of section 5. */
  signOff?: React.ReactNode
  /** Live medication-safety check of the prescription pad. */
  safety?: { result: SafetyResult | null; checking: boolean; error: string | null; unresolved: number }
}) {
  const [icdOpen, setIcdOpen] = useState(false)
  const set = (patch: Partial<SopReport>) => onChange({ ...report, ...patch })
  const addTo = (key: ListKey, text: string) => {
    if (report[key].some((i) => i.text.toLowerCase() === text.toLowerCase())) return
    set({ [key]: [...report[key], { text, source: 'doctor' as const, evidence: null }] } as Partial<SopReport>)
  }
  const removeFrom = (key: ListKey, index: number) => set({ [key]: report[key].filter((_, i) => i !== index) } as Partial<SopReport>)
  const texts = (key: ListKey) => report[key].map((i) => i.text)
  const dxNames = useMemo(() => report.diagnoses.map((d) => d.name), [report.diagnoses])

  function justify(alert: SafetyAlert, reason: string) {
    const rest = report.safety_overrides.filter((o) => o.alert_id !== alert.id)
    set({ safety_overrides: reason.trim() ? [...rest, { alert_id: alert.id, title: alert.title, reason: reason.slice(0, 400) }] : rest })
  }

  function addDiagnosis(name: string, code: string | null) {
    if (report.diagnoses.some((d) => (code && d.code === code) || d.name.toLowerCase() === name.toLowerCase())) return
    set({ diagnoses: [...report.diagnoses, { name, code, status: 'provisional', source: 'doctor', evidence: null }] })
  }

  const list = (key: ListKey, options: string[], placeholder: string, label: string, source?: RemoteSource) => (
    <>
      <ItemList items={report[key]} onRemove={(i) => removeFrom(key, i)} disabled={disabled} />
      {!disabled && (
        <OptionCombobox options={options} source={source} exclude={texts(key)} onPick={(v) => addTo(key, v)} placeholder={placeholder} label={label} />
      )}
    </>
  )

  return (
    <div className="space-y-5">
      <Section n={1} title="Administrative & demographics" icon={ClipboardList}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line bg-surface-raised p-4 text-sm 2xl:grid-cols-4">
          {[
            ['Patient', admin.patientName],
            ['Age · Gender', [admin.ageLabel, admin.gender ? admin.gender.charAt(0).toUpperCase() + admin.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'],
            ['Patient ID', admin.patientId ?? '—'],
            ['Phone', admin.phone ?? '—'],
            ['Date & time', admin.encounterLabel],
            ['Department', admin.department],
            ['Treating consultant', admin.consultant],
            ['Allergies', admin.allergies || 'None reported'],
          ].map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[11px] font-medium text-muted">{k}</dt>
              <dd className={cn('truncate font-medium', k === 'Allergies' && admin.allergies ? 'text-rose-700' : 'text-ink')}>{v}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section n={2} title="Clinical presentation" icon={Stethoscope}>
        <Field title="Chief complaint" required missing={missing.includes('chief_complaints')}>
          {list('chief_complaints', COMMON_CONDITIONS, 'Search any condition, e.g. co → Cough', 'Add chief complaint', 'conditions')}
        </Field>
        <Field title="Past history" required={false}>
          {list('past_history', PAST_HISTORY_OPTIONS, 'Search any condition, e.g. Diabetes', 'Add past history', 'conditions')}
        </Field>
        <Field title="Physical examination" required={false}>
          {list('examination', EXAMINATION_OPTIONS, 'Search findings, e.g. Tonsils enlarged', 'Add examination finding')}
        </Field>
        <Field title="Provisional / final diagnosis" required missing={missing.includes('diagnoses')}>
          {report.diagnoses.length > 0 && (
            <ul className="mb-3 space-y-1.5">
              {report.diagnoses.map((d, i) => (
                <li key={`${d.name}-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-raised px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 font-semibold text-ink">
                    {d.name}
                    {d.code && <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-brand-700">{formatIcd10(d.code)}</span>}
                  </span>
                  <SourceChip source={d.source} evidence={d.evidence} />
                  <div className="flex overflow-hidden rounded-lg border border-line-strong text-[11px] font-semibold" role="group" aria-label={`Status of ${d.name}`}>
                    {(['provisional', 'final'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={disabled}
                        aria-pressed={d.status === s}
                        onClick={() => set({ diagnoses: report.diagnoses.map((x, j) => (j === i ? { ...x, status: s } : x)) })}
                        className={cn('px-2.5 py-1 capitalize transition', d.status === s ? 'bg-brand-600 text-white' : 'bg-white text-ink-soft hover:bg-brand-50')}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => set({ diagnoses: report.diagnoses.filter((_, j) => j !== i) })}
                      className="rounded p-0.5 text-subtle hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove ${d.name}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!disabled && (
            <div className="space-y-2">
              <OptionCombobox
                options={COMMON_DIAGNOSIS_LABELS}
                exclude={dxNames}
                label="Add diagnosis"
                placeholder="Search common ENT diagnoses, e.g. Otitis"
                onPick={(name) => addDiagnosis(name, COMMON_DIAGNOSES.find(([l]) => l === name)?.[1] ?? null)}
              />
              {icdOpen ? (
                <DiagnosisSearch
                  id="sop-icd"
                  value=""
                  name=""
                  onChange={(code, name) => {
                    if (code) {
                      addDiagnosis(name, code)
                      setIcdOpen(false)
                    }
                  }}
                />
              ) : (
                <button type="button" className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-900" onClick={() => setIcdOpen(true)}>
                  <Search className="h-3.5 w-3.5" aria-hidden />
                  Search the full ICD-10 catalogue
                </button>
              )}
            </div>
          )}
        </Field>
      </Section>

      <Section n={3} title="Interventions & results" icon={FlaskConical} optional>
        <Field title="Investigations reviewed / ordered" required={false}>
          {list('investigations', INVESTIGATION_OPTIONS, 'Search tests, e.g. Audiometry', 'Add investigation')}
        </Field>
        <Field title="Procedures performed" required={false}>
          {list('procedures', PROCEDURE_OPTIONS, 'Search procedures, e.g. Wax removal', 'Add procedure')}
        </Field>
      </Section>

      <Section n={4} title="Plan of care" icon={Pill}>
        <Field title="Medication reconciliation" required={false}>
          {report.current_medications.length > 0 ? (
            <ul className="mb-3 space-y-1.5">
              {report.current_medications.map((m, i) => (
                <li
                  key={`${m.text}-${i}`}
                  className={cn(
                    'flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm',
                    m.status === 'stopped' ? 'bg-rose-50 ring-1 ring-inset ring-rose-200' : m.status === 'changed' ? 'bg-amber-50 ring-1 ring-inset ring-amber-200' : 'bg-surface-raised',
                  )}
                >
                  <span className={cn('min-w-0 flex-1 text-ink', m.status === 'stopped' && 'line-through decoration-rose-400')}>{m.text}</span>
                  <SourceChip source={m.source} evidence={m.evidence} />
                  <select
                    aria-label={`Status of ${m.text}`}
                    className="h-8 rounded-lg border border-line-strong bg-white px-2 text-xs font-semibold text-ink"
                    value={m.status}
                    disabled={disabled}
                    onChange={(e) =>
                      set({ current_medications: report.current_medications.map((x, j) => (j === i ? { ...x, status: e.target.value as MedicationStatus } : x)) })
                    }
                  >
                    <option value="continue">Continue</option>
                    <option value="changed">Changed</option>
                    <option value="stopped">Stopped</option>
                  </select>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => set({ current_medications: report.current_medications.filter((_, j) => j !== i) })}
                      className="rounded p-0.5 text-subtle hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove ${m.text}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-xs text-muted">No current medicines reported.</p>
          )}
          {!disabled && (
            <OptionCombobox
              options={[]}
              source="medicines"
              exclude={report.current_medications.map((m) => m.text)}
              label="Add current medicine"
              placeholder="Search the medicine catalogue, e.g. Crocin"
              onPick={(text) => set({ current_medications: [...report.current_medications, { text, status: 'continue', source: 'doctor', evidence: null }] })}
            />
          )}
        </Field>

        <Field title="Prescription (drug, dose, frequency, route, duration)" required missing={missing.includes('prescriptions')}>
          {!report.no_medication && report.prescriptions.length > 0 && safety && (
            <SafetySummary result={safety.result} checking={safety.checking} error={safety.error} unresolved={safety.unresolved} />
          )}
          {!report.no_medication && (
            <PrescriptionEditor
              patientId={patientId}
              items={report.prescriptions}
              onChange={(prescriptions) => set({ prescriptions })}
              disabled={disabled}
              renderItemAlerts={(item) => (
                <ItemSafetyAlerts itemId={item.id} result={safety?.result ?? null} overrides={report.safety_overrides} onJustify={justify} disabled={disabled} />
              )}
              itemTone={(item) => {
                const alerts = alertsForItem(safety?.result ?? null, item.id)
                return alerts.some((a) => a.severity === 'HIGH') ? 'high' : alerts.some((a) => a.severity === 'MEDIUM') ? 'medium' : null
              }}
            />
          )}
          <label className={cn('mt-3 flex cursor-pointer items-center gap-2 text-sm', report.no_medication ? 'font-semibold text-ink' : 'text-ink-soft')}>
            <input
              type="checkbox"
              className="h-4 w-4 rounded accent-brand-600"
              checked={report.no_medication}
              disabled={disabled || report.prescriptions.length > 0}
              onChange={(e) => set({ no_medication: e.target.checked })}
            />
            No medicines prescribed at this visit
          </label>
        </Field>

        <Field title="Advice & diet" required={false}>
          {list('advice', ADVICE_OPTIONS, 'Search advice, e.g. Steam inhalation', 'Add advice')}
        </Field>

        <Field title="Follow-up plan" required missing={missing.includes('follow_up')}>
          {report.follow_up ? (
            <div className="flex items-center gap-2 rounded-lg bg-surface-raised px-3 py-2 text-sm">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
              <span className="min-w-0 flex-1 font-medium text-ink">{report.follow_up.text}</span>
              <SourceChip source={report.follow_up.source} evidence={report.follow_up.evidence} />
              {!disabled && (
                <button type="button" onClick={() => set({ follow_up: null })} className="rounded p-0.5 text-subtle hover:bg-rose-50 hover:text-rose-600" aria-label="Change follow-up">
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </div>
          ) : (
            !disabled && <FollowUpPicker department={admin.department} onPick={(text) => set({ follow_up: { text, source: 'doctor', evidence: null } })} />
          )}
        </Field>
      </Section>

      <Section n={5} title="Safety & sign-off" icon={ShieldAlert}>
        <Field title="Red flags — when to seek urgent care" required={false}>
          {list('red_flags', RED_FLAG_OPTIONS, 'Search warnings, e.g. Difficulty breathing', 'Add red flag')}
        </Field>
        {signOff}
      </Section>
    </div>
  )
}

export function TranscriptHint({ hasTranscript, aiUsed }: { hasTranscript: boolean; aiUsed: boolean }) {
  if (!hasTranscript) {
    return (
      <p className={cn(ui.alertInfo, 'flex items-start gap-2')}>
        <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        No recording for this visit — complete the report using the dropdowns.
      </p>
    )
  }
  return aiUsed ? (
    <p className={cn(ui.alertInfo, 'flex items-start gap-2')}>
      <HeartPulse className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      Filed from the conversation. Every item quotes what was said — hover a chip to see it. Review, then add anything that was missed.
    </p>
  ) : (
    <p className={cn(ui.alertWarn, 'flex items-start gap-2')}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      The conversation could not be filed automatically. Use the transcript and the dropdowns to complete the report.
    </p>
  )
}
