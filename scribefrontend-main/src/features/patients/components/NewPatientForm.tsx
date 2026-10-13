'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

type Props = { doctorId: string; clinicId: string }

export default function NewPatientForm({ doctorId: _doctorId, clinicId: _clinicId }: Props) {
  const router = useRouter()
  const inFlight = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [duplicateMatch, setDuplicateMatch] = useState<{
    id: string
    fullName: string
    phone?: string
    patientNumber?: number
    chiefComplaint?: string
  } | null>(null)

  const [form, setForm] = useState({
    full_name: '',
    chief_complaint: '',
    phone: '',
    date_of_birth: '',
    age: '',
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
          dateOfBirth: form.date_of_birth || undefined,
          age: form.age ? Number(form.age) : undefined,
          gender: form.gender || undefined,
          email: form.email.trim() || undefined,
          force: forceCreate,
        }),
      })

      const json = await res.json()

      if (res.status === 409 && json.duplicateFound && json.existingPatient) {
        setDuplicateMatch(json.existingPatient)
        setSaving(false)
        inFlight.current = false
        return
      }

      if (!res.ok || !json.patient?.id) {
        throw new Error(json.error || 'Could not save patient')
      }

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
    <div className="max-w-lg space-y-4">
      {duplicateMatch && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3 text-amber-200">
          <div className="flex items-center gap-2">
            <span className="text-lg">⚠</span>
            <h3 className="font-bold text-sm text-amber-100">Possible Existing Patient Found</h3>
          </div>
          <p className="text-xs text-amber-200/90 leading-relaxed">
            A patient with matching details already exists in this clinic:
          </p>
          <div className="rounded-xl border border-amber-500/20 bg-slate-950/60 p-3 text-xs space-y-1 font-mono text-slate-200">
            <div>Name: <span className="font-bold text-white">{duplicateMatch.fullName}</span></div>
            {duplicateMatch.phone && <div>Phone: {duplicateMatch.phone}</div>}
            {duplicateMatch.patientNumber && <div>Token: #{duplicateMatch.patientNumber}</div>}
            {duplicateMatch.chiefComplaint && <div className="text-slate-400">Complaint: {duplicateMatch.chiefComplaint}</div>}
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => router.push(`/patients/${duplicateMatch.id}`)}
              className="flex-1 px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition"
            >
              Open Existing Patient
            </button>
            <button
              type="button"
              onClick={() => {
                setDuplicateMatch(null)
                save(undefined, true)
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 text-slate-200 border border-slate-700 text-xs font-semibold hover:bg-slate-700 transition"
            >
              Create New Anyway
            </button>
          </div>
        </div>
      )}

      <form onSubmit={(e) => save(e, false)} className="card space-y-4 p-5">
        <div>
          <label className="label">Full Name *</label>
          <input
            className="input"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder="e.g. Vikram Singh"
            required
          />
        </div>

        <div>
          <label className="label">Chief Complaint / Problem</label>
          <textarea
            className="input min-h-[70px]"
            rows={2}
            value={form.chief_complaint}
            onChange={(e) => setForm({ ...form, chief_complaint: e.target.value })}
            placeholder="e.g. Nasal congestion and severe frontal headache"
          />
        </div>

        <div>
          <label className="label">Phone</label>
          <input
            className="input"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+91 99887 76655"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Date of Birth</label>
            <input
              type="date"
              className="input"
              value={form.date_of_birth}
              onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Age</label>
            <input
              type="number"
              min={1}
              max={149}
              className="input"
              value={form.age}
              placeholder="Years"
              onChange={(e) => setForm({ ...form, age: e.target.value })}
            />
          </div>
        </div>

        <div>
          <label className="label">Gender</label>
          <select
            className="input"
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value as typeof form.gender })}
          >
            <option value="">Select gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>

        <div>
          <label className="label">Email</label>
          <input
            type="email"
            className="input"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="patient@example.com"
          />
        </div>

        {error && <p className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-400">{error}</p>}

        <button type="submit" className="btn-primary w-full" disabled={saving}>
          {saving ? 'Creating Patient...' : 'Create Patient'}
        </button>
      </form>
    </div>
  )
}
