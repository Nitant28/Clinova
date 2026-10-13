'use client'

import { useEffect, useState } from 'react'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'
import LanguageSwitcher from '@/features/i18n/LanguageSwitcher'
import { PATIENT_COMPLAINTS, type IntakeRegion } from '@/features/intake/simple-complaints'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/locales'
import { PATIENT_COPY, complaintLabel } from '@/lib/i18n/patient'
import { cn } from '@/lib/utils'

const MAX_FILES = 6

type StagedFile = {
  localId: string
  file: File
  previewUrl: string
  status: 'uploading' | 'done' | 'error'
  stagingId?: string
  error?: string
}

export default function PatientIntakeForm({
  token,
  clinicName,
}: {
  token: string
  clinicName: string
}) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ patientNumber: number; queueToken: string } | null>(null)
  const [region, setRegion] = useState<IntakeRegion>('ear')
  const [complaintIds, setComplaintIds] = useState<string[]>([])
  const [photos, setPhotos] = useState<StagedFile[]>([])
  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    age: '',
    gender: '' as '' | 'male' | 'female' | 'other',
    phone: '',
    email: '',
    address: '',
    emergencyContact: '',
    whatBringsYou: '',
    problemStart: '',
    symptomsDescription: '',
    priorTreatment: '',
    currentMedications: '',
    knownAllergies: '',
    symptomDuration: '',
    symptomSeverity: '',
    dataCollectionConsentGranted: false,
  })

  const t = PATIENT_COPY[locale]
  const complaints = PATIENT_COMPLAINTS[region]
  const previews = photos

  useEffect(() => {
    const stored = window.localStorage.getItem('medikiosk_patient_locale')
    if (isLocale(stored)) setLocale(stored)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    window.localStorage.setItem('medikiosk_patient_locale', locale)
  }, [locale])

  useEffect(() => {
    return () => {
      photos.forEach((item) => URL.revokeObjectURL(item.previewUrl))
    }
  }, [photos])

  async function uploadOne(entry: StagedFile) {
    const payload = new FormData()
    payload.set('token', token)
    payload.append('files', entry.file)
    const mediaRes = await fetch('/api/patient/media', { method: 'POST', body: payload })
    const mediaJson = await mediaRes.json().catch(() => ({}))
    if (!mediaRes.ok) throw new Error(mediaJson.error || 'Attachment could not be saved')
    const stagingId = mediaJson.media?.[0]?.id as string | undefined
    if (!stagingId) throw new Error('Upload did not return an attachment id')
    return stagingId
  }

  function onPhotos(list: FileList | null) {
    if (!list) return
    const room = MAX_FILES - photos.length
    const selected = Array.from(list).slice(0, Math.max(0, room))
    if (!selected.length) {
      setError(`You can attach up to ${MAX_FILES} files.`)
      return
    }
    setError(null)
    const queued: StagedFile[] = selected.map((file) => ({
      localId: `${file.name}-${file.size}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'uploading',
    }))
    setPhotos((prev) => [...prev, ...queued])
    queued.forEach((entry) => {
      void uploadOne(entry)
        .then((stagingId) => {
          setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'done', stagingId } : p)))
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Upload failed'
          setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'error', error: message } : p)))
        })
    })
  }

  async function retryPhoto(entry: StagedFile) {
    setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'uploading', error: undefined } : p)))
    try {
      const stagingId = await uploadOne(entry)
      setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'done', stagingId } : p)))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed'
      setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'error', error: message } : p)))
    }
  }

  async function removePhoto(entry: StagedFile) {
    if (entry.stagingId) {
      await fetch(`/api/patient/media?token=${encodeURIComponent(token)}&id=${encodeURIComponent(entry.stagingId)}`, {
        method: 'DELETE',
      })
    }
    URL.revokeObjectURL(entry.previewUrl)
    setPhotos((prev) => prev.filter((p) => p.localId !== entry.localId))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.fullName.trim()) {
      setError(t.nameRequired)
      return
    }
    if (!form.whatBringsYou.trim() && !complaintIds.length) {
      setError('Please describe what brings you to the clinic or select symptoms.')
      return
    }
    if (!form.dataCollectionConsentGranted) {
      setError(t.consentRequired)
      return
    }

    const selectedLabels = complaintIds.map((id) => complaintLabel('en', id))
    const chief = form.whatBringsYou.trim() || selectedLabels.join('; ')
    const symptomDetails = [
      form.symptomsDescription.trim() ? `Symptoms: ${form.symptomsDescription.trim()}` : null,
      selectedLabels.length ? `Selected categories: ${selectedLabels.join('; ')}` : null,
    ]
      .filter(Boolean)
      .join('\n')

    if (photos.some((p) => p.status === 'uploading')) {
      setError('Wait for attachments to finish uploading before submitting.')
      return
    }
    if (photos.some((p) => p.status === 'error')) {
      setError('Remove or retry failed attachments before submitting.')
      return
    }

    setSaving(true)
    try {
      const res = await fetch('/api/patient/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          fullName: form.fullName.trim(),
          dateOfBirth: form.dateOfBirth || undefined,
          age: form.age ? Number(form.age) : undefined,
          gender: form.gender || undefined,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          address: form.address.trim() || undefined,
          emergencyContact: form.emergencyContact.trim() || undefined,
          chiefComplaint: chief,
          symptomsDescription: symptomDetails || chief,
          symptomDuration: form.problemStart.trim() || form.symptomDuration || undefined,
          symptomSeverity: form.symptomSeverity || undefined,
          priorTreatment: form.priorTreatment.trim() || undefined,
          currentMedications: form.currentMedications.trim() || undefined,
          knownAllergies: form.knownAllergies.trim() || undefined,
          preferredLanguage: locale,
          dataCollectionConsentGranted: true,
          stagingIds: photos.map((p) => p.stagingId).filter(Boolean),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Intake submission failed')

      setDone({
        patientNumber: json.patientNumber,
        queueToken: json.queueToken || `A-${String(json.patientNumber % 1000).padStart(3, '0')}`,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Intake submission failed')
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-8 text-center shadow-2xl backdrop-blur space-y-6">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-2xl font-bold">
          ✓
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight">Registration Complete</h2>
          <p className="mt-2 text-sm text-slate-400">
            Thank you, {form.fullName}. Your check-in details have been securely recorded for your doctor.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-6 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Your Token Number</p>
          <p className="text-4xl font-extrabold font-mono text-emerald-400 tracking-wider">
            {done.queueToken}
          </p>
          <p className="text-xs text-slate-400 pt-1">
            Please keep this number for your consultation.
          </p>
        </div>

        <div className="pt-2 text-xs text-slate-400">
          <span>{clinicName} &bull; Digital Kiosk Queue</span>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-6 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl font-bold text-white">Patient Registration</h1>
          <p className="text-xs text-slate-400 mt-0.5">Let&apos;s collect some information before your consultation.</p>
        </div>
        <LanguageSwitcher value={locale} onChange={setLocale} label={t.language} />
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-300 flex items-start gap-2">
          <span className="font-bold">⚠</span>
          <span>{error}</span>
        </div>
      )}

      {/* Demographics Section */}
      <div className="space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-blue-400">Patient Demographics</h2>

        <div>
          <label className="label text-slate-300">Full Name *</label>
          <input
            className="input bg-slate-950 border-slate-800 text-white"
            required
            value={form.fullName}
            placeholder="e.g. Rahul Sharma"
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="label text-slate-300">Date of Birth</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Age</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              type="number"
              min={1}
              max={149}
              value={form.age}
              placeholder="Years"
              onChange={(e) => setForm({ ...form, age: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Gender</label>
            <select
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value as typeof form.gender })}
            >
              <option value="">Select gender</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label text-slate-300">Phone Number</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              inputMode="tel"
              value={form.phone}
              placeholder="+91 98765 43210"
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Email Address</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              type="email"
              value={form.email}
              placeholder="name@example.com"
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label text-slate-300">Address / City</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.address}
              placeholder="e.g. Andheri West, Mumbai"
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Emergency Contact</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.emergencyContact}
              placeholder="e.g. Spouse / Parent (+91...)"
              onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* Problem & Symptoms in Patient's Own Words */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h2 className="text-xs font-bold uppercase tracking-wider text-blue-400">Problem & Symptoms</h2>

        <div>
          <label className="label text-slate-300 font-semibold">What brings you to the clinic? *</label>
          <textarea
            className="input bg-slate-950 border-slate-800 text-white min-h-[90px]"
            required
            rows={3}
            value={form.whatBringsYou}
            placeholder="Please describe your main complaint in your own words..."
            onChange={(e) => setForm({ ...form, whatBringsYou: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label text-slate-300">When did this problem start?</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.problemStart}
              placeholder="e.g. 3 days ago, yesterday morning"
              onChange={(e) => setForm({ ...form, problemStart: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Severity</label>
            <select
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.symptomSeverity}
              onChange={(e) => setForm({ ...form, symptomSeverity: e.target.value })}
            >
              <option value="">Select severity</option>
              <option value="Mild">Mild</option>
              <option value="Moderate">Moderate</option>
              <option value="Severe">Severe</option>
            </select>
          </div>
        </div>

        <div>
          <label className="label text-slate-300">What symptoms are you experiencing?</label>
          <textarea
            className="input bg-slate-950 border-slate-800 text-white"
            rows={2}
            value={form.symptomsDescription}
            placeholder="e.g. Sharp pain in left ear, slight blockage, worse when lying down..."
            onChange={(e) => setForm({ ...form, symptomsDescription: e.target.value })}
          />
        </div>

        {/* Quick symptom checkboxes */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-300">Common ENT Symptom Tags</span>
            <div className="flex gap-2">
              {(['ear', 'nose'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRegion(r)
                    setComplaintIds([])
                  }}
                  className={cn(
                    'px-2 py-0.5 rounded text-xs transition',
                    region === r
                      ? 'bg-blue-600 text-white font-medium'
                      : 'bg-slate-800 text-slate-400 hover:text-white',
                  )}
                >
                  {r === 'ear' ? t.ear : t.nose}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-950 p-3 rounded-xl border border-slate-800">
            {complaints.map((item) => {
              const selected = complaintIds.includes(item.id)
              return (
                <label key={item.id} className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 rounded border-slate-700 text-blue-600"
                    checked={selected}
                    onChange={() => {
                      setComplaintIds((prev) =>
                        selected ? prev.filter((id) => id !== item.id) : [...prev, item.id],
                      )
                    }}
                  />
                  <span>{complaintLabel(locale, item.id)}</span>
                </label>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="label text-slate-300">Have you received treatment before?</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.priorTreatment}
              placeholder="e.g. OTC ear drops yesterday"
              onChange={(e) => setForm({ ...form, priorTreatment: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Current medications</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.currentMedications}
              placeholder="e.g. Paracetamol 650mg, Telmisartan"
              onChange={(e) => setForm({ ...form, currentMedications: e.target.value })}
            />
          </div>
          <div>
            <label className="label text-slate-300">Known allergies</label>
            <input
              className="input bg-slate-950 border-slate-800 text-white"
              value={form.knownAllergies}
              placeholder="e.g. Penicillin, Sulfa, Dust"
              onChange={(e) => setForm({ ...form, knownAllergies: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* File Upload Section */}
      <div className="space-y-3 pt-4 border-t border-slate-800">
        <h2 className="text-xs font-bold uppercase tracking-wider text-blue-400">Medical Images & Documents</h2>
        <p className="text-xs text-slate-400">
          Photos, prescriptions/PDFs, and short clinical videos. Images 10 MB, PDFs 15 MB, video 50 MB. Files upload securely before you submit.
        </p>

        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm"
          multiple
          className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-blue-600 file:text-white hover:file:bg-blue-500 cursor-pointer"
          onChange={(e) => {
            onPhotos(e.target.files)
            e.target.value = ''
          }}
        />

        {previews.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            {previews.map((item) => (
              <div key={item.localId} className="relative rounded-xl border border-slate-800 bg-slate-950 p-2 overflow-hidden">
                {item.file.type === 'application/pdf' ? (
                  <div className="h-20 flex flex-col items-center justify-center text-rose-400 gap-1">
                    <span className="font-bold text-lg">PDF</span>
                    <span className="text-[10px] text-slate-400 truncate max-w-full px-1">{item.file.name}</span>
                  </div>
                ) : item.file.type.startsWith('video/') ? (
                  <video src={item.previewUrl} className="h-20 w-full rounded-lg object-cover" muted />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.previewUrl} alt="" className="h-20 w-full rounded-lg object-cover" />
                )}
                {item.status === 'uploading' && (
                  <p className="mt-1 text-[10px] text-blue-300">Uploading…</p>
                )}
                {item.status === 'error' && (
                  <p className="mt-1 text-[10px] text-rose-300">{item.error}</p>
                )}
                <div className="mt-1 flex justify-end gap-1">
                  {item.status === 'error' && (
                    <button type="button" className="text-[10px] text-blue-300" onClick={() => retryPhoto(item)}>
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    className="rounded-full bg-slate-900/90 px-2 py-0.5 text-xs font-bold text-white hover:bg-rose-600"
                    onClick={() => void removePhoto(item)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Consent Section */}
      <div className="space-y-3 pt-4 border-t border-slate-800">
        <h2 className="text-xs font-bold uppercase tracking-wider text-blue-400">Consent & Privacy</h2>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
          <PrivacyNotice compact />
          <label className="mt-3 flex items-start gap-2 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 rounded border-slate-700 text-blue-600 focus:ring-blue-500"
              checked={form.dataCollectionConsentGranted}
              onChange={(e) => setForm({ ...form, dataCollectionConsentGranted: e.target.checked })}
            />
            <span>
              I explicitly consent to the collection and processing of my health information and clinical attachments by {clinicName} for healthcare consultation and medical record keeping.
            </span>
          </label>
        </div>
      </div>

      <button
        type="submit"
        className="w-full py-3.5 rounded-xl bg-blue-600 text-white font-semibold text-sm hover:bg-blue-500 transition shadow-lg shadow-blue-900/40 disabled:opacity-50"
        disabled={saving}
      >
        {saving ? 'Submitting Registration...' : 'Submit Patient Registration'}
      </button>
    </form>
  )
}
