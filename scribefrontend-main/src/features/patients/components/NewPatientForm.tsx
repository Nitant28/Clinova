'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2, UserPlus } from 'lucide-react'
import DobField from '@/components/forms/DobField'
import { validateDateOfBirth } from '@/lib/clinical/age'

type Props = { doctorId: string; clinicId: string }

type Duplicate = {
  id: string
  fullName: string
  phone?: string
  patientNumber?: number
  chiefComplaint?: string
}

export default function NewPatientForm(_props: Props) {
  const router = useRouter()
  const inFlight = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicateMatch, setDuplicateMatch] = useState<Duplicate | null>(null)

  const [form, setForm] = useState({
    full_name: '',
    chief_complaint: '',
    phone: '',
    date_of_birth: '',
    gender: '' as '' | 'male' | 'female' | 'other',
    email: '',
  })

  async function save(e?: React.FormEvent, forceCreate = false) {
    if (e) e.preventDefault()
    if (inFlight.current) return
    setError('')
    if (!form.full_name.trim()) {
      setError('Patient name is required')
      return
    }
    const dob = validateDateOfBirth(form.date_of_birth)
    if (dob.ok === false) {
      setError(dob.error)
      return
    }

    inFlight.current = true
    setSaving(true)
    try {
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: form.full_name.trim(),
          chiefComplaint: form.chief_complaint.trim() || undefined,
          phone: form.phone.trim() || undefined,
          dateOfBirth: form.date_of_birth,
          gender: form.gender || undefined,
          email: form.email.trim() || undefined,
          force: forceCreate,
        }),
      })
      const json = await res.json().catch(() => ({}))

      if (res.status === 409 && json.duplicateFound && json.existingPatient) {
        setDuplicateMatch(json.existingPatient)
        return
      }
      if (!res.ok || !json.patient?.id) throw new Error(json.error || 'Could not save patient')

      router.push(`/patients/${json.patient.id}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save patient')
    } finally {
      setSaving(false)
      inFlight.current = false
    }
  }

  return (
    <div className="space-y-5">
      {duplicateMatch && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-amber-950">This patient may already be registered</p>
              <p className="mt-1 text-sm text-amber-900">
                <span className="font-semibold">{duplicateMatch.fullName}</span>
                {duplicateMatch.patientNumber ? ` · #${duplicateMatch.patientNumber}` : ''}
                {duplicateMatch.phone ? ` · ${duplicateMatch.phone}` : ''}
              </p>
              {duplicateMatch.chiefComplaint && <p className="mt-0.5 text-xs text-amber-800">Last reason: {duplicateMatch.chiefComplaint}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => router.push(`/patients/${duplicateMatch.id}`)} className="btn-primary btn-sm">
                  Open existing chart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDuplicateMatch(null)
                    void save(undefined, true)
                  }}
                  className="btn-secondary btn-sm"
                >
                  Register as a new patient
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={(e) => save(e, false)} className="card" noValidate>
        <div className="card-body space-y-6">
          <fieldset className="space-y-4">
            <legend className="mb-1 font-display text-[15px] font-semibold text-ink">Identity</legend>
            <div>
              <label htmlFor="np-name" className="label">
                Full name *
              </label>
              <input
                id="np-name"
                className="input"
                autoComplete="off"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="e.g. Vikram Singh"
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DobField id="new-patient-dob" value={form.date_of_birth} onChange={(value) => setForm({ ...form, date_of_birth: value })} />
              <div>
                <label htmlFor="np-gender" className="label">
                  Sex
                </label>
                <select id="np-gender" className="input" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as typeof form.gender })}>
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </fieldset>

          <div className="divider" />

          <fieldset className="space-y-4">
            <legend className="mb-1 font-display text-[15px] font-semibold text-ink">Contact</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="np-phone" className="label">
                  Phone
                </label>
                <input
                  id="np-phone"
                  className="input"
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+91 99887 76655"
                />
              </div>
              <div>
                <label htmlFor="np-email" className="label">
                  Email
                </label>
                <input
                  id="np-email"
                  type="email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="name@example.com"
                />
              </div>
            </div>
          </fieldset>

          <div className="divider" />

          <div>
            <label htmlFor="np-reason" className="label">
              Reason for visit <span className="font-normal text-subtle">(optional)</span>
            </label>
            <textarea
              id="np-reason"
              className="input min-h-[84px]"
              rows={3}
              value={form.chief_complaint}
              onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })}
              placeholder="In the patient's words, e.g. blocked nose and frontal headache for two weeks"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-line bg-surface-raised px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" className="btn-secondary" onClick={() => router.back()} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <UserPlus className="h-4 w-4" aria-hidden />}
            {saving ? 'Registering…' : 'Register patient'}
          </button>
        </div>
      </form>
    </div>
  )
}
