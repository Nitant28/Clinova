'use client'

import { MIN_DOB, ageFromDob, todayIsoDate } from '@/lib/clinical/age'
import { ui } from '@/components/ui/clinical-theme'

/** Date-of-birth input. Age is shown as a derived, read-only hint — it is never typed in or stored. */
export default function DobField({
  id,
  value,
  onChange,
  required = true,
  label = 'Date of birth',
  variant = 'brand',
}: {
  id: string
  value: string
  onChange: (value: string) => void
  required?: boolean
  label?: string
  /** 'brand' = light forms (globals .input/.label); 'clinical' = dark consultation surfaces. */
  variant?: 'brand' | 'clinical'
}) {
  const derived = ageFromDob(value)
  const hint = derived
    ? `Age ${derived.years >= 2 ? `${derived.years} years` : `${derived.years * 12 + derived.months} months`} (calculated)`
    : 'Age is calculated from the date of birth.'
  const clinical = variant === 'clinical'

  return (
    <div>
      <label htmlFor={id} className={clinical ? ui.label : 'label'}>
        {label}
        {required ? ' *' : ''}
      </label>
      <input
        id={id}
        type="date"
        className={clinical ? `${ui.input} [color-scheme:dark]` : 'input'}
        min={MIN_DOB}
        max={todayIsoDate()}
        required={required}
        value={value}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={`${id}-hint`} className={clinical ? 'mt-1 text-[11px] text-muted' : 'mt-1 text-[11px] text-muted'}>
        {hint}
      </p>
    </div>
  )
}
